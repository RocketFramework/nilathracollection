-- Migration: Create YouTube Outreach Comments table for Maya (Community & Lead Growth Manager)
-- Run in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.youtube_outreach_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id TEXT NOT NULL UNIQUE,
    video_url TEXT NOT NULL,
    video_title TEXT NOT NULL,
    channel_title TEXT DEFAULT '',
    channel_id TEXT DEFAULT '',
    thumbnail_url TEXT DEFAULT '',
    video_description TEXT DEFAULT '',
    published_at TIMESTAMPTZ,
    view_count BIGINT DEFAULT 0,
    search_query TEXT DEFAULT '',
    draft_comment TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'queued', 'posted', 'dismissed', 'failed')),
    posted_comment_id TEXT,
    posted_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_youtube_outreach_comments_status
    ON public.youtube_outreach_comments (status, created_at DESC);
