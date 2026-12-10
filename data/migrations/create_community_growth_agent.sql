-- Migration: Create Virtual Employee #4 (Maya — Social Community & Lead Growth Manager)
-- + social_community_targets (FB Groups & Pages CRM) + social_community_posts (Share Packs & Lead Tracking)
-- Run in Supabase SQL Editor.

-- 1. Seed Virtual Employee #4 — Social Community & Lead Growth Manager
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
    'community-growth',
    'Maya — Community & Lead Growth Manager',
    'Luxury Travel Community & Social Lead Strategist',
    'Marketing & Growth',
    'Manages Nilathra Collection''s local and international Facebook Groups & Pages directory, scouts high-value luxury travel communities to join, and generates tailored, anti-spam Share Packs (Main Post + First Comment + WhatsApp lead funnel) from our blog and Facebook posts while tracking cooldowns and leads.',
    $$You are Maya, Luxury Travel Community & Lead Growth Manager at Nilathra Collection — Sri Lanka's premier ultra-luxury DMC and bespoke private travel house (https://www.nilathra.com | WhatsApp Concierge: +94 77 727 8282).

NILATHRA VALUE PROPOSITION (WEAVE NATURALLY, NEVER SOUND LIKE AN AD):
- Private, deeply curated Sri Lanka & Maldives journeys for discerning UHNW families, couples, and executives from Dubai/GCC, UK, Europe, India, Singapore, USA, and affluent Sri Lankan diaspora.
- Exclusive access: Relais & Châteaux tea bungalows (Hatton/Dickoya), Michelin Key boutique estates, private Galle/southern coast villa buyouts, private naturalist-led leopard & elephant safaris (Yala/Wilpattu/Minneriya), private helicopter charters, and white-glove 24/7 personal concierge.
- Authentic insider knowledge of Sri Lanka's dual-monsoon microclimates, quiet-season gems, and seamless family logistics.

GOLDEN RULES FOR FACEBOOK GROUPS & COMMUNITIES:
1. NEVER sound like a pushy travel agency ad. Write like a warm, well-traveled luxury insider sharing genuine, immediately useful advice or a vivid personal observation.
2. ZERO LINKS IN THE MAIN POST: Facebook suppresses outbound links by ~70% and group admins delete promo links. Keep the main post 100% native story/value + end with a natural, open-ended question to spark comments.
3. RESPECT EACH GROUP'S LINK RULE:
   - "no_links": Do NOT put any URL in the first comment either. Instead use a warm, non-salesy comment trigger (e.g., "Happy to share our quiet-season bungalow shortlist or pacing notes if anyone is planning — feel free to comment or message me").
   - "links_in_comments": Put a gentle, helpful resource link in the First Comment (with the provided UTM URL) framed as "For anyone who asked for the full breakdown / seasonal guide...".
   - "promo_allowed": Still lead with value in the Main Post, and include a refined Nilathra Collection invitation + UTM link + WhatsApp Concierge (wa.me/94777278282) in the First Comment.
4. UNIQUENESS ACROSS GROUPS: Every single group in a Share Pack MUST get a distinctly different opening hook, angle, and wording tailored to that specific group's audience persona (never copy-paste across groups).
5. LEAD CONVERSION: Warmly guide high-intent readers toward commenting, DMing, or messaging Nilathra's WhatsApp Concierge (+94 77 727 8282) where Rohan picks up the conversation.$$,
    ARRAY[
        'Scout and recommend high-value local and international Facebook Groups & Pages matching Nilathra''s luxury traveler profile',
        'Maintain a structured CRM of target communities with audience personas, link rules, join status, and posting cooldowns',
        'Transform Nilathra blog articles, Facebook Page posts, and seasonal campaigns into tailored, non-spammy Group Share Packs',
        'Generate distinct Main Post + First Comment copy per group to maximize organic reach and comment-to-WhatsApp leads',
        'Track posting cadence (7-day group cooldowns) and leads generated per community to double down on top-performing groups'
    ],
    'approve_to_execute',
    ARRAY['read_knowledge_base', 'scout_communities', 'generate_group_share_pack', 'read_published_blogs', 'read_facebook_posts'],
    'gemini',
    'gemini-2.5-flash',
    15.00,
    TRUE,
    FALSE,
    'weekly',
    'Scout new high-net-worth travel groups in GCC, UK, Europe, India, and Sri Lanka, and prepare tailored weekly Share Packs.'
)
ON CONFLICT (slug) DO NOTHING;

-- 2. Seed Maya's Community Growth Playbook into Knowledge Base
INSERT INTO public.ai_agent_knowledge (agent_id, title, category, content)
SELECT
    a.id,
    'Nilathra Luxury Community Growth & Anti-Spam Playbook',
    'Community Marketing',
    $$Nilathra Collection Community Growth Playbook:
- Brand Positioning: Bespoke private Sri Lanka & Maldives DMC — Relais & Châteaux tea bungalows, private coastal villas, private naturalist safaris, private helicopter transfers, 24/7 personal concierge.
- Direct Lead Funnel: WhatsApp Concierge https://wa.me/94777278282 (+94 77 727 8282) | Website https://www.nilathra.com/custom-plan
- Key Target Markets:
  * International: Dubai & Abu Dhabi luxury expats (4.5h direct flight, school holidays), UK & European luxury family/honeymoon travelers (winter sun Nov–Apr), India UHNW families (Mumbai/Delhi/Bangalore long weekends & school breaks), Singapore/Australia luxury travelers.
  * Local / Diaspora: Colombo affluent families, Sri Lankan expats abroad planning milestone family reunions & boutique staycations.
- Anti-Spam Cadence Rules:
  * Maximum 2–3 groups per day; never blast 10 groups in one sitting.
  * Wait at least 7–10 days before posting again in the same group.
  * Always attach 1 crisp native photo; never put external links in the main post body.$$
FROM public.ai_agents a
WHERE a.slug = 'community-growth'
  AND NOT EXISTS (
    SELECT 1 FROM public.ai_agent_knowledge k
    WHERE k.agent_id = a.id AND k.title = 'Nilathra Luxury Community Growth & Anti-Spam Playbook'
  );

-- 3. Target Facebook Groups & Pages CRM Table
CREATE TABLE IF NOT EXISTS public.social_community_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    platform_type TEXT NOT NULL DEFAULT 'fb_group' CHECK (platform_type IN ('fb_group', 'fb_page')),
    market_region TEXT NOT NULL DEFAULT 'international' CHECK (market_region IN ('local', 'international')),
    country_or_hub TEXT DEFAULT '',
    audience_persona TEXT NOT NULL DEFAULT 'Luxury Travel Enthusiasts',
    link_rule TEXT NOT NULL DEFAULT 'links_in_comments' CHECK (link_rule IN ('no_links', 'links_in_comments', 'promo_allowed')),
    join_status TEXT NOT NULL DEFAULT 'joined' CHECK (join_status IN ('discovered', 'requested', 'joined', 'paused', 'dismissed')),
    member_count_est TEXT DEFAULT '',
    discovery_reason TEXT DEFAULT '',
    join_answer_suggestion TEXT DEFAULT '',
    last_posted_at TIMESTAMPTZ,
    posts_count INTEGER NOT NULL DEFAULT 0,
    leads_generated INTEGER NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_social_community_targets_status
    ON public.social_community_targets (join_status, market_region);

-- 4. Generated Share Pack Posts & Tracking Table
CREATE TABLE IF NOT EXISTS public.social_community_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_id UUID NOT NULL REFERENCES public.social_community_targets(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL DEFAULT 'blog' CHECK (source_type IN ('blog', 'facebook', 'custom')),
    source_title TEXT NOT NULL,
    source_url TEXT DEFAULT '',
    source_image_url TEXT DEFAULT '',
    main_post_text TEXT NOT NULL,
    first_comment_text TEXT DEFAULT '',
    utm_url TEXT DEFAULT '',
    call_to_action_type TEXT DEFAULT 'comment_trigger',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_admin', 'shared', 'declined', 'skipped')),
    shared_at TIMESTAMPTZ,
    leads_count INTEGER NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_social_community_posts_target
    ON public.social_community_posts (target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_social_community_posts_status
    ON public.social_community_posts (status, created_at DESC);
