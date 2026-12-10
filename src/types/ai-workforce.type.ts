export type AiAgentAuthorityLevel = 'draft_only' | 'approve_to_execute' | 'autonomous';
export type AiModelProvider = 'gemini' | 'openai';
export type AiAgentRunStatus =
  | 'running'
  | 'awaiting_approval'
  | 'approved'
  | 'rejected'
  | 'published'
  | 'failed';

export const AI_AGENT_AUTHORITY_LABELS: Record<AiAgentAuthorityLevel, string> = {
  draft_only: 'Draft Only (Human Executes)',
  approve_to_execute: 'Approve to Execute (Human Gate)',
  autonomous: 'Autonomous (Auto-Execute)',
};

export const AI_MODEL_OPTIONS: Array<{
  provider: AiModelProvider;
  model: string;
  label: string;
  inputPer1M: number;
  outputPer1M: number;
}> = [
  {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash (Fast & Low Cost)',
    inputPer1M: 0.30,
    outputPer1M: 2.50,
  },
  {
    provider: 'gemini',
    model: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro (Deep Editorial Nuance)',
    inputPer1M: 1.25,
    outputPer1M: 10.00,
  },
  {
    provider: 'openai',
    model: 'gpt-4o',
    label: 'OpenAI GPT-4o (High Polish)',
    inputPer1M: 2.50,
    outputPer1M: 10.00,
  },
  {
    provider: 'openai',
    model: 'gpt-4o-mini',
    label: 'OpenAI GPT-4o Mini (Budget)',
    inputPer1M: 0.15,
    outputPer1M: 0.60,
  },
];

export const AI_AGENT_AVAILABLE_TOOLS = [
  { id: 'read_knowledge_base', label: 'Read Knowledge Base', group: 'shared' },
  { id: 'read_existing_blogs', label: 'Read Existing Blog Catalog', group: 'editorial' },
  { id: 'draft_blog_post', label: 'Draft & Revise Blog Articles', group: 'editorial' },
  { id: 'publish_blog_post', label: 'Publish Blog Articles (Gated by Authority)', group: 'editorial' },
  { id: 'draft_linkedin_post', label: 'Draft & Revise LinkedIn Company Posts', group: 'linkedin' },
  { id: 'publish_linkedin_post', label: 'Publish to LinkedIn Company Page', group: 'linkedin' },
  { id: 'read_gmail_inbox', label: 'Read Inbound Gmail (@nilathra.com)', group: 'spoc' },
  { id: 'read_whatsapp_inbox', label: 'Receive Inbound WhatsApp Messages (Webhook)', group: 'spoc' },
  { id: 'read_active_tours', label: 'Read Active Tours, Itineraries & Companions', group: 'spoc' },
  { id: 'read_tour_tasks', label: 'Read Existing Tour Tasks & Statuses', group: 'spoc' },
  { id: 'create_tour_tasks', label: 'Propose & Create Tasks in Task Manager', group: 'spoc' },
  { id: 'read_tour_pos', label: 'Read Purchase Orders & Supplier Confirmations', group: 'spoc' },
  { id: 'read_tour_financials', label: 'Read Customer Invoices & Payments (Tourist-Firewalled)', group: 'spoc' },
  { id: 'draft_spoc_reply', label: 'Draft Concierge SPOC Replies (Email & WhatsApp)', group: 'spoc' },
  { id: 'send_spoc_reply', label: 'Send Approved Email Replies via Gmail Send-As', group: 'spoc' },
  { id: 'send_whatsapp_reply', label: 'Send Approved WhatsApp Replies via Meta Cloud API', group: 'spoc' },
  { id: 'scout_communities', label: 'Scout Local & International Facebook Groups & Pages', group: 'community' },
  { id: 'generate_group_share_pack', label: 'Generate Persona-Tailored Group Share Packs & UTM Funnels', group: 'community' },
  { id: 'read_published_blogs', label: 'Read Published Nilathra Blog Articles', group: 'community' },
  { id: 'read_facebook_posts', label: 'Read Nilathra Facebook Page Posts', group: 'community' },
] as const;

export type SpocChannel = 'email' | 'whatsapp';
export type SpocSenderCategory = 'tourist' | 'supplier' | 'inquiry' | 'noise';
export type SpocDraftStatus = 'pending_approval' | 'approved_sent' | 'rejected' | 'ignored' | 'failed';
export type SpocUrgency = 'low' | 'normal' | 'high' | 'urgent';
