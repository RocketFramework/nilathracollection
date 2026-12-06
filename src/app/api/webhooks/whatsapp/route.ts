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
      try {
        const draft = await ConciergeSpocService.triageInboundWhatsAppMessage(msg);
        if (draft) draftedCount++;
      } catch (err) {
        console.error(`WhatsApp SPOC triage error for ${msg.wamid}:`, err);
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
