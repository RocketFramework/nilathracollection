import { SpocChannel, SpocDraftStatus, SpocSenderCategory, SpocUrgency } from '@/types/ai-workforce.type';
import { TaskPriority } from '@/types/types';

export interface SpocProposedTaskDTO {
  id: string;
  title: string;
  description: string;
  target_team: 'finance' | 'spoc' | 'operations' | 'admin';
  recommended_assignee_id: string | null;
  recommended_assignee_name: string | null;
  priority: TaskPriority;
  due_date: string | null; // YYYY-MM-DD
  step_key: string;
  created_task_id?: string | null;
  created_task_no?: number | null;
}

export interface SpocEmailDraftDTO {
  id: string;
  agent_id: string | null;
  channel: SpocChannel;
  gmail_message_id: string;
  gmail_thread_id: string;
  message_id_header: string | null;

  sender_email: string;
  sender_phone: string | null;
  sender_name: string | null;
  recipient_alias: string;
  cc_header: string | null;
  subject: string;
  received_at: string;
  incoming_snippet: string | null;
  incoming_body_text: string | null;
  thread_summary: string | null;

  sender_category: SpocSenderCategory;
  matched_tour_id: string | null;
  matched_tour_label: string | null;
  assigned_spoc_id: string | null;
  assigned_spoc_name: string | null;
  assigned_spoc_email: string | null;
  match_confidence: number;
  match_reasoning: string | null;

  detected_intent: string | null;
  urgency: SpocUrgency;
  spoc_briefing_notes: string | null;
  risk_flags: string[];
  suggested_actions: string[];
  proposed_tasks: SpocProposedTaskDTO[];

  draft_from_alias: string;
  draft_to: string;
  draft_cc: string | null;
  draft_subject: string;
  draft_body_html: string;
  draft_body_text: string | null;

  status: SpocDraftStatus;
  approved_by: string | null;
  approved_by_name: string | null;
  approved_at: string | null;
  sent_gmail_message_id: string | null;
  rejection_reason: string | null;
  error_message: string | null;

  model_used: string | null;
  prompt_tokens: number;
  completion_tokens: number;
  estimated_cost_usd: number;
  created_at: string;
  updated_at: string;
}

export interface SpocTourOptionDTO {
  id: string;
  label: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  tourist_name: string;
  tourist_email: string | null;
  tourist_phone: string | null;
  assigned_spoc_id: string | null;
  assigned_spoc_name: string | null;
  assigned_spoc_email: string | null;
}

export interface UpdateSpocDraftDTO {
  draft_from_alias: string;
  draft_to: string;
  draft_cc?: string;
  draft_subject: string;
  draft_body_text: string;
  draft_body_html?: string;
}

export interface SpocInboxScanResultDTO {
  scannedCount: number;
  newlyDraftedCount: number;
  ignoredNoiseCount: number;
  skippedAlreadyProcessedCount: number;
  errors: string[];
  draftsCreated: SpocEmailDraftDTO[];
}
