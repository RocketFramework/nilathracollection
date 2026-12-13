-- Migration: Create Blog Media Library for Aria's Auto-Pilot & Manual Blog Hero Images
-- Run in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.blog_image_library (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    image_url TEXT NOT NULL,
    title TEXT NOT NULL,
    theme_tags TEXT DEFAULT '',
    used_count INTEGER NOT NULL DEFAULT 0,
    last_used_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blog_image_library_active_usage
    ON public.blog_image_library (is_active, used_count ASC, last_used_at ASC NULLS FIRST);
