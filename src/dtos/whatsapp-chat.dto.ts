export interface WhatsAppChatBubbleDTO {
  id: string;
  direction: 'inbound' | 'outbound';
  text: string;
  timestamp: string;
  senderLabel: string;
  draftId?: string;
}

export interface WhatsAppConversationDTO {
  phoneDigits: string;
  displayPhone: string;
  contactName: string;
  matchedTourId: string | null;
  matchedTourLabel: string | null;
  assignedSpocName: string | null;
  lastMessageText: string;
  lastMessageAt: string;
  lastInboundAt: string | null;
  windowOpen24h: boolean;
  pendingCount: number;
  latestPendingDraft: {
    id: string;
    text: string;
    detectedIntent: string | null;
    replyToWamid: string | null;
  } | null;
  messages: WhatsAppChatBubbleDTO[];
}
