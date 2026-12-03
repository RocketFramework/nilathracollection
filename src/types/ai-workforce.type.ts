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
  { id: 'read_knowledge_base', label: 'Read Knowledge Base' },
  { id: 'read_existing_blogs', label: 'Read Existing Blog Catalog' },
  { id: 'draft_blog_post', label: 'Draft & Revise Blog Articles' },
  { id: 'publish_blog_post', label: 'Publish Blog Articles (Gated by Authority)' },
  { id: 'draft_linkedin_post', label: 'Draft & Revise LinkedIn Company Posts' },
  { id: 'publish_linkedin_post', label: 'Publish to LinkedIn Company Page' },
  { id: 'read_gmail_inbox', label: 'Read Inbound Gmail (@nilathra.com)' },
  { id: 'read_active_tours', label: 'Read Active Tours, Itineraries & POs' },
  { id: 'draft_spoc_reply', label: 'Draft Concierge SPOC Email Replies' },
  { id: 'send_spoc_reply', label: 'Send Approved Replies via Gmail Send-As' },
] as const;

export type SpocSenderCategory = 'tourist' | 'supplier' | 'inquiry' | 'noise';
export type SpocDraftStatus = 'pending_approval' | 'approved_sent' | 'rejected' | 'ignored' | 'failed';
export type SpocUrgency = 'low' | 'normal' | 'high' | 'urgent';
