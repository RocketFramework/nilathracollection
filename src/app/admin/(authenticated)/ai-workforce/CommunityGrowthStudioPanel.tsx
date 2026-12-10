'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Sparkles,
  Compass,
  Plus,
  Copy,
  Check,
  ExternalLink,
  Trash2,
  Loader2,
  CheckCircle2,
  TrendingUp,
  Globe,
  MapPin,
  Clock,
  Pencil,
  Facebook,
  BookOpen,
  PenLine,
  MessageSquare,
  XCircle,
  Youtube,
} from 'lucide-react';
import YouTubeOutreachTab from './YouTubeOutreachTab';
import { AiAgentDTO } from '@/dtos/ai-workforce.dto';
import { AdminBlogPostDTO } from '@/dtos/blog.dto';
import {
  CommunityJoinStatus,
  CommunityLinkRule,
  CommunityMarketRegion,
  CommunityPlatformType,
  CommunityPostStatus,
  CommunitySourceType,
  SaveSocialCommunityTargetDTO,
  ScoutedCommunitySuggestionDTO,
  SocialCommunityPostDTO,
  SocialCommunityTargetDTO,
} from '@/dtos/community-growth.dto';
import {
  getCommunityWorkspaceAction,
  listFacebookPostsForCommunityAction,
  saveCommunityTargetAction,
  updateCommunityJoinStatusAction,
  deleteCommunityTargetAction,
  scoutNewCommunitiesAction,
  generateCommunitySharePackAction,
  markCommunityPostSharedAction,
  updateCommunityPostStatusAction,
  recordCommunityPostLeadAction,
  deleteCommunityPostAction,
} from '@/actions/community-growth.actions';

interface Props {
  agent: AiAgentDTO;
  onNotifySuccess: (msg: string) => void;
  onNotifyError: (msg: string) => void;
}

const LINK_RULE_LABELS: Record<CommunityLinkRule, { label: string; cls: string }> = {
  no_links: { label: 'No Links (DM/Comment Funnel)', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  links_in_comments: { label: 'Link in 1st Comment', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  promo_allowed: { label: 'Promo / Link Allowed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

const JOIN_STATUS_LABELS: Record<CommunityJoinStatus, string> = {
  discovered: 'Discovered',
  requested: 'Join Requested',
  joined: 'Joined & Active',
  paused: 'Paused',
  dismissed: 'Dismissed (Not Useful)',
};

const SCOUT_PRESETS = [
  'Dubai & GCC Luxury Families & Expats',
  'UK & Europe Winter Sun Luxury Travelers',
  'India UHNW Families & Weekend Escapes',
  'Sri Lanka Travel Planning & Insider Tips',
  '5-Star Luxury Hotels, Villas & Honeymoons',
  'Local Sri Lanka Affluent & Diaspora Communities',
];

function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 86400000);
}

export default function CommunityGrowthStudioPanel({
  agent,
  onNotifySuccess,
  onNotifyError,
}: Props) {
  const [subTab, setSubTab] = useState<'pack' | 'directory' | 'scout' | 'youtube'>('pack');
  const [loading, setLoading] = useState(true);
  const [targets, setTargets] = useState<SocialCommunityTargetDTO[]>([]);
  const [posts, setPosts] = useState<SocialCommunityPostDTO[]>([]);
  const [blogs, setBlogs] = useState<AdminBlogPostDTO[]>([]);
  const [fbPosts, setFbPosts] = useState<any[]>([]);
  const [loadingFb, setLoadingFb] = useState(false);

  // Share Pack generator state
  const [sourceType, setSourceType] = useState<CommunitySourceType>('blog');
  const [selectedBlogId, setSelectedBlogId] = useState('');
  const [selectedFbPostId, setSelectedFbPostId] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customContent, setCustomContent] = useState('');
  const [customUrl, setCustomUrl] = useState('https://www.nilathra.com/custom-plan');
  const [extraAngle, setExtraAngle] = useState('');
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [generatingPack, setGeneratingPack] = useState(false);
  const [postFilter, setPostFilter] = useState<'draft' | 'pending_admin' | 'shared' | 'declined' | 'all'>('draft');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Directory CRM state
  const [regionFilter, setRegionFilter] = useState<'all' | CommunityMarketRegion>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CommunityJoinStatus>('all');
  const [showTargetForm, setShowTargetForm] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetForm, setTargetForm] = useState<SaveSocialCommunityTargetDTO>({
    name: '',
    url: '',
    platform_type: 'fb_group',
    market_region: 'international',
    country_or_hub: '',
    audience_persona: 'Luxury Travel Enthusiasts',
    link_rule: 'links_in_comments',
    join_status: 'joined',
    member_count_est: '',
    notes: '',
  });

  // Scout state
  const [scoutFocus, setScoutFocus] = useState(SCOUT_PRESETS[0]);
  const [scoutRegion, setScoutRegion] = useState<'both' | CommunityMarketRegion>('both');
  const [scoutPlatform, setScoutPlatform] = useState<'both' | CommunityPlatformType>('both');
  const [scouting, setScouting] = useState(false);
  const [scoutResults, setScoutResults] = useState<ScoutedCommunitySuggestionDTO[]>([]);
  const [savingScoutIdx, setSavingScoutIdx] = useState<number | null>(null);
  const [requestedScoutIdxs, setRequestedScoutIdxs] = useState<Record<number, boolean>>({});
  const [scoutCustomUrls, setScoutCustomUrls] = useState<Record<number, string>>({});

  const onNotifyErrorRef = React.useRef(onNotifyError);
  onNotifyErrorRef.current = onNotifyError;

  const loadWorkspace = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await getCommunityWorkspaceAction();
      if (!res.success) {
        onNotifyErrorRef.current(res.error || 'Failed to load Community Growth workspace.');
      } else {
        setTargets(res.targets);
        setPosts(res.posts);
        setBlogs(res.blogs);
        setSelectedBlogId((prev) => prev || res.blogs[0]?.id || '');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspace(false);
  }, [loadWorkspace]);

  const loadFacebookPosts = async () => {
    setLoadingFb(true);
    try {
      const res = await listFacebookPostsForCommunityAction();
      if (!res.success) {
        onNotifyError(res.error || 'Could not load Facebook Page posts.');
      } else {
        setFbPosts(res.posts);
        if (res.posts.length > 0) setSelectedFbPostId(res.posts[0].id);
      }
    } finally {
      setLoadingFb(false);
    }
  };

  const joinedTargets = useMemo(
    () => targets.filter((t) => t.join_status === 'joined'),
    [targets]
  );

  const readyTodayTargets = useMemo(
    () =>
      joinedTargets.filter((t) => {
        const d = daysSince(t.last_posted_at);
        return d === null || d >= 7;
      }),
    [joinedTargets]
  );

  const totalShared = useMemo(
    () => targets.reduce((s, t) => s + Number(t.posts_count || 0), 0),
    [targets]
  );
  const totalLeads = useMemo(
    () => targets.reduce((s, t) => s + Number(t.leads_generated || 0), 0),
    [targets]
  );

  const activeTargetsCount = useMemo(
    () => targets.filter((t) => t.join_status !== 'dismissed').length,
    [targets]
  );

  const filteredDirectory = useMemo(
    () =>
      targets.filter((t) => {
        if (regionFilter !== 'all' && t.market_region !== regionFilter) return false;
        if (statusFilter === 'all') {
          return t.join_status !== 'dismissed';
        }
        if (t.join_status !== statusFilter) return false;
        return true;
      }),
    [targets, regionFilter, statusFilter]
  );

  const postStatusCounts = useMemo(() => {
    const counts = { draft: 0, pending_admin: 0, shared: 0, declined: 0, all: posts.length };
    for (const p of posts) {
      if (p.status === 'draft') counts.draft++;
      else if (p.status === 'pending_admin') counts.pending_admin++;
      else if (p.status === 'shared') counts.shared++;
      else if (p.status === 'declined') counts.declined++;
    }
    return counts;
  }, [posts]);

  const filteredPosts = useMemo(
    () =>
      posts.filter((p) => {
        if (postFilter === 'all') return true;
        return p.status === postFilter;
      }),
    [posts, postFilter]
  );

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onNotifyError('Clipboard copy failed.');
    }
  };

  const handleAutoPickTop3 = () => {
    const sorted = [...readyTodayTargets].sort((a, b) => {
      if (b.leads_generated !== a.leads_generated) return b.leads_generated - a.leads_generated;
      const da = daysSince(a.last_posted_at) ?? 9999;
      const db = daysSince(b.last_posted_at) ?? 9999;
      return db - da;
    });
    const pick = sorted.slice(0, 3).map((t) => t.id);
    if (pick.length === 0) {
      onNotifyError('No joined groups are past their 7-day cooldown yet. Add or join more groups first.');
      return;
    }
    setSelectedTargetIds(pick);
    onNotifySuccess(`Selected top ${pick.length} ready communities for today's cadence.`);
  };

  const toggleTargetSelection = (id: string) => {
    setSelectedTargetIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGeneratePack = async () => {
    if (selectedTargetIds.length === 0) {
      onNotifyError('Select at least 1 joined group or page first.');
      return;
    }

    let sourceTitle = '';
    let sourceContent = '';
    let sourceUrl = '';
    let sourceImageUrl = '';

    if (sourceType === 'blog') {
      const blog = blogs.find((b) => b.id === selectedBlogId);
      if (!blog) {
        onNotifyError('Please select a published blog post.');
        return;
      }
      sourceTitle = blog.title;
      sourceContent = `${blog.title}\nCategory: ${blog.category}\n\n${blog.excerpt || ''}`;
      sourceUrl = `https://www.nilathra.com/blog/${blog.slug}`;
      sourceImageUrl = blog.image || '';
    } else if (sourceType === 'facebook') {
      const fb = fbPosts.find((p) => p.id === selectedFbPostId);
      if (!fb) {
        onNotifyError('Please load and select a Facebook Page post first.');
        return;
      }
      sourceTitle = (fb.message || 'Nilathra Facebook Highlight').slice(0, 90);
      sourceContent = fb.message || '';
      sourceUrl = fb.permalink_url || 'https://www.nilathra.com';
      sourceImageUrl = fb.full_picture || '';
    } else {
      if (!customTitle.trim() || !customContent.trim()) {
        onNotifyError('Enter a campaign title and key talking points.');
        return;
      }
      sourceTitle = customTitle.trim();
      sourceContent = customContent.trim();
      sourceUrl = customUrl.trim();
    }

    setGeneratingPack(true);
    try {
      const res = await generateCommunitySharePackAction({
        sourceType,
        sourceTitle,
        sourceContent,
        sourceUrl,
        sourceImageUrl,
        targetIds: selectedTargetIds,
        extraAngle: extraAngle.trim() || undefined,
      });
      if (!res.success) {
        onNotifyError(res.error || 'Failed to generate Share Pack.');
        return;
      }
      setPosts((prev) => [...res.posts, ...prev]);
      setPostFilter('draft');
      onNotifySuccess(`Maya generated ${res.posts.length} unique, persona-tailored community post(s)!`);
    } finally {
      setGeneratingPack(false);
    }
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTarget(true);
    try {
      const res = await saveCommunityTargetAction(targetForm);
      if (!res.success || !res.target) {
        onNotifyError(res.error || 'Failed to save community.');
        return;
      }
      setTargets((prev) =>
        prev.some((t) => t.id === res.target!.id)
          ? prev.map((t) => (t.id === res.target!.id ? res.target! : t))
          : [res.target!, ...prev]
      );
      setShowTargetForm(false);
      setTargetForm({
        name: '',
        url: '',
        platform_type: 'fb_group',
        market_region: 'international',
        country_or_hub: '',
        audience_persona: 'Luxury Travel Enthusiasts',
        link_rule: 'links_in_comments',
        join_status: 'joined',
        member_count_est: '',
        notes: '',
      });
      onNotifySuccess(`Saved "${res.target.name}" to your Community Directory.`);
    } finally {
      setSavingTarget(false);
    }
  };

  const handleScout = async () => {
    setScouting(true);
    try {
      const res = await scoutNewCommunitiesAction({
        marketFocus: scoutFocus,
        region: scoutRegion,
        platformType: scoutPlatform,
      });
      if (!res.success) {
        onNotifyError(res.error || 'Scouting failed.');
        return;
      }
      setScoutResults(res.suggestions);
      setRequestedScoutIdxs({});
      setScoutCustomUrls({});
      onNotifySuccess(`Maya scouted ${res.suggestions.length} high-potential communities!`);
    } finally {
      setScouting(false);
    }
  };

  const handleSaveScouted = async (
    s: ScoutedCommunitySuggestionDTO,
    idx: number,
    joinStatus: CommunityJoinStatus = 'discovered'
  ) => {
    setSavingScoutIdx(idx);
    try {
      const resolvedUrl = (scoutCustomUrls[idx] || '').trim() || s.facebook_search_url;
      const res = await saveCommunityTargetAction({
        name: s.name,
        url: resolvedUrl,
        platform_type: s.platform_type,
        market_region: s.market_region,
        country_or_hub: s.country_or_hub,
        audience_persona: s.audience_persona,
        link_rule: s.recommended_link_rule,
        join_status: joinStatus,
        discovery_reason: s.why_it_fits_nilathra,
        join_answer_suggestion: s.join_answer_suggestion,
        notes: s.content_angle_tip,
      });
      if (!res.success || !res.target) {
        onNotifyError(res.error || 'Could not save to directory.');
        return;
      }
      setTargets((prev) => [res.target!, ...prev]);
      if (joinStatus === 'dismissed') {
        setScoutResults((prev) => prev.filter((_, i) => i !== idx));
        onNotifySuccess(`Dismissed "${s.name}" — Maya won't suggest it again.`);
      } else if (joinStatus === 'requested') {
        setRequestedScoutIdxs((prev) => ({ ...prev, [idx]: true }));
        onNotifySuccess(
          `Opened Facebook, copied join answer, and saved "${s.name}" as Join Requested!`
        );
      } else {
        onNotifySuccess(`Saved "${s.name}" to Directory as Discovered.`);
      }
    } finally {
      setSavingScoutIdx(null);
    }
  };

  const handleOpenAndRequestJoin = async (s: ScoutedCommunitySuggestionDTO, idx: number) => {
    // Open Facebook immediately on the user click gesture so popups aren't blocked
    window.open(s.facebook_search_url, '_blank', 'noopener,noreferrer');
    if (s.join_answer_suggestion) {
      navigator.clipboard.writeText(s.join_answer_suggestion).catch(() => {});
      setCopiedKey(`join_${idx}`);
      setTimeout(() => setCopiedKey(null), 2500);
    }
    await handleSaveScouted(s, idx, 'requested');
  };

  const handleMarkShared = async (postId: string) => {
    const nowIso = new Date().toISOString();
    // Immediately move card out of Ready to Share / Pending Admin into Shared
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, status: 'shared', shared_at: nowIso } : p))
    );
    const res = await markCommunityPostSharedAction(postId);
    if (!res.success) {
      onNotifyError(res.error || 'Failed to mark shared.');
      await loadWorkspace(true);
      return;
    }
    onNotifySuccess('Moved to Shared! Group 7-day cooldown updated.');
    await loadWorkspace(true);
  };

  const handleSetPostStatus = async (postId: string, status: CommunityPostStatus) => {
    // Immediately move card to its new status bucket
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, status } : p))
    );
    const res = await updateCommunityPostStatusAction(postId, status);
    if (!res.success) {
      onNotifyError(res.error || 'Failed to update status.');
      await loadWorkspace(true);
      return;
    }
    if (status === 'pending_admin') {
      onNotifySuccess('Moved to Pending Admin — drop your First Comment once Facebook notifies you it is approved.');
    } else if (status === 'declined') {
      onNotifySuccess('Moved to Declined. Consider switching this group to No Links or Paused if it repeats.');
    } else {
      onNotifySuccess('Post status updated.');
    }
    await loadWorkspace(true);
  };

  const handleRecordLead = async (postId: string) => {
    const res = await recordCommunityPostLeadAction(postId);
    if (!res.success) {
      onNotifyError(res.error || 'Failed to record lead.');
      return;
    }
    onNotifySuccess('+1 Lead recorded for this community!');
    await loadWorkspace(true);
  };

  const handleDeletePost = async (postId: string) => {
    const res = await deleteCommunityPostAction(postId);
    if (!res.success) {
      onNotifyError(res.error || 'Failed to delete post.');
      return;
    }
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  };

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center text-neutral-500 gap-2">
        <Loader2 size={24} className="animate-spin text-emerald-800" />
        <span className="text-xs font-semibold">Loading {agent.name}&apos;s Community Growth Studio...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-neutral-200 bg-white p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Joined Communities</div>
          <div className="text-2xl font-bold text-[#0F2421] mt-1">{joinedTargets.length}</div>
          <div className="text-[11px] text-neutral-500">{activeTargetsCount} active tracked</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Ready Today (7d+ Cool)</div>
          <div className="text-2xl font-bold text-emerald-900 mt-1">{readyTodayTargets.length}</div>
          <div className="text-[11px] text-emerald-700">Safe anti-spam cadence</div>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Total Posts Shared</div>
          <div className="text-2xl font-bold text-[#0F2421] mt-1">{totalShared}</div>
          <div className="text-[11px] text-neutral-500">Tracked across groups</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Leads Generated</div>
          <div className="text-2xl font-bold text-amber-950 mt-1">{totalLeads}</div>
          <div className="text-[11px] text-amber-800">DM / WhatsApp inquiries</div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 pb-3">
        {([
          { id: 'pack', label: 'Share Pack & Daily Queue', icon: Sparkles },
          { id: 'directory', label: `Groups & Pages CRM (${activeTargetsCount})`, icon: Users },
          { id: 'scout', label: 'Scout New Groups & Pages', icon: Compass },
          { id: 'youtube', label: 'YouTube Scout & Comments', icon: Youtube },
        ] as const).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                subTab === tab.id
                  ? 'bg-[#0F2421] text-white shadow-sm'
                  : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50'
              }`}
            >
              <Icon size={14} className={subTab === tab.id ? 'text-[#E8C868]' : ''} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SHARE PACK GENERATOR & DAILY QUEUE */}
      {subTab === 'pack' && (
        <div className="space-y-6">
          {/* Generator Box */}
          <div className="rounded-2xl border border-[#E5E0D8] bg-[#FAF8F4] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0F2421]">Generate Persona-Tailored Group Share Pack</h3>
                <p className="text-xs text-neutral-600">
                  Maya writes a completely unique, zero-link Main Post + tailored First Comment (obeying each group&apos;s link rules) so you maximize reach without spam flags.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutoPickTop3}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
              >
                <Sparkles size={13} /> Auto-Pick Top 3 Ready Today
              </button>
            </div>

            {/* Step 1: Source Selector */}
            <div className="space-y-3 bg-white p-4 rounded-xl border border-neutral-200">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mr-2">1. Content Source:</span>
                {([
                  { id: 'blog', label: 'Published Blog Post', icon: BookOpen },
                  { id: 'facebook', label: 'Nilathra FB Page Post', icon: Facebook },
                  { id: 'custom', label: 'Custom Campaign / Tip', icon: PenLine },
                ] as const).map((src) => {
                  const Icon = src.icon;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => {
                        setSourceType(src.id);
                        if (src.id === 'facebook' && fbPosts.length === 0) {
                          loadFacebookPosts();
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                        sourceType === src.id
                          ? 'bg-[#0F2421] text-white border-[#0F2421]'
                          : 'bg-neutral-50 text-neutral-600 border-neutral-200 hover:bg-neutral-100'
                      }`}
                    >
                      <Icon size={13} /> {src.label}
                    </button>
                  );
                })}
              </div>

              {sourceType === 'blog' && (
                <select
                  value={selectedBlogId}
                  onChange={(e) => setSelectedBlogId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
                >
                  {blogs.length === 0 && <option value="">No published DB blogs found</option>}
                  {blogs.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} ({b.category})
                    </option>
                  ))}
                </select>
              )}

              {sourceType === 'facebook' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-neutral-500">Pick a recent post from the Nilathra Collection Facebook Page:</span>
                    <button
                      type="button"
                      onClick={loadFacebookPosts}
                      disabled={loadingFb}
                      className="text-xs font-bold text-emerald-800 hover:underline inline-flex items-center gap-1"
                    >
                      {loadingFb && <Loader2 size={12} className="animate-spin" />} Refresh FB Posts
                    </button>
                  </div>
                  <select
                    value={selectedFbPostId}
                    onChange={(e) => setSelectedFbPostId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
                  >
                    {fbPosts.length === 0 && <option value="">Click Refresh FB Posts to load...</option>}
                    {fbPosts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {(p.message || 'Photo Post').slice(0, 100)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {sourceType === 'custom' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Campaign / Topic Title (e.g. January Whale Watching & Tea Estates)"
                    className="px-3 py-2 rounded-xl border border-neutral-200 text-xs"
                  />
                  <input
                    type="text"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="Optional landing URL (for UTM comment link)"
                    className="px-3 py-2 rounded-xl border border-neutral-200 text-xs"
                  />
                  <textarea
                    rows={3}
                    value={customContent}
                    onChange={(e) => setCustomContent(e.target.value)}
                    placeholder="Key insider facts, destinations, seasonal highlights, or offer details..."
                    className="md:col-span-2 px-3 py-2 rounded-xl border border-neutral-200 text-xs"
                  />
                </div>
              )}

              <input
                type="text"
                value={extraAngle}
                onChange={(e) => setExtraAngle(e.target.value)}
                placeholder="Optional angle note for Maya (e.g. 'Emphasize December school holiday availability & private villas')"
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-neutral-50/70"
              />
            </div>

            {/* Step 2: Select Target Groups */}
            <div className="space-y-2.5 bg-white p-4 rounded-xl border border-neutral-200">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  2. Select Joined Groups / Pages ({selectedTargetIds.length} selected — recommend 2–3/day):
                </span>
                {joinedTargets.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setSubTab('scout')}
                    className="text-xs font-bold text-emerald-800 hover:underline"
                  >
                    + Scout or Add Groups First →
                  </button>
                )}
              </div>

              {joinedTargets.length === 0 ? (
                <p className="text-xs text-neutral-500 py-3">
                  No joined Facebook Groups or Pages in your directory yet. Go to <strong>Scout New Groups &amp; Pages</strong> or <strong>Groups &amp; Pages CRM</strong> to add them.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                  {joinedTargets.map((t) => {
                    const selected = selectedTargetIds.includes(t.id);
                    const d = daysSince(t.last_posted_at);
                    const isCool = d === null || d >= 7;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTargetSelection(t.id)}
                        className={`text-left p-2.5 rounded-xl border transition-all space-y-1 ${
                          selected
                            ? 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-600/30'
                            : 'bg-neutral-50/50 border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-neutral-900 truncate">{t.name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                              isCool ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {d === null ? 'Fresh' : isCool ? `${d}d ago` : `Cool (${d}d)`}
                          </span>
                        </div>
                        <div className="text-[10px] text-neutral-500 truncate">
                          {t.country_or_hub || t.market_region} · {t.audience_persona}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={generatingPack || selectedTargetIds.length === 0}
                onClick={handleGeneratePack}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-white text-xs font-bold shadow-sm disabled:opacity-50"
              >
                {generatingPack ? <Loader2 size={14} className="animate-spin text-[#E8C868]" /> : <Sparkles size={14} className="text-[#E8C868]" />}
                {generatingPack ? 'Maya is Writing Tailored Posts...' : `Generate Share Pack (${selectedTargetIds.length})`}
              </button>
            </div>
          </div>

          {/* Generated Share Pack Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-bold text-[#2B2B2B]">Share Pack Queue</h3>
              <div className="flex items-center gap-1.5 flex-wrap">
                {([
                  { key: 'draft', label: `Ready to Share (${postStatusCounts.draft})` },
                  { key: 'pending_admin', label: `Pending Admin (${postStatusCounts.pending_admin})` },
                  { key: 'shared', label: `Shared (${postStatusCounts.shared})` },
                  { key: 'declined', label: `Declined (${postStatusCounts.declined})` },
                  { key: 'all', label: `All (${postStatusCounts.all})` },
                ] as const).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setPostFilter(f.key)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                      postFilter === f.key
                        ? f.key === 'pending_admin'
                          ? 'bg-amber-600 text-white'
                          : f.key === 'declined'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#0F2421] text-white'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredPosts.length === 0 ? (
              <div className="p-8 rounded-2xl border border-dashed border-neutral-300 text-center text-xs text-neutral-500">
                No posts in this view. Generate a Share Pack above to get started!
              </div>
            ) : (
              <div className="space-y-4">
                {filteredPosts.map((p) => {
                  const ruleBadge = LINK_RULE_LABELS[p.target_link_rule || 'links_in_comments'];
                  return (
                    <div key={p.id} className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2.5">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-[#0F2421]">{p.target_name}</span>
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${ruleBadge.cls}`}>
                              {ruleBadge.label}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 text-[10px] font-bold uppercase">
                              {p.target_market_region}
                            </span>
                            {p.status === 'shared' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                <CheckCircle2 size={11} /> Shared
                              </span>
                            )}
                            {p.status === 'pending_admin' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                <Clock size={11} /> Pending Admin Approval
                              </span>
                            )}
                            {p.status === 'declined' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                                <XCircle size={11} /> Declined by Admin
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            Source: <strong>{p.source_title}</strong> · Leads: <strong>{p.leads_count}</strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {p.target_url && (
                            <a
                              href={p.target_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-bold hover:bg-blue-100"
                            >
                              <ExternalLink size={12} /> Open Group
                            </a>
                          )}
                          {p.status !== 'shared' && (
                            <button
                              type="button"
                              onClick={() => handleMarkShared(p.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                            >
                              <CheckCircle2 size={12} /> {p.status === 'pending_admin' ? 'Approved & Shared' : 'Mark Shared'}
                            </button>
                          )}
                          {p.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => handleSetPostStatus(p.id, 'pending_admin')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100"
                            >
                              <Clock size={12} /> Pending Admin
                            </button>
                          )}
                          {(p.status === 'draft' || p.status === 'pending_admin') && (
                            <button
                              type="button"
                              onClick={() => handleSetPostStatus(p.id, 'declined')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100"
                            >
                              <XCircle size={12} /> Declined
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRecordLead(p.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100"
                          >
                            <TrendingUp size={12} /> +1 Lead
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePost(p.id)}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50"
                            title="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                        {/* Main Post */}
                        <div className="lg:col-span-7 bg-[#FAF8F4] border border-[#E5E0D8] rounded-xl p-3.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0F2421]">
                              1. Main Post (Zero Links — Paste + Attach Photo)
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(`main_${p.id}`, p.main_post_text)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F2421] text-white text-[10px] font-bold hover:bg-black"
                            >
                              {copiedKey === `main_${p.id}` ? <Check size={11} /> : <Copy size={11} />}
                              {copiedKey === `main_${p.id}` ? 'Copied!' : 'Copy Post'}
                            </button>
                          </div>
                          <p className="text-xs text-neutral-800 whitespace-pre-wrap leading-relaxed">{p.main_post_text}</p>
                        </div>

                        {/* First Comment + Photo */}
                        <div className="lg:col-span-5 space-y-2.5">
                          <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-xl p-3.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-900 inline-flex items-center gap-1">
                                <MessageSquare size={11} /> 2. First Comment (Post 2 Min Later)
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(`cmt_${p.id}`, p.first_comment_text)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[10px] font-bold hover:bg-emerald-800"
                              >
                                {copiedKey === `cmt_${p.id}` ? <Check size={11} /> : <Copy size={11} />}
                                {copiedKey === `cmt_${p.id}` ? 'Copied!' : 'Copy Comment'}
                              </button>
                            </div>
                            <p className="text-xs text-neutral-700 whitespace-pre-wrap leading-relaxed">
                              {p.first_comment_text || '(No first comment needed)'}
                            </p>
                          </div>

                          {p.source_image_url && (
                            <div className="flex items-center gap-3 p-2 rounded-xl border border-neutral-200 bg-neutral-50">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={p.source_image_url}
                                alt={p.source_title}
                                className="w-16 h-12 rounded-lg object-cover border border-neutral-200 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-[10px] font-bold text-neutral-700">Recommended Native Photo</div>
                                <a
                                  href={p.source_image_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[10px] text-emerald-800 font-bold hover:underline inline-flex items-center gap-1"
                                >
                                  Open / Save Image <ExternalLink size={10} />
                                </a>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GROUPS & PAGES CRM DIRECTORY */}
      {subTab === 'directory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value as any)}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 text-xs bg-white font-semibold"
              >
                <option value="all">All Markets (Local &amp; International)</option>
                <option value="international">International Markets</option>
                <option value="local">Local / Sri Lanka</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 text-xs bg-white font-semibold"
              >
                <option value="all">All Active Statuses</option>
                <option value="joined">Joined &amp; Active</option>
                <option value="requested">Join Requested</option>
                <option value="discovered">Discovered</option>
                <option value="paused">Paused</option>
                <option value="dismissed">Dismissed (Not Useful)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setTargetForm({
                  name: '',
                  url: '',
                  platform_type: 'fb_group',
                  market_region: 'international',
                  country_or_hub: '',
                  audience_persona: 'Luxury Travel Enthusiasts',
                  link_rule: 'links_in_comments',
                  join_status: 'joined',
                  member_count_est: '',
                  notes: '',
                });
                setShowTargetForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2421] text-white text-xs font-bold hover:bg-black"
            >
              <Plus size={14} /> Add Group or Page
            </button>
          </div>

          {showTargetForm && (
            <form onSubmit={handleSaveTarget} className="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                required
                type="text"
                value={targetForm.name}
                onChange={(e) => setTargetForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Group / Page Name *"
                className="px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              />
              <input
                required
                type="url"
                value={targetForm.url}
                onChange={(e) => setTargetForm((p) => ({ ...p, url: e.target.value }))}
                placeholder="Facebook Group or Page URL *"
                className="md:col-span-2 px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              />
              <select
                value={targetForm.platform_type}
                onChange={(e) => setTargetForm((p) => ({ ...p, platform_type: e.target.value as CommunityPlatformType }))}
                className="px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              >
                <option value="fb_group">Facebook Group</option>
                <option value="fb_page">Facebook Page</option>
              </select>
              <select
                value={targetForm.market_region}
                onChange={(e) => setTargetForm((p) => ({ ...p, market_region: e.target.value as CommunityMarketRegion }))}
                className="px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              >
                <option value="international">International Market</option>
                <option value="local">Local / Sri Lanka</option>
              </select>
              <input
                type="text"
                value={targetForm.country_or_hub || ''}
                onChange={(e) => setTargetForm((p) => ({ ...p, country_or_hub: e.target.value }))}
                placeholder="Hub / Country (e.g. Dubai, UK, Colombo)"
                className="px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              />
              <input
                type="text"
                value={targetForm.audience_persona}
                onChange={(e) => setTargetForm((p) => ({ ...p, audience_persona: e.target.value }))}
                placeholder="Audience Persona (e.g. Dubai Luxury Families)"
                className="px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              />
              <select
                value={targetForm.link_rule}
                onChange={(e) => setTargetForm((p) => ({ ...p, link_rule: e.target.value as CommunityLinkRule }))}
                className="px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              >
                <option value="no_links">Strict: No Links (DM/Comment only)</option>
                <option value="links_in_comments">Links Allowed in First Comment</option>
                <option value="promo_allowed">Promo / Links Allowed</option>
              </select>
              <select
                value={targetForm.join_status}
                onChange={(e) => setTargetForm((p) => ({ ...p, join_status: e.target.value as CommunityJoinStatus }))}
                className="px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              >
                <option value="joined">Joined &amp; Active</option>
                <option value="requested">Join Requested</option>
                <option value="discovered">Discovered (Not Joined Yet)</option>
                <option value="paused">Paused</option>
              </select>
              <input
                type="text"
                value={targetForm.notes || ''}
                onChange={(e) => setTargetForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Admin rules or content angle notes..."
                className="md:col-span-2 px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              />
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setShowTargetForm(false)} className="px-3 py-2 rounded-xl text-xs font-bold text-neutral-600">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTarget}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-50"
                >
                  {savingTarget && <Loader2 size={12} className="animate-spin" />}
                  {targetForm.id ? 'Update' : 'Save Community'}
                </button>
              </div>
            </form>
          )}

          {filteredDirectory.length === 0 ? (
            <div className="p-10 rounded-2xl border border-dashed border-neutral-300 text-center text-xs text-neutral-500">
              No communities match this filter yet. Click <strong>Add Group or Page</strong> or use <strong>Scout New Groups &amp; Pages</strong>!
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredDirectory.map((t) => {
                const d = daysSince(t.last_posted_at);
                const rule = LINK_RULE_LABELS[t.link_rule];
                return (
                  <div key={t.id} className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[#0F2421]">{t.name}</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[10px] font-bold">
                          {t.market_region === 'international' ? <Globe size={10} /> : <MapPin size={10} />}
                          {t.country_or_hub || t.market_region}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${rule.cls}`}>{rule.label}</span>
                      </div>
                      <div className="text-xs text-neutral-600">
                        Persona: <strong>{t.audience_persona}</strong> · Posts: <strong>{t.posts_count}</strong> · Leads: <strong className="text-emerald-700">{t.leads_generated}</strong>
                        <span className="ml-2 inline-flex items-center gap-1 text-neutral-500">
                          <Clock size={11} /> {d === null ? 'Never posted' : `Last posted ${d}d ago`}
                        </span>
                      </div>
                      {t.notes && <p className="text-[11px] text-neutral-500">{t.notes}</p>}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <select
                        value={t.join_status}
                        onChange={async (e) => {
                          const next = e.target.value as CommunityJoinStatus;
                          const res = await updateCommunityJoinStatusAction(t.id, next);
                          if (res.success && res.target) {
                            setTargets((prev) => prev.map((x) => (x.id === t.id ? res.target! : x)));
                            onNotifySuccess(`Updated "${t.name}" to ${JOIN_STATUS_LABELS[next]}.`);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-xs font-semibold bg-neutral-50"
                      >
                        <option value="discovered">Discovered</option>
                        <option value="requested">Join Requested</option>
                        <option value="joined">Joined &amp; Active</option>
                        <option value="paused">Paused</option>
                        <option value="dismissed">Dismissed</option>
                      </select>

                      <a
                        href={t.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-bold hover:bg-blue-100"
                      >
                        <ExternalLink size={12} /> Open
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetForm({
                            id: t.id,
                            name: t.name,
                            url: t.url,
                            platform_type: t.platform_type,
                            market_region: t.market_region,
                            country_or_hub: t.country_or_hub,
                            audience_persona: t.audience_persona,
                            link_rule: t.link_rule,
                            join_status: t.join_status,
                            member_count_est: t.member_count_est,
                            notes: t.notes,
                          });
                          setShowTargetForm(true);
                        }}
                        className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-100"
                        title="Edit"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await deleteCommunityTargetAction(t.id);
                          if (res.success) {
                            setTargets((prev) => prev.filter((x) => x.id !== t.id));
                            onNotifySuccess(`Removed "${t.name}".`);
                          }
                        }}
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                        title="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AI SCOUT NEW GROUPS & PAGES */}
      {subTab === 'scout' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E5E0D8] bg-[#FAF8F4] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F2421]">Scout High-Value Local &amp; International Communities</h3>
              <p className="text-xs text-neutral-600">
                Maya researches target luxury travel markets, gives you direct Facebook search links + non-spammy join-question answers, and saves them into your CRM so you can join in 1 click.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SCOUT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setScoutFocus(preset)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all ${
                    scoutFocus === preset
                      ? 'bg-[#0F2421] text-white border-[#0F2421]'
                      : 'bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={scoutFocus}
                onChange={(e) => setScoutFocus(e.target.value)}
                placeholder="Target market or niche..."
                className="md:col-span-6 px-3.5 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              />
              <select
                value={scoutRegion}
                onChange={(e) => setScoutRegion(e.target.value as any)}
                className="md:col-span-2 px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              >
                <option value="both">Local + Intl</option>
                <option value="international">International</option>
                <option value="local">Local / SL</option>
              </select>
              <select
                value={scoutPlatform}
                onChange={(e) => setScoutPlatform(e.target.value as any)}
                className="md:col-span-2 px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
              >
                <option value="both">Groups &amp; Pages</option>
                <option value="fb_group">FB Groups Only</option>
                <option value="fb_page">FB Pages Only</option>
              </select>
              <button
                type="button"
                disabled={scouting}
                onClick={handleScout}
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2421] hover:bg-black text-white text-xs font-bold disabled:opacity-50"
              >
                {scouting ? <Loader2 size={14} className="animate-spin text-[#E8C868]" /> : <Compass size={14} className="text-[#E8C868]" />}
                {scouting ? 'Scouting...' : 'Scout'}
              </button>
            </div>
          </div>

          {scoutResults.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {scoutResults.map((s, idx) => {
                const rule = LINK_RULE_LABELS[s.recommended_link_rule];
                return (
                  <div key={idx} className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-[#0F2421]">{s.name}</h4>
                          <div className="flex items-center gap-1.5 flex-wrap mt-1">
                            <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[10px] font-bold">
                              {s.country_or_hub || s.market_region}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 text-[10px] font-bold">
                              {s.audience_persona}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${rule.cls}`}>
                              {rule.label}
                            </span>
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-neutral-700">{s.why_it_fits_nilathra}</p>
                      <p className="text-[11px] text-emerald-800 bg-emerald-50/70 rounded-lg px-2.5 py-1.5">
                        <strong>Winning Angle:</strong> {s.content_angle_tip}
                      </p>

                      {s.join_answer_suggestion && (
                        <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-2.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase text-neutral-500">Suggested Join Answer</span>
                            <button
                              type="button"
                              onClick={() => copyText(`join_${idx}`, s.join_answer_suggestion)}
                              className="text-[10px] font-bold text-emerald-800 hover:underline inline-flex items-center gap-1"
                            >
                              {copiedKey === `join_${idx}` ? <Check size={10} /> : <Copy size={10} />}
                              {copiedKey === `join_${idx}` ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <p className="text-[11px] text-neutral-600 italic">&ldquo;{s.join_answer_suggestion}&rdquo;</p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-neutral-100">
                      <input
                        type="url"
                        value={scoutCustomUrls[idx] || ''}
                        onChange={(e) =>
                          setScoutCustomUrls((prev) => ({ ...prev, [idx]: e.target.value }))
                        }
                        placeholder="Optional: paste exact facebook.com/groups/... URL once found"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 text-[11px] bg-neutral-50 focus:bg-white"
                      />
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          disabled={savingScoutIdx === idx}
                          onClick={() => handleOpenAndRequestJoin(s, idx)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${
                            requestedScoutIdxs[idx]
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-[#0F2421] hover:bg-black text-white'
                          }`}
                        >
                          {savingScoutIdx === idx ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : requestedScoutIdxs[idx] ? (
                            <CheckCircle2 size={12} />
                          ) : (
                            <ExternalLink size={12} className="text-[#E8C868]" />
                          )}
                          {requestedScoutIdxs[idx]
                            ? 'Requested & Copied ✓'
                            : 'Open FB, Copy Answer & Mark Requested'}
                        </button>
                        {!requestedScoutIdxs[idx] && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingScoutIdx === idx}
                              onClick={() => handleSaveScouted(s, idx, 'discovered')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold disabled:opacity-50"
                            >
                              <Plus size={12} /> Save
                            </button>
                            <button
                              type="button"
                              disabled={savingScoutIdx === idx}
                              onClick={() => handleSaveScouted(s, idx, 'dismissed')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold disabled:opacity-50"
                              title="Hide forever — Maya will not suggest this group again"
                            >
                              <XCircle size={12} /> Not Useful
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: YOUTUBE SCOUT & AUTO-COMMENT */}
      {subTab === 'youtube' && (
        <YouTubeOutreachTab
          onNotifySuccess={onNotifySuccess}
          onNotifyError={onNotifyError}
        />
      )}
    </div>
  );
}
