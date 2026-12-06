-- Migration: Add Omnichannel WhatsApp support to Concierge SPOC (Rohan)
-- Run in Supabase SQL Editor (after create_concierge_spoc_agent.sql).

ALTER TABLE public.ai_spoc_email_drafts
    ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'email'
        CHECK (channel IN ('email', 'whatsapp')),
    ADD COLUMN IF NOT EXISTS sender_phone TEXT;

CREATE INDEX IF NOT EXISTS idx_ai_spoc_email_drafts_channel_status
    ON public.ai_spoc_email_drafts (channel, status, received_at DESC);

-- Add WhatsApp & granular SPOC tools to Rohan (idempotent)
UPDATE public.ai_agents
SET
    allowed_tools = ARRAY[
        'read_knowledge_base',
        'read_gmail_inbox',
        'read_whatsapp_inbox',
        'read_active_tours',
        'read_tour_tasks',
        'create_tour_tasks',
        'read_tour_pos',
        'read_tour_financials',
        'draft_spoc_reply',
        'send_spoc_reply',
        'send_whatsapp_reply'
    ],
    updated_at = NOW()
WHERE slug = 'concierge-spoc';
