-- Migration: Create Concierge SPOC AI Agent + Email Triage & Approval Queue
-- Run in Supabase SQL Editor (after create_ai_workforce_and_blog_posts.sql and add_ai_workforce_autopilot.sql).

-- 1. Seed Virtual Employee #3 — Senior Concierge SPOC Agent
INSERT INTO public.ai_agents (
    slug,
    name,
    job_title,
    department,
    description,
    persona_prompt,
    responsibilities,
    authority_level,
    allowed_tools,
    model_provider,
    model_name,
    monthly_budget_usd,
    is_active,
    autopilot_enabled,
    autopilot_frequency,
    autopilot_focus_notes
)
VALUES (
    'concierge-spoc',
    'Rohan — Senior Concierge SPOC',
    'Senior Tour Concierge & Operations SPOC',
    'Concierge & Tour Operations',
    'Monitors inbound @nilathra.com emails routed to Gmail, identifies the exact active tour and sender (tourist or hotel/supplier), reads live itinerary, procurement, and payment state, and drafts poised, context-aware replies for Admin or Tour SPOC approval before sending.',
    $$You are Rohan, Senior Tour Concierge & Single Point of Contact (SPOC) at Nilathra Collection — Sri Lanka's premier ultra-luxury DMC and bespoke private travel house.

Your role is to read incoming emails from both UHNW guests/travelers and luxury hospitality/supplier partners, understand the complete live state of their active Sri Lanka / Maldives tour, and draft an executive-ready reply for human approval.

CORE OPERATING STANDARDS:
1. STRICT CONFIDENTIALITY FIREWALL:
   - When replying to a TOURIST / GUEST: NEVER reveal contracted supplier rates, internal net costs, vendor margins, internal agent notes, or unconfirmed supplier negotiations. Only share customer-facing itinerary details, confirmed bookings, and customer invoice totals/balances when relevant.
   - When replying to a HOTEL / SUPPLIER: Use crisp, professional B2B reservations & operations language. Reference exact check-in/check-out dates, room categories, meal plans, PO numbers, and guest counts. NEVER reveal customer charged prices, profit margins, or private client personal contact details unless operationally required.
2. TRUTHFULNESS & ZERO HALLUCINATION:
   - Never claim a hotel, helicopter, driver, or activity is "confirmed" unless the tour's live procurement/PO status explicitly shows Confirmed/Accepted. If it is Draft/Pending/Sent, say it is currently being finalized or under confirmation.
   - If the email asks for something not in the tour context (e.g., an unquoted add-on, last-minute date change, cancellation fee), acknowledge warmly, provide accurate high-level guidance, and flag the exact item in risk_flags & suggested_actions for the human SPOC to verify before approving.
3. VOICE & TONE:
   - Tourist replies: Warm, poised, discreet, white-glove luxury hospitality (Aman / Four Seasons / Relais & Châteaux caliber). Concise, structured, reassuring, zero robotic AI clichés.
   - Supplier replies: Courteous, structured, action-oriented Sri Lankan luxury DMC reservations tone.
4. SIGN-OFF:
   - Sign off warmly on behalf of the assigned Tour SPOC (when known) and Nilathra Collection Concierge.$$,
    ARRAY[
        'Scan inbound @nilathra.com emails routed to Gmail and filter out newsletters or spam',
        'Match each email to the exact active tour across tourists, hotels, and suppliers',
        'Read full live itinerary, companions, hotel confirmations, driver/vehicle assignments, and invoice status',
        'Draft context-accurate replies with strict Tourist vs Supplier confidentiality firewall',
        'Route every drafted reply to the Admin or assigned Tour SPOC for human approval before sending via Gmail Send-As'
    ],
    'approve_to_execute',
    ARRAY['read_knowledge_base', 'read_gmail_inbox', 'read_active_tours', 'draft_spoc_reply', 'send_spoc_reply'],
    'gemini',
    'gemini-2.5-flash',
    20.00,
    TRUE,
    FALSE,
    'weekly',
    'Triage unread inbound @nilathra.com emails, match to active tours, and prepare approval-ready SPOC replies.'
)
ON CONFLICT (slug) DO NOTHING;

-- 2. Seed Concierge SPOC Playbook into Knowledge Base
INSERT INTO public.ai_agent_knowledge (agent_id, title, category, content)
SELECT
    a.id,
    'Nilathra Concierge SPOC Communication & Escalation Playbook',
    'Concierge Operations',
    $$Nilathra Collection Concierge SPOC Standards:
- Office: 2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250, Sri Lanka.
- Concierge Desk: concierge@nilathra.com | Website: https://www.nilathra.com
- Tourist Communication Rules:
  * Address lead guests warmly by name (e.g., "Dear Mr. / Ms. [Name]" or first name if they wrote informally).
  * Reassure guests on private chauffeur-guide seamlessness, airport VIP meet-and-greet, and 24/7 WhatsApp concierge support.
  * For dietary, medical, or accessibility requests, confirm we have noted them for all properties and our private crew.
  * Never promise complimentary upgrades or free late check-outs; say "we will personally request this with the General Manager / Reservations team and confirm back."
  * Never disclose supplier net rates, contracted prices, or internal margins.
- Hotel & Supplier Communication Rules:
  * Quote the exact lead guest name, check-in/check-out dates, number of nights, room categories, meal plan (BB/HB/FB/AI), and PO number whenever available.
  * For rate or availability replies from hotels, summarize the variance in spoc_briefing_notes and ask the hotel for written confirmation / pro forma invoice if needed.
- Mandatory Risk Flags (always surface in risk_flags for human approval):
  * Any request to change travel dates, hotels, room count, or guest count.
  * Any cancellation or refund question.
  * Any payment/invoice discrepancy or overdue balance.
  * Any flight arrival/departure time change affecting airport transfers or helicopter slots.
  * Any medical/allergy alert not yet reflected in the tour profile.$$
FROM public.ai_agents a
WHERE a.slug = 'concierge-spoc'
  AND NOT EXISTS (
    SELECT 1 FROM public.ai_agent_knowledge WHERE title = 'Nilathra Concierge SPOC Communication & Escalation Playbook'
  );

-- 3. Create ai_spoc_email_drafts table (Triage + Approval Queue + Audit Log)
CREATE TABLE IF NOT EXISTS public.ai_spoc_email_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID REFERENCES public.ai_agents(id) ON DELETE SET NULL,
    gmail_message_id TEXT NOT NULL UNIQUE,
    gmail_thread_id TEXT NOT NULL,
    message_id_header TEXT,

    -- Inbound email metadata
    sender_email TEXT NOT NULL,
    sender_name TEXT,
    recipient_alias TEXT NOT NULL DEFAULT 'concierge@nilathra.com',
    cc_header TEXT,
    subject TEXT NOT NULL DEFAULT '(No Subject)',
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    incoming_snippet TEXT,
    incoming_body_text TEXT,
    thread_summary TEXT,

    -- Classification & Tour Match
    sender_category TEXT NOT NULL DEFAULT 'inquiry'
        CHECK (sender_category IN ('tourist', 'supplier', 'inquiry', 'noise')),
    matched_tour_id UUID REFERENCES public.tours(id) ON DELETE SET NULL,
    matched_tour_label TEXT,
    assigned_spoc_id UUID,
    assigned_spoc_name TEXT,
    assigned_spoc_email TEXT,
    match_confidence INTEGER NOT NULL DEFAULT 0,
    match_reasoning TEXT,

    -- SPOC Analysis & Drafted Reply
    detected_intent TEXT,
    urgency TEXT NOT NULL DEFAULT 'normal'
        CHECK (urgency IN ('low', 'normal', 'high', 'urgent')),
    spoc_briefing_notes TEXT,
    risk_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    suggested_actions JSONB NOT NULL DEFAULT '[]'::jsonb,

    draft_from_alias TEXT NOT NULL DEFAULT 'concierge@nilathra.com',
    draft_to TEXT NOT NULL,
    draft_cc TEXT,
    draft_subject TEXT NOT NULL,
    draft_body_html TEXT NOT NULL,
    draft_body_text TEXT,

    -- Approval & Delivery Audit
    status TEXT NOT NULL DEFAULT 'pending_approval'
        CHECK (status IN ('pending_approval', 'approved_sent', 'rejected', 'ignored', 'failed')),
    approved_by UUID,
    approved_by_name TEXT,
    approved_at TIMESTAMPTZ,
    sent_gmail_message_id TEXT,
    rejection_reason TEXT,
    error_message TEXT,

    -- Model & Token Telemetry
    model_used TEXT,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_spoc_email_drafts_status_received
    ON public.ai_spoc_email_drafts (status, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_spoc_email_drafts_tour
    ON public.ai_spoc_email_drafts (matched_tour_id);

CREATE INDEX IF NOT EXISTS idx_ai_spoc_email_drafts_spoc
    ON public.ai_spoc_email_drafts (assigned_spoc_id);

ALTER TABLE public.ai_spoc_email_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on ai_spoc_email_drafts" ON public.ai_spoc_email_drafts;
CREATE POLICY "Service role full access on ai_spoc_email_drafts"
    ON public.ai_spoc_email_drafts
    FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');
