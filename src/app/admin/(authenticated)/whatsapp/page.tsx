import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { WhatsAppChatService } from '@/services/whatsapp-chat.service';
import WhatsAppLiveChatClient from './WhatsAppLiveChatClient';

export const dynamic = 'force-dynamic';

export default async function AdminWhatsAppPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');

  let initialConversations: Awaited<ReturnType<typeof WhatsAppChatService.listConversations>> = [];
  let initialError: string | null = null;

  try {
    initialConversations = await WhatsAppChatService.listConversations();
  } catch (e: any) {
    initialError = e?.message || 'Failed to load WhatsApp conversations.';
  }

  return (
    <WhatsAppLiveChatClient
      initialConversations={initialConversations}
      initialError={initialError}
    />
  );
}
