-- Migration: Add SEO detail page fields to public.activities
-- Supports dedicated /activities/[slug] pages with rich experience details,
-- suitability (children, elderly, teams, difficulty), rough cost per person, and best time of year.

ALTER TABLE public.activities
    ADD COLUMN IF NOT EXISTS slug TEXT,
    ADD COLUMN IF NOT EXISTS detailed_description TEXT,
    ADD COLUMN IF NOT EXISTS who_can_experience TEXT,
    ADD COLUMN IF NOT EXISTS suitable_for_children BOOLEAN,
    ADD COLUMN IF NOT EXISTS suitable_for_elderly BOOLEAN,
    ADD COLUMN IF NOT EXISTS suitable_for_teams BOOLEAN,
    ADD COLUMN IF NOT EXISTS min_age INTEGER,
    ADD COLUMN IF NOT EXISTS difficulty_level TEXT,
    ADD COLUMN IF NOT EXISTS rough_cost_per_person TEXT,
    ADD COLUMN IF NOT EXISTS cost_notes TEXT,
    ADD COLUMN IF NOT EXISTS best_time_of_year TEXT,
    ADD COLUMN IF NOT EXISTS best_months TEXT[],
    ADD COLUMN IF NOT EXISTS highlights TEXT[],
    ADD COLUMN IF NOT EXISTS what_to_bring TEXT[],
    ADD COLUMN IF NOT EXISTS seo_title TEXT,
    ADD COLUMN IF NOT EXISTS seo_description TEXT;

-- Backfill unique SEO-friendly slugs for existing activities that don't have one yet
WITH base_slugs AS (
    SELECT
        id,
        TRIM(BOTH '-' FROM LOWER(
            REGEXP_REPLACE(
                COALESCE(activity_name, 'activity') ||
                CASE
                    WHEN location_name IS NOT NULL AND TRIM(location_name) <> ''
                    THEN '-' || location_name
                    ELSE ''
                END,
                '[^a-zA-Z0-9]+',
                '-',
                'g'
            )
        )) AS raw_slug
    FROM public.activities
    WHERE slug IS NULL OR TRIM(slug) = ''
),
numbered_slugs AS (
    SELECT
        id,
        raw_slug,
        ROW_NUMBER() OVER (PARTITION BY raw_slug ORDER BY id) AS rn
    FROM base_slugs
)
UPDATE public.activities a
SET slug = CASE
    WHEN n.rn = 1 THEN n.raw_slug
    ELSE n.raw_slug || '-' || a.id::TEXT
END
FROM numbered_slugs n
WHERE a.id = n.id;

-- Enforce uniqueness on non-empty slugs
CREATE UNIQUE INDEX IF NOT EXISTS idx_activities_slug_unique
    ON public.activities (slug)
    WHERE slug IS NOT NULL AND TRIM(slug) <> '';
