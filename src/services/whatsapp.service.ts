import { createAdminClient } from '@/utils/supabase/admin';

export interface InboundWhatsAppMessage {
  wamid: string;
  fromPhone: string;
  senderName: string;
  text: string;
  timestampIso: string;
  messageType: string;
  mediaId?: string;
  mediaMimeType?: string;
  mediaFilename?: string;
  mediaUrl?: string;
}

/**
 * Official Meta WhatsApp Cloud API service (Graph API v21.0).
 * Required env vars:
 * - WHATSAPP_ACCESS_TOKEN
 * - WHATSAPP_PHONE_NUMBER_ID
 * - WHATSAPP_VERIFY_TOKEN (for webhook verification)
 */
export class WhatsAppService {
  private static get apiVersion() {
    return process.env.WHATSAPP_API_VERSION || 'v21.0';
  }

  static isConfigured(): boolean {
    return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
  }

  static verifyWebhookChallenge(mode: string | null, token: string | null, challenge: string | null): string | null {
    const expected = process.env.WHATSAPP_VERIFY_TOKEN;
    if (mode === 'subscribe' && expected && token === expected && challenge) {
      return challenge;
    }
    return null;
  }

  /**
   * Normalizes phone numbers to digits-only for reliable matching & Meta API delivery.
   */
  static normalizePhoneDigits(raw?: string | null): string {
    return String(raw || '').replace(/\D/g, '');
  }

  /**
   * Extracts inbound user messages from a Meta WhatsApp Cloud API webhook payload.
   */
  static extractInboundMessages(payload: any): InboundWhatsAppMessage[] {
    const results: InboundWhatsAppMessage[] = [];
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const val = change?.value;
        if (!val || !Array.isArray(val.messages)) continue;

        const contactsMap = new Map<string, string>();
        if (Array.isArray(val.contacts)) {
          val.contacts.forEach((c: any) => {
            if (c?.wa_id) {
              contactsMap.set(String(c.wa_id), c?.profile?.name || '');
            }
          });
        }

        for (const msg of val.messages) {
          if (!msg?.id || !msg?.from) continue;
          const fromPhone = String(msg.from);
          const senderName = contactsMap.get(fromPhone) || '';
          const type = String(msg.type || 'text');

          let text = '';
          let mediaId: string | undefined;
          let mediaMimeType: string | undefined;
          let mediaFilename: string | undefined;

          if (type === 'text') {
            text = msg.text?.body || '';
          } else if (type === 'button') {
            text = msg.button?.text || '';
          } else if (type === 'interactive') {
            text =
              msg.interactive?.button_reply?.title ||
              msg.interactive?.list_reply?.title ||
              '';
          } else if (type === 'image' || type === 'document' || type === 'video' || type === 'sticker') {
            const mediaObj = msg[type] || {};
            mediaId = mediaObj.id ? String(mediaObj.id) : undefined;
            mediaMimeType = mediaObj.mime_type ? String(mediaObj.mime_type) : undefined;
            mediaFilename = mediaObj.filename ? String(mediaObj.filename) : undefined;
            const caption = mediaObj.caption || '';
            text = caption
              ? `[${type.toUpperCase()}] ${caption}`
              : mediaFilename
                ? `[${type.toUpperCase()}] ${mediaFilename}`
                : `[Sent a ${type} attachment]`;
          } else if (type === 'audio' || type === 'voice') {
            const mediaObj = msg[type] || {};
            mediaId = mediaObj.id ? String(mediaObj.id) : undefined;
            mediaMimeType = mediaObj.mime_type ? String(mediaObj.mime_type) : undefined;
            text = '[Sent a voice/audio message — please listen in WhatsApp]';
          } else if (type === 'location') {
            text = `[Shared location: ${msg.location?.name || ''} ${msg.location?.latitude || ''}, ${msg.location?.longitude || ''}]`.trim();
          } else {
            text = `[${type} message]`;
          }

          if (!text.trim()) continue;

          const tsSec = Number(msg.timestamp || 0);
          const timestampIso = tsSec > 0 ? new Date(tsSec * 1000).toISOString() : new Date().toISOString();

          results.push({
            wamid: String(msg.id),
            fromPhone,
            senderName,
            text: text.trim(),
            timestampIso,
            messageType: type,
            mediaId,
            mediaMimeType,
            mediaFilename,
          });
        }
      }
    }

    return results;
  }

  /**
   * Downloads inbound WhatsApp media from Meta Cloud API (where URLs expire in ~5 minutes)
   * and uploads it permanently to Supabase Storage so it can be viewed in AI Workforce & Live Chat.
   */
  static async downloadAndStoreMedia(params: {
    mediaId: string;
    messageType: string;
    mimeType?: string;
    filename?: string;
  }): Promise<string | null> {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!token || !params.mediaId) return null;

    try {
      // 1. Resolve temporary download URL from Meta Graph API
      const metaRes = await fetch(
        `https://graph.facebook.com/${this.apiVersion}/${encodeURIComponent(params.mediaId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!metaRes.ok) {
        console.error(`WhatsApp media lookup failed (${metaRes.status}) for ${params.mediaId}`);
        return null;
      }
      const metaJson: any = await metaRes.json().catch(() => ({}));
      const downloadUrl = metaJson?.url;
      if (!downloadUrl) return null;

      // 2. Download binary media from Meta CDN (requires same Bearer token)
      const binRes = await fetch(downloadUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!binRes.ok) {
        console.error(`WhatsApp media download failed (${binRes.status}) for ${params.mediaId}`);
        return null;
      }

      const contentType =
        (params.mimeType || metaJson?.mime_type || binRes.headers.get('content-type') || 'application/octet-stream')
          .split(';')[0]
          .trim()
          .toLowerCase();

      const mimeToExt: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'application/pdf': 'pdf',
        'video/mp4': 'mp4',
        'audio/ogg': 'ogg',
        'audio/mpeg': 'mp3',
        'audio/mp4': 'm4a',
      };
      const filenameExt = params.filename?.includes('.')
        ? params.filename.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
        : undefined;
      const ext = mimeToExt[contentType] || filenameExt || (params.messageType === 'image' ? 'jpg' : 'bin');

      const buffer = Buffer.from(await binRes.arrayBuffer());
      if (buffer.length === 0 || buffer.length > 20 * 1024 * 1024) return null;

      const db = createAdminClient();
      const filePath = `whatsapp-media/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
      const { error: uploadErr } = await db.storage
        .from('payment-proofs')
        .upload(filePath, buffer, {
          contentType,
          cacheControl: '31536000',
          upsert: false,
        });

      if (uploadErr) {
        console.error('WhatsApp media Supabase upload failed:', uploadErr.message);
        return null;
      }

      const { data: pub } = db.storage.from('payment-proofs').getPublicUrl(filePath);
      return pub?.publicUrl || null;
    } catch (err) {
      console.error('WhatsApp downloadAndStoreMedia error:', err);
      return null;
    }
  }

  /**
   * Sends a text reply via Meta WhatsApp Cloud API, optionally quoting the original inbound message.
   */
  static async sendTextMessage(params: {
    toPhone: string;
    bodyText: string;
    replyToWamid?: string | null;
  }): Promise<{ success: boolean; sentMessageId?: string; error?: string }> {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

    if (!token || !phoneNumberId) {
      return {
        success: false,
        error: 'WhatsApp Cloud API is not configured (set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Vercel/.env.local).',
      };
    }

    const toDigits = this.normalizePhoneDigits(params.toPhone);
    if (!toDigits) {
      return { success: false, error: 'Invalid recipient WhatsApp phone number.' };
    }

    const body: Record<string, any> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toDigits,
      type: 'text',
      text: {
        preview_url: true,
        body: params.bodyText.trim(),
      },
    };

    if (params.replyToWamid) {
      const cleanWamid = params.replyToWamid.replace(/^wa:/, '');
      if (cleanWamid.startsWith('wamid.')) {
        body.context = { message_id: cleanWamid };
      }
    }

    try {
      const res = await fetch(
        `https://graph.facebook.com/${this.apiVersion}/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        }
      );

      const json = await res.json();
      if (!res.ok) {
        console.error('WhatsApp Cloud API send failed:', json);
        return {
          success: false,
          error: json?.error?.message || `WhatsApp API error (${res.status})`,
        };
      }

      return {
        success: true,
        sentMessageId: json?.messages?.[0]?.id || undefined,
      };
    } catch (err: any) {
      console.error('WhatsApp Cloud API network error:', err);
      return { success: false, error: err?.message || 'Failed to reach Meta WhatsApp API.' };
    }
  }

  /**
   * Sends a read receipt (blue ticks) for an inbound WhatsApp message.
   */
  static async markMessageAsRead(wamid: string): Promise<void> {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId || !wamid) return;
    const cleanWamid = wamid.replace(/^wa:/, '');
    if (!cleanWamid.startsWith('wamid.')) return;

    try {
      await fetch(`https://graph.facebook.com/${this.apiVersion}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          status: 'read',
          message_id: cleanWamid,
        }),
      });
    } catch {
      // non-fatal
    }
  }

  /**
   * Sends a backup email notification via Resend whenever an inbound WhatsApp message arrives,
   * so the owner/admin gets an instant copy on their phone even if not logged into the web app.
   * Recipients default to WHATSAPP_ALERT_EMAIL (comma-separated) or 'champikanirosh@gmail.com'.
   */
  static async sendInboundAlertEmail(params: {
    message: InboundWhatsAppMessage;
    matchedTourLabel?: string | null;
    assignedSpocName?: string | null;
    detectedIntent?: string | null;
    draftReplyText?: string | null;
    triageError?: string | null;
  }): Promise<{ sent: boolean; error?: string }> {
    const resendApiKey = process.env.RESEND_API_KEY;
    if (!resendApiKey) {
      return { sent: false, error: 'RESEND_API_KEY not configured' };
    }

    const rawRecipients =
      process.env.WHATSAPP_ALERT_EMAIL ||
      process.env.ADMIN_NOTIFICATION_EMAIL ||
      'champikanirosh@gmail.com';
    const recipients = rawRecipients
      .split(/[,;\n]/)
      .map((e) => e.trim())
      .filter((e) => e.includes('@'));

    if (recipients.length === 0) {
      return { sent: false, error: 'No valid alert recipient email configured' };
    }

    const { message, matchedTourLabel, assignedSpocName, detectedIntent, draftReplyText, triageError } = params;
    const phoneDigits = this.normalizePhoneDigits(message.fromPhone);
    const displayPhone = phoneDigits ? `+${phoneDigits}` : message.fromPhone;
    const senderLabel = message.senderName ? `${message.senderName} (${displayPhone})` : displayPhone;

    const escapeHtml = (str: string) =>
      String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const receivedFormatted = (() => {
      const d = new Date(message.timestampIso);
      if (Number.isNaN(d.getTime())) return message.timestampIso;
      return d.toLocaleString('en-US', {
        timeZone: 'Asia/Colombo',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }) + ' (IST/SLST)';
    })();

    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.nilathra.com').replace(/\/+$/, '');
    const portalUrl = `${siteUrl}/admin/whatsapp`;
    const waDirectUrl = phoneDigits ? `https://wa.me/${phoneDigits}` : '';

    const subject = `WhatsApp Message from ${senderLabel}${detectedIntent ? ` — ${detectedIntent}` : ''}`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
        <div style="background: #0F2421; color: #ffffff; padding: 18px 24px;">
          <div style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #E8C868; font-weight: 700;">
            Nilathra Concierge · WhatsApp Alert
          </div>
          <h2 style="margin: 6px 0 0; font-size: 18px; font-weight: 600; color: #ffffff;">
            New WhatsApp Message from ${escapeHtml(message.senderName || displayPhone)}
          </h2>
        </div>

        <div style="padding: 20px 24px; font-size: 14px; line-height: 1.55;">
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 13px;">
            <tr>
              <td style="padding: 4px 0; color: #6b7280; width: 130px;"><strong>From:</strong></td>
              <td style="padding: 4px 0; color: #111827;">${escapeHtml(senderLabel)}</td>
            </tr>
            <tr>
              <td style="padding: 4px 0; color: #6b7280;"><strong>Received:</strong></td>
              <td style="padding: 4px 0; color: #111827;">${escapeHtml(receivedFormatted)}</td>
            </tr>
            ${matchedTourLabel ? `
            <tr>
              <td style="padding: 4px 0; color: #6b7280;"><strong>Matched Tour:</strong></td>
              <td style="padding: 4px 0; color: #065f46; font-weight: 600;">${escapeHtml(matchedTourLabel)}${assignedSpocName ? ` (SPOC: ${escapeHtml(assignedSpocName)})` : ''}</td>
            </tr>` : ''}
            ${detectedIntent ? `
            <tr>
              <td style="padding: 4px 0; color: #6b7280;"><strong>Intent:</strong></td>
              <td style="padding: 4px 0; color: #111827;">${escapeHtml(detectedIntent)}</td>
            </tr>` : ''}
          </table>

          <div style="background: #f0fdf4; border-left: 4px solid #16a34a; padding: 14px 16px; border-radius: 6px; margin-bottom: 18px;">
            <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #15803d; font-weight: 700; margin-bottom: 6px;">
              Incoming WhatsApp Message
            </div>
            <div style="white-space: pre-wrap; color: #111827; font-size: 14px;">${escapeHtml(message.text.replace(/\n?\[MEDIA_(?:IMAGE|FILE):[^\]]+\]/g, '').trim() || '[Media attachment]')}</div>
            ${message.mediaUrl && (message.messageType === 'image' || message.messageType === 'sticker') ? `
            <div style="margin-top: 10px;">
              <a href="${escapeHtml(message.mediaUrl)}" target="_blank" rel="noopener noreferrer">
                <img src="${escapeHtml(message.mediaUrl)}" alt="WhatsApp image attachment" style="max-width: 100%; max-height: 360px; border-radius: 8px; border: 1px solid #d1fae5; display: block;" />
              </a>
            </div>` : message.mediaUrl ? `
            <div style="margin-top: 10px;">
              <a href="${escapeHtml(message.mediaUrl)}" target="_blank" rel="noopener noreferrer" style="display: inline-block; color: #15803d; font-weight: 600; font-size: 13px; text-decoration: underline;">
                View attached ${escapeHtml(message.mediaFilename || message.messageType)} ↗
              </a>
            </div>` : ''}
          </div>

          ${draftReplyText ? `
          <div style="background: #faf8f4; border: 1px solid #e5e0d8; padding: 14px 16px; border-radius: 8px; margin-bottom: 20px;">
            <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #92400e; font-weight: 700; margin-bottom: 6px;">
              Rohan's Drafted Reply (Pending Approval)
            </div>
            <div style="white-space: pre-wrap; color: #374151; font-size: 13px;">${escapeHtml(draftReplyText)}</div>
          </div>` : ''}

          ${triageError ? `
          <div style="background: #fef2f2; border: 1px solid #fecaca; padding: 10px 14px; border-radius: 8px; margin-bottom: 18px; color: #991b1b; font-size: 12px;">
            <strong>Note:</strong> AI triage encountered an error (${escapeHtml(triageError)}). Please follow up directly.
          </div>` : ''}

          <div style="margin-top: 20px;">
            <a href="${portalUrl}" style="display: inline-block; background: #0F2421; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-size: 13px; font-weight: 600; margin-right: 10px;">
              Approve &amp; Reply in Admin Portal
            </a>
            ${waDirectUrl ? `
            <a href="${waDirectUrl}" style="display: inline-block; background: #16a34a; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-size: 13px; font-weight: 600;">
              Open Chat in WhatsApp
            </a>` : ''}
          </div>
        </div>
      </div>
    `;

    try {
      const fromAddress = process.env.EMAIL_FROM || 'Nilathra Concierge <concierge@nilathra.com>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: recipients,
          subject,
          html,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.error(`WhatsApp alert email failed (${res.status}):`, errText);
        return { sent: false, error: errText || `HTTP ${res.status}` };
      }

      return { sent: true };
    } catch (err: any) {
      console.error('WhatsApp alert email exception:', err);
      return { sent: false, error: err?.message || 'Failed to send alert email' };
    }
  }
}
