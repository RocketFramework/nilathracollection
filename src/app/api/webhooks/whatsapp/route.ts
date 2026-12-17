import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { WhatsAppService } from '@/services/whatsapp.service';
import { ConciergeSpocService } from '@/services/concierge-spoc.service';

export const maxDuration = 60;

/**
 * Meta WhatsApp Cloud API Webhook Verification (GET).
 * Configure in Meta Developer Dashboard -> WhatsApp -> Configuration -> Webhook:
 *   Callback URL: https://www.nilathra.com/api/webhooks/whatsapp
 *   Verify Token: value of WHATSAPP_VERIFY_TOKEN env var
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');

  const verified = WhatsAppService.verifyWebhookChallenge(mode, token, challenge);
  if (verified) {
    return new Response(verified, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json({ error: 'Webhook verification failed.' }, { status: 403 });
}

/**
 * Meta WhatsApp Cloud API Inbound Message Receiver (POST).
 * Receives real-time WhatsApp messages, triages each via Rohan (Concierge SPOC),
 * and queues an approval-ready WhatsApp reply draft in ai_spoc_email_drafts.
 */
export async function POST(req: Request) {
  try {
    const payload = await req.json();
    const inboundMessages = WhatsAppService.extractInboundMessages(payload);

    if (inboundMessages.length === 0) {
      // Status updates (sent/delivered/read receipts) — acknowledge 200 OK
      return NextResponse.json({ success: true, processed: 0 });
    }

    let draftedCount = 0;
    for (const msg of inboundMessages) {
      // Download & permanently store any inbound WhatsApp image/document before Meta's 5-min URL expires
      if (msg.mediaId) {
        const storedUrl = await WhatsAppService.downloadAndStoreMedia({
          mediaId: msg.mediaId,
          messageType: msg.messageType,
          mimeType: msg.mediaMimeType,
          filename: msg.mediaFilename,
        });
        if (storedUrl) {
          msg.mediaUrl = storedUrl;
          const isImg = msg.messageType === 'image' || msg.messageType === 'sticker';
          const marker = isImg
            ? `[MEDIA_IMAGE:${storedUrl}]`
            : `[MEDIA_FILE:${storedUrl}|${msg.mediaFilename || msg.messageType}]`;
          msg.text = `${msg.text}\n${marker}`;
        }
      }

      let draft: Awaited<ReturnType<typeof ConciergeSpocService.triageInboundWhatsAppMessage>> = null;
      let triageError: string | null = null;

      try {
        draft = await ConciergeSpocService.triageInboundWhatsAppMessage(msg);
        if (draft) draftedCount++;
      } catch (err: any) {
        triageError = err?.message || 'Unknown triage error';
        console.error(`WhatsApp SPOC triage error for ${msg.wamid}:`, err);
      }

      // Send backup email alert whenever a fresh message is triaged (or if triage failed so nothing is missed).
      // Skips duplicate Meta webhook retries where triage returned null without error.
      if (draft || triageError) {
        await WhatsAppService.sendInboundAlertEmail({
          message: msg,
          matchedTourLabel: draft?.matched_tour_label,
          assignedSpocName: draft?.assigned_spoc_name,
          detectedIntent: draft?.detected_intent,
          draftReplyText: draft?.draft_body_text,
          triageError,
        }).catch((e) => console.error('WhatsApp backup alert email error:', e));
      }
    }

    if (draftedCount > 0) {
      revalidatePath('/admin/ai-workforce');
    }

    return NextResponse.json({
      success: true,
      received: inboundMessages.length,
      drafted: draftedCount,
    });
  } catch (error: any) {
    console.error('WhatsApp webhook POST error:', error);
    // Always return 200 to Meta for malformed payloads after logging so Meta doesn't disable the webhook
    return NextResponse.json({ success: false, error: error?.message || 'Webhook error' }, { status: 200 });
  }
}
