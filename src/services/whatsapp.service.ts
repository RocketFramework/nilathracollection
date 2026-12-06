export interface InboundWhatsAppMessage {
  wamid: string;
  fromPhone: string;
  senderName: string;
  text: string;
  timestampIso: string;
  messageType: string;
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
          if (type === 'text') {
            text = msg.text?.body || '';
          } else if (type === 'button') {
            text = msg.button?.text || '';
          } else if (type === 'interactive') {
            text =
              msg.interactive?.button_reply?.title ||
              msg.interactive?.list_reply?.title ||
              '';
          } else if (type === 'image' || type === 'document' || type === 'video') {
            const caption = msg[type]?.caption || '';
            text = caption ? `[${type.toUpperCase()}] ${caption}` : `[Sent a ${type} attachment]`;
          } else if (type === 'audio' || type === 'voice') {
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
          });
        }
      }
    }

    return results;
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
}
