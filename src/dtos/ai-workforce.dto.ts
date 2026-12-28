import {
  AiAgentAuthorityLevel,
  AiAgentRunStatus,
  AiModelProvider,
} from '@/types/ai-workforce.type';

export interface AiAgentDTO {
  id: string;
  slug: string;
  name: string;
  job_title: string;
  department: string;
  description: string | null;
  persona_prompt: string;
  responsibilities: string[];
  authority_level: AiAgentAuthorityLevel;
  allowed_tools: string[];
  model_provider: AiModelProvider;
  model_name: string;
  monthly_budget_usd: number;
  is_active: boolean;
  autopilot_enabled?: boolean;
  autopilot_frequency?: 'daily' | 'every_2_days' | 'weekly' | 'biweekly' | 'monthly';
  autopilot_day_of_week?: number; // 0=Sun..6=Sat
  autopilot_notify_email?: string | null;
  autopilot_focus_notes?: string | null;
  autopilot_last_run_at?: string | null;
  created_at?: string;
  updated_at?: string;
  // Computed metrics for Hub display
  knowledge_count?: number;
  monthly_runs_count?: number;
  monthly_spend_usd?: number;
}

export interface SaveAiAgentDTO {
  id?: string;
  slug: string;
  name: string;
  job_title: string;
  department: string;
  description?: string | null;
  persona_prompt: string;
  responsibilities: string[];
  authority_level: AiAgentAuthorityLevel;
  allowed_tools: string[];
  model_provider: AiModelProvider;
  model_name: string;
  monthly_budget_usd: number;
  is_active: boolean;
  autopilot_enabled?: boolean;
  autopilot_frequency?: 'daily' | 'every_2_days' | 'weekly' | 'biweekly' | 'monthly';
  autopilot_day_of_week?: number;
  autopilot_notify_email?: string | null;
  autopilot_focus_notes?: string | null;
}

export interface AiAgentKnowledgeDTO {
  id: string;
  agent_id: string | null; // null = global shared KB
  title: string;
  category: string;
  content: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SaveAiAgentKnowledgeDTO {
  id?: string;
  agent_id: string | null;
  title: string;
  category: string;
  content: string;
  is_active: boolean;
}

export type AriaSourceMode = 'random' | 'google_trends' | 'traveller_prompts' | 'facebook_page';
export type AriaMarketFocus = 'random' | 'EN' | 'DE' | 'FR';

export interface BlogDraftOutputDTO {
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  readingTime: string;
  image: string;
  keywords: string[];
  faq: Array<{ question: string; answer: string }>;
  content: string;
  editorNotes?: string;
  suggestedImages?: Array<{ placement: string; prompt: string }>;
  pinterestQuotes?: Array<{ title?: string; quote: string }>;
  sourceChannel?: 'google_trends' | 'traveller_prompts' | 'facebook_page' | 'manual';
  targetMarket?: 'EN' | 'DE' | 'FR';
}

export interface BlogWriterBriefDTO {
  topic: string;
  targetAudience: string;
  category: string;
  tone?: string;
  wordCount?: number;
  destinations?: string;
  mustInclude?: string;
  heroImage?: string;
}

export interface LinkedInPostDraftDTO {
  title: string;
  hook: string;
  body: string;
  hashtags: string[];
  linkUrl?: string;
  linkTitle?: string;
  imageUrl?: string;
  sourceBlogSlug?: string | null;
  editorNotes?: string;
  postUrn?: string | null;
}

export interface LinkedInBriefDTO {
  topic: string;
  targetAudience?: string;
  tone?: string;
  linkUrl?: string;
  mustInclude?: string;
}

export interface LinkedInConnectionStatusDTO {
  directApiConfigured: boolean;
  webhookConfigured: boolean;
  organizationUrn: string | null;
  mode: 'direct_api' | 'webhook' | 'draft_only';
}

export interface AiAgentRunMessageDTO {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface AiAgentRunDTO {
  id: string;
  agent_id: string;
  initiated_by: string | null;
  initiated_by_name: string | null;
  title: string;
  brief_json: Record<string, any>;
  messages_json: AiAgentRunMessageDTO[];
  output_json: BlogDraftOutputDTO | Record<string, any> | null;
  status: AiAgentRunStatus;
  error_message: string | null;
  model_used: string | null;
  prompt_tokens: number;
  completion_tokens: number;
  estimated_cost_usd: number;
  published_entity_id: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}
