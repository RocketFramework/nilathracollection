import { createAdminClient } from '@/utils/supabase/admin';
import { ConciergeSpocService } from '@/services/concierge-spoc.service';
import { WhatsAppService } from '@/services/whatsapp.service';
import {
  WhatsAppChatBubbleDTO,
  WhatsAppConversationDTO,
} from '@/dtos/whatsapp-chat.dto';

export class WhatsAppChatService {
  /**
   * Lists all WhatsApp conversations grouped by contact phone number,
   * combining inbound messages, Rohan's pending drafts, and all sent replies
   * (both Rohan-approved and manual live-chat replies).
   */
  static async listConversations(): Promise<WhatsAppConversationDTO[]> {
    const actor = await ConciergeSpocService.assertSpocOrAdminAccess();
    const db = createAdminClient();

    let query = db
      .from('ai_spoc_email_drafts')
      .select('*')
      .eq('channel', 'whatsapp')
      .order('received_at', { ascending: true })
      .limit(300);

    if (!actor.isAdmin) {
      query = query.or(`assigned_spoc_id.is.null,assigned_spoc_id.eq.${actor.userId}`);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const rows = (data || []).filter((r: any) => {
      // Hide pure noise/system alerts unless they have an approved outbound reply
      if (r.status === 'ignored' && !r.approved_at) return false;
      return true;
    });

    const grouped = new Map<string, any[]>();
    for (const row of rows) {
      const rawPhone = row.sender_phone || row.draft_to || row.sender_email || '';
      const digits = WhatsAppService.normalizePhoneDigits(rawPhone);
      if (!digits) continue;
      if (!grouped.has(digits)) grouped.set(digits, []);
      grouped.get(digits)!.push(row);
    }

    const nowMs = Date.now();
    const conversations: WhatsAppConversationDTO[] = [];

    for (const [phoneDigits, items] of grouped.entries()) {
      const displayPhone = `+${phoneDigits}`;
      let contactName = displayPhone;
      let matchedTourId: string | null = null;
      let matchedTourLabel: string | null = null;
      let assignedSpocName: string | null = null;
      let lastInboundAt: string | null = null;
      let pendingCount = 0;
      let latestPendingDraft: WhatsAppConversationDTO['latestPendingDraft'] = null;

      const messages: WhatsAppChatBubbleDTO[] = [];

      for (const row of items) {
        if (row.sender_name && row.sender_name !== displayPhone && !String(row.gmail_message_id || '').startsWith('wa_out:')) {
          contactName = row.sender_name;
        }
        if (row.matched_tour_id) {
          matchedTourId = row.matched_tour_id;
          matchedTourLabel = row.matched_tour_label || matchedTourLabel;
        }
        if (row.assigned_spoc_name) {
          assignedSpocName = row.assigned_spoc_name;
        }

        const isManualOutbound = String(row.gmail_message_id || '').startsWith('wa_out:');
        const inboundText = String(row.incoming_body_text || row.incoming_snippet || '').trim();

        if (!isManualOutbound && inboundText) {
          messages.push({
            id: `in_${row.id}`,
            direction: 'inbound',
            text: inboundText,
            timestamp: row.received_at || row.created_at,
            senderLabel: row.sender_name || displayPhone,
            draftId: row.id,
          });
          const rTime = row.received_at || row.created_at;
          if (!lastInboundAt || new Date(rTime).getTime() > new Date(lastInboundAt).getTime()) {
            lastInboundAt = rTime;
          }
        }

        if (row.status === 'approved_sent' && row.draft_body_text) {
          messages.push({
            id: `out_${row.id}`,
            direction: 'outbound',
            text: String(row.draft_body_text).trim(),
            timestamp: row.approved_at || row.updated_at || row.received_at,
            senderLabel: row.approved_by_name || 'Nilathra Concierge',
            draftId: row.id,
          });
        } else if (row.status === 'pending_approval') {
          pendingCount++;
          latestPendingDraft = {
            id: row.id,
            text: String(row.draft_body_text || '').trim(),
            detectedIntent: row.detected_intent || null,
            replyToWamid: row.message_id_header || null,
          };
        }
      }

      messages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      const lastMsg = messages[messages.length - 1];
      const windowOpen24h = Boolean(
        lastInboundAt && nowMs - new Date(lastInboundAt).getTime() < 24 * 60 * 60 * 1000
      );

      conversations.push({
        phoneDigits,
        displayPhone,
        contactName,
        matchedTourId,
        matchedTourLabel,
        assignedSpocName,
        lastMessageText: lastMsg?.text || '',
        lastMessageAt: lastMsg?.timestamp || new Date().toISOString(),
        lastInboundAt,
        windowOpen24h,
        pendingCount,
        latestPendingDraft,
        messages,
      });
    }

    conversations.sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );

    return conversations;
  }

  /**
   * Sends a direct live WhatsApp message from +94 77 727 8282 via Meta Cloud API.
   * If `resolveDraftId` is supplied (or a pending Rohan draft exists for this phone),
   * marks that draft as approved_sent; otherwise logs a manual outbound message
   * in ai_spoc_email_drafts so both the Live Chat and Rohan share full chat memory.
   */
  static async sendLiveMessage(params: {
    toPhone: string;
    bodyText: string;
    contactName?: string;
    resolveDraftId?: string | null;
  }): Promise<{ sentMessageId: string | null }> {
    const actor = await ConciergeSpocService.assertSpocOrAdminAccess();
    const phoneDigits = WhatsAppService.normalizePhoneDigits(params.toPhone);
    const bodyText = String(params.bodyText || '').trim();
    if (!phoneDigits) throw new Error('Valid recipient phone number is required.');
    if (!bodyText) throw new Error('Message cannot be empty.');

    const db = createAdminClient();
    const displayPhone = `+${phoneDigits}`;

    // Check if we are resolving a pending Rohan draft
    let targetDraft: any = null;
    if (params.resolveDraftId) {
      const { data } = await db
        .from('ai_spoc_email_drafts')
        .select('*')
        .eq('id', params.resolveDraftId)
        .eq('status', 'pending_approval')
        .maybeSingle();
      targetDraft = data;
    }

    const sendRes = await WhatsAppService.sendTextMessage({
      toPhone: phoneDigits,
      bodyText,
      replyToWamid: targetDraft?.message_id_header || null,
    });

    if (!sendRes.success) {
      throw new Error(sendRes.error || 'WhatsApp Cloud API failed to send message.');
    }

    const nowIso = new Date().toISOString();
    const sentId = sendRes.sentMessageId || `manual_${Date.now()}`;

    if (targetDraft) {
      if (targetDraft.message_id_header) {
        await WhatsAppService.markMessageAsRead(targetDraft.message_id_header);
      }
      await db
        .from('ai_spoc_email_drafts')
        .update({
          draft_body_text: bodyText,
          draft_body_html: `<p>${bodyText.replace(/\n/g, '<br/>')}</p>`,
          status: 'approved_sent',
          approved_by: actor.userId,
          approved_by_name: actor.displayName,
          approved_at: nowIso,
          sent_gmail_message_id: sentId,
          error_message: null,
          updated_at: nowIso,
        })
        .eq('id', targetDraft.id);
    } else {
      // Find latest tour metadata for this phone so the outbound row stays linked to the same tour
      const { data: prevRow } = await db
        .from('ai_spoc_email_drafts')
        .select('agent_id, sender_name, matched_tour_id, matched_tour_label, assigned_spoc_id, assigned_spoc_name, assigned_spoc_email')
        .eq('channel', 'whatsapp')
        .eq('gmail_thread_id', `wa:${phoneDigits}`)
        .order('received_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      await db.from('ai_spoc_email_drafts').insert({
        agent_id: prevRow?.agent_id || null,
        channel: 'whatsapp',
        gmail_message_id: `wa_out:${sentId}`,
        gmail_thread_id: `wa:${phoneDigits}`,
        message_id_header: sentId,
        sender_email: displayPhone,
        sender_phone: displayPhone,
        sender_name: params.contactName || prevRow?.sender_name || displayPhone,
        recipient_alias: 'WhatsApp Business',
        subject: `WhatsApp Reply to ${params.contactName || displayPhone}`,
        received_at: nowIso,
        incoming_snippet: '',
        incoming_body_text: '',
        sender_category: 'tourist',
        matched_tour_id: prevRow?.matched_tour_id || null,
        matched_tour_label: prevRow?.matched_tour_label || null,
        assigned_spoc_id: prevRow?.assigned_spoc_id || null,
        assigned_spoc_name: prevRow?.assigned_spoc_name || null,
        assigned_spoc_email: prevRow?.assigned_spoc_email || null,
        match_confidence: prevRow?.matched_tour_id ? 100 : 0,
        urgency: 'normal',
        draft_from_alias: 'WhatsApp Business',
        draft_to: displayPhone,
        draft_subject: `WhatsApp Reply to ${params.contactName || displayPhone}`,
        draft_body_html: `<p>${bodyText.replace(/\n/g, '<br/>')}</p>`,
        draft_body_text: bodyText,
        status: 'approved_sent',
        approved_by: actor.userId,
        approved_by_name: actor.displayName,
        approved_at: nowIso,
        sent_gmail_message_id: sentId,
        updated_at: nowIso,
      });
    }

    return { sentMessageId: sendRes.sentMessageId || null };
  }
}
