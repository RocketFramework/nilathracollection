-- Migration: Autonomous Weekly Auto-Pilot & Trend-Sensing Schedule for AI Workforce
-- Run in Supabase SQL Editor.

ALTER TABLE public.ai_agents
    ADD COLUMN IF NOT EXISTS autopilot_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS autopilot_frequency TEXT NOT NULL DEFAULT 'weekly'
        CHECK (autopilot_frequency IN ('weekly', 'biweekly', 'monthly')),
    ADD COLUMN IF NOT EXISTS autopilot_day_of_week SMALLINT NOT NULL DEFAULT 1
        CHECK (autopilot_day_of_week >= 0 AND autopilot_day_of_week <= 6),
    ADD COLUMN IF NOT EXISTS autopilot_notify_email TEXT,
    ADD COLUMN IF NOT EXISTS autopilot_focus_notes TEXT,
    ADD COLUMN IF NOT EXISTS autopilot_last_run_at TIMESTAMPTZ;

-- Enable Autonomous Weekly Auto-Pilot on the Blog Writer Agent by default
UPDATE public.ai_agents
SET
    authority_level = 'autonomous',
    autopilot_enabled = TRUE,
    autopilot_frequency = 'weekly',
    autopilot_day_of_week = 1,
    autopilot_focus_notes = 'Focus on trending seasonal Sri Lanka & Maldives luxury travel demand: GCC/Dubai families, European winter sun, MICHELIN Three-Key & Relais & Châteaux estates, private helicopter itineraries, Yala & Minneriya wildlife seasons, and high-intent luxury search queries.',
    updated_at = NOW()
WHERE slug = 'blog-writer';
