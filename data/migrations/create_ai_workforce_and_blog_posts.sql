-- Migration: Multi-Agent AI Workforce Framework + Dynamic Blog Posts Table
-- Run in Supabase SQL Editor.

-- 1. Virtual Employee Registry (ai_agents)
CREATE TABLE IF NOT EXISTS public.ai_agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    job_title TEXT NOT NULL,
    department TEXT NOT NULL DEFAULT 'Marketing & Editorial',
    description TEXT,
    persona_prompt TEXT NOT NULL,
    responsibilities TEXT[] NOT NULL DEFAULT '{}',
    authority_level TEXT NOT NULL DEFAULT 'approve_to_execute'
        CHECK (authority_level IN ('draft_only', 'approve_to_execute', 'autonomous')),
    allowed_tools TEXT[] NOT NULL DEFAULT '{}',
    model_provider TEXT NOT NULL DEFAULT 'gemini'
        CHECK (model_provider IN ('gemini', 'openai')),
    model_name TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
    monthly_budget_usd NUMERIC(10, 2) NOT NULL DEFAULT 20.00,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Per-Agent & Global Knowledge Base (ai_agent_knowledge)
CREATE TABLE IF NOT EXISTS public.ai_agent_knowledge (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID REFERENCES public.ai_agents(id) ON DELETE CASCADE, -- NULL = Global shared knowledge for all agents
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Brand & SOP',
    content TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_agent_knowledge_agent_id ON public.ai_agent_knowledge (agent_id);

-- 3. Agent Runs, Revision Threads & Cost Audit Log (ai_agent_runs)
CREATE TABLE IF NOT EXISTS public.ai_agent_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES public.ai_agents(id) ON DELETE CASCADE,
    initiated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    initiated_by_name TEXT,
    title TEXT NOT NULL,
    brief_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    messages_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    output_json JSONB,
    status TEXT NOT NULL DEFAULT 'awaiting_approval'
        CHECK (status IN ('running', 'awaiting_approval', 'approved', 'rejected', 'published', 'failed')),
    error_message TEXT,
    model_used TEXT,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
    published_entity_id TEXT,
    approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_agent_created ON public.ai_agent_runs (agent_id, created_at DESC);

-- 4. Dynamic Blog Posts Table (merged with static blog-posts.ts for instant publishing)
CREATE TABLE IF NOT EXISTS public.blog_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    excerpt TEXT NOT NULL,
    content TEXT NOT NULL,
    image TEXT NOT NULL DEFAULT '/images/ceylon_tea_trails_mansion_suv.webp',
    category TEXT NOT NULL DEFAULT 'Luxury Travel',
    author TEXT NOT NULL DEFAULT 'Nilathra Editorial',
    reading_time TEXT NOT NULL DEFAULT '8 min read',
    keywords TEXT[] NOT NULL DEFAULT '{}',
    faq JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
    source_run_id UUID REFERENCES public.ai_agent_runs(id) ON DELETE SET NULL,
    author_agent_id UUID REFERENCES public.ai_agents(id) ON DELETE SET NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_status_published ON public.blog_posts (status, published_at DESC);

-- Enable RLS
ALTER TABLE public.ai_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_knowledge ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

-- Admin-only policies for AI Workforce tables
DROP POLICY IF EXISTS admin_all_ai_agents ON public.ai_agents;
CREATE POLICY admin_all_ai_agents ON public.ai_agents FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin'))
WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin'));

DROP POLICY IF EXISTS admin_all_ai_agent_knowledge ON public.ai_agent_knowledge;
CREATE POLICY admin_all_ai_agent_knowledge ON public.ai_agent_knowledge FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin'))
WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin'));

DROP POLICY IF EXISTS admin_all_ai_agent_runs ON public.ai_agent_runs;
CREATE POLICY admin_all_ai_agent_runs ON public.ai_agent_runs FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin'))
WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin'));

-- Public read on published blog_posts, Admin full access
DROP POLICY IF EXISTS public_read_published_blog_posts ON public.blog_posts;
CREATE POLICY public_read_published_blog_posts ON public.blog_posts FOR SELECT TO anon, authenticated
USING (status = 'published');

DROP POLICY IF EXISTS admin_all_blog_posts ON public.blog_posts;
CREATE POLICY admin_all_blog_posts ON public.blog_posts FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin'))
WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin'));

-- Seed Virtual Employee #1: Blog Writer Agent
INSERT INTO public.ai_agents (
    slug, name, job_title, department, description, persona_prompt,
    responsibilities, authority_level, allowed_tools, model_provider, model_name, monthly_budget_usd
)
VALUES (
    'blog-writer',
    'Aria — Senior Travel Editor',
    'Luxury Travel & SEO Blog Writer',
    'Editorial & Content Marketing',
    'Specializes in authoring SEO- and AI-search-optimized luxury Sri Lanka & Maldives travel journal articles tailored to UHNW, royal, family, and bespoke cultural travelers.',
    'You are Aria, Senior Luxury Travel Editor at Nilathra Collection — Sri Lanka''s premier independent ultra-luxury Destination Management Company (DMC). You write refined, evocative, deeply accurate editorial articles matching Condé Nast Traveler and Aman Resorts standards. You never use generic travel-brochure clichés. You weave natural internal links to Nilathra pages, craft high-intent FAQ pairs for Google & AI search engines, and honor strict client confidentiality and cultural authenticity.',
    ARRAY[
        'Research brand knowledge base and existing articles to avoid duplicate topics',
        'Draft long-form, SEO & GEO-optimized luxury travel articles in Markdown',
        'Generate high-intent FAQ pairs for FAQPage JSON-LD rich snippets',
        'Insert contextual internal links to Nilathra destination, plan, and journal pages',
        'Revise drafts interactively based on director feedback before human-approved publishing'
    ],
    'approve_to_execute',
    ARRAY['read_knowledge_base', 'read_existing_blogs', 'draft_blog_post', 'publish_blog_post'],
    'gemini',
    'gemini-2.5-flash',
    20.00
)
ON CONFLICT (slug) DO NOTHING;

-- Seed Starter Global & Blog Writer Knowledge Base
INSERT INTO public.ai_agent_knowledge (agent_id, title, category, content)
SELECT
    NULL::uuid,
    'Nilathra Collection Brand Identity & Sovereign Pillars',
    'Brand Identity',
    $$Nilathra Collection is Sri Lanka's premier independent luxury DMC and private concierge (Head Office: 2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250 | Website: https://www.nilathra.com).
Core Differentiators:
- Strict intake cap of 12-15 active journeys per month for 1-on-1 senior director stewardship.
- Over 95% of Ultra VIP journeys operate under strict Non-Disclosure Agreements (NDAs).
- Full estate buyouts including MICHELIN Three-Key distinction properties and Relais & Châteaux member tea-estate bungalows in Hatton.
- Tarmac jet-side VIP clearance at BIA, private helicopter charters (/imperial-helicopter), B6/B7 armored SUVs, close protection security, vetted nannies, and certified Halal & international private chefs.
- Twin-island Sri Lanka + Maldives escapes coordinated via our Male' desk.$$
WHERE NOT EXISTS (
    SELECT 1 FROM public.ai_agent_knowledge WHERE title = 'Nilathra Collection Brand Identity & Sovereign Pillars'
);

INSERT INTO public.ai_agent_knowledge (agent_id, title, category, content)
SELECT
    a.id,
    'Internal Link Map & SEO Guidelines',
    'SEO & GEO Playbook',
    $$Always weave 3-6 natural internal Markdown links into every article using these verified Nilathra routes:
- /custom-plan (Design Your Bespoke Journey)
- /plans/ultra-vip (Ultra VIP Collection)
- /plans/luxury (Ceylon Luxury Collection)
- /imperial-helicopter (Imperial Helicopter Charters)
- /wild-ceylon (Wild Ceylon Safaris)
- /for-vip (Sovereign Privacy & VIP Protocols)
- /destinations/yala, /destinations/sigiriya, /destinations/galle, /destinations/ella, /destinations/colombo, /destinations/kandy, /destinations/nuwara-eliya, /destinations/weligama-mirissa, /destinations/trincomalee
- /blog/what-local-sri-lankan-dishes-should-i-try (Authentic Sri Lankan Dishes Guide)
- /blog/bespoke-5-14-day-itineraries-for-dubai-families (Dubai Families 5-14-Day Blueprint)
SEO & GEO Rules:
- Include 12-16 targeted keywords (long-tail luxury & buyer-intent queries).
- Write a crisp 160-240 character excerpt summarizing the core value proposition.
- Include 4-5 concise, factual FAQ pairs optimized for Google FAQPage schema and AI answer engines.$$
FROM public.ai_agents a
WHERE a.slug = 'blog-writer'
  AND NOT EXISTS (
    SELECT 1 FROM public.ai_agent_knowledge WHERE title = 'Internal Link Map & SEO Guidelines'
);
