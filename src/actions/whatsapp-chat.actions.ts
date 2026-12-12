'use server';

import { revalidatePath } from 'next/cache';
import { WhatsAppChatService } from '@/services/whatsapp-chat.service';

export async function listWhatsAppConversationsAction() {
  try {
    const conversations = await WhatsAppChatService.listConversations();
    return { success: true, conversations };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to load WhatsApp conversations.',
      conversations: [],
    };
  }
}

export async function sendWhatsAppLiveMessageAction(params: {
  toPhone: string;
  bodyText: string;
  contactName?: string;
  resolveDraftId?: string | null;
}) {
  try {
    const result = await WhatsAppChatService.sendLiveMessage(params);
    revalidatePath('/admin/whatsapp');
    revalidatePath('/admin/ai-workforce');
    return { success: true, ...result };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to send WhatsApp message.',
    };
  }
}
