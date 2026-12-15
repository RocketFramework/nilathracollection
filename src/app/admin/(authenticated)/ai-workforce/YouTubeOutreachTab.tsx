'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Youtube,
  Search,
  Sparkles,
  Send,
  ExternalLink,
  XCircle,
  Loader2,
  CheckCircle2,
  Eye,
  Calendar,
  AlertCircle,
  Save,
  Clock,
} from 'lucide-react';
import {
  YouTubeOutreachCommentDTO,
  YouTubeSearchVideoDTO,
} from '@/dtos/community-growth.dto';
import {
  getYouTubeOutreachWorkspaceAction,
  searchYouTubeVideosAction,
  draftYouTubeCommentAction,
  dismissYouTubeVideoAction,
  saveYouTubeDraftCommentAction,
  dismissYouTubeCommentAction,
  approveAndPostYouTubeCommentAction,
  toggleYouTubeAutoPilotAction,
  runYouTubeAutoPilotNowAction,
} from '@/actions/community-growth.actions';

interface Props {
  onNotifySuccess: (msg: string) => void;
  onNotifyError: (msg: string) => void;
}

const YOUTUBE_PRESETS = [
  'Sri Lanka luxury travel 2026',
  'Sri Lanka family itinerary',
  'Ceylon Tea Trails Hatton Sri Lanka',
  'Yala National Park leopard safari Sri Lanka',
  'Ella train Sri Lanka travel guide',
  'Galle luxury villas southern coast Sri Lanka',
];

export default function YouTubeOutreachTab({ onNotifySuccess, onNotifyError }: Props) {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<{ canSearch: boolean; canPost: boolean }>({
    canSearch: false,
    canPost: false,
  });
  const [quota, setQuota] = useState<{
    postedLast24h: number;
    dailyLimit: number;
    remainingToday: number;
    cooldownMinutesLeft: number;
    intervalHours?: number;
  }>({ postedLast24h: 0, dailyLimit: 8, remainingToday: 8, cooldownMinutesLeft: 0, intervalHours: 3 });
  const [autoPilot, setAutoPilot] = useState<{ enabled: boolean; lastRunAt: string | null }>({
    enabled: false,
    lastRunAt: null,
  });
  const [togglingAutoPilot, setTogglingAutoPilot] = useState(false);
  const [runningAutoPilot, setRunningAutoPilot] = useState(false);

  const formatCooldown = (mins: number) => {
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  };
  const [comments, setComments] = useState<YouTubeOutreachCommentDTO[]>([]);
  const [commentEdits, setCommentEdits] = useState<Record<string, string>>({});
  const [queueFilter, setQueueFilter] = useState<'draft' | 'queued' | 'posted' | 'dismissed' | 'all'>('draft');

  // Search state
  const [query, setQuery] = useState(YOUTUBE_PRESETS[0]);
  const [publishedWithinDays, setPublishedWithinDays] = useState<number>(60);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<YouTubeSearchVideoDTO[]>([]);
  const [draftingVideoId, setDraftingVideoId] = useState<string | null>(null);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const onNotifyErrorRef = useRef(onNotifyError);
  onNotifyErrorRef.current = onNotifyError;

  const loadQueue = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await getYouTubeOutreachWorkspaceAction();
      if (!res.success) {
        onNotifyErrorRef.current(res.error || 'Failed to load YouTube outreach queue.');
      } else {
        setComments(res.comments);
        setConfig(res.config);
        if (res.quota) setQuota(res.quota);
        if (res.autoPilot) setAutoPilot(res.autoPilot);
        setCommentEdits((prev) => {
          const next = { ...prev };
          for (const c of res.comments) {
            if (next[c.id] === undefined) next[c.id] = c.draft_comment;
          }
          return next;
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueue(false);
  }, [loadQueue]);

  const counts = useMemo(() => {
    const c = { draft: 0, queued: 0, posted: 0, dismissed: 0, all: comments.length };
    for (const item of comments) {
      if (item.status === 'draft' || item.status === 'failed') c.draft++;
      else if (item.status === 'queued') c.queued++;
      else if (item.status === 'posted') c.posted++;
      else if (item.status === 'dismissed') c.dismissed++;
    }
    return c;
  }, [comments]);

  const visibleComments = useMemo(
    () =>
      comments.filter((c) => {
        if (queueFilter === 'all') return true;
        if (queueFilter === 'draft') return c.status === 'draft' || c.status === 'failed';
        return c.status === queueFilter;
      }),
    [comments, queueFilter]
  );

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await searchYouTubeVideosAction({
        query: query.trim(),
        publishedWithinDays,
        maxResults: 10,
      });
      if (!res.success) {
        onNotifyError(res.error || 'YouTube search failed.');
        return;
      }
      setSearchResults(res.videos);
      if (res.videos.length === 0) {
        onNotifySuccess('No new unreviewed videos found for that query (existing/dismissed videos are hidden).');
      } else {
        onNotifySuccess(`Found ${res.videos.length} fresh YouTube video(s) ready for review.`);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleDraftComment = async (video: YouTubeSearchVideoDTO) => {
    setDraftingVideoId(video.video_id);
    try {
      const res = await draftYouTubeCommentAction(video);
      if (!res.success || !res.comment) {
        onNotifyError(res.error || 'Failed to draft comment.');
        return;
      }
      setSearchResults((prev) => prev.filter((v) => v.video_id !== video.video_id));
      setComments((prev) => [res.comment!, ...prev.filter((c) => c.id !== res.comment!.id)]);
      setCommentEdits((prev) => ({ ...prev, [res.comment!.id]: res.comment!.draft_comment }));
      setQueueFilter('draft');
      onNotifySuccess('Maya drafted a zero-link insider comment! Review & approve below to post live.');
    } finally {
      setDraftingVideoId(null);
    }
  };

  const handleDismissVideo = async (video: YouTubeSearchVideoDTO) => {
    setSearchResults((prev) => prev.filter((v) => v.video_id !== video.video_id));
    const res = await dismissYouTubeVideoAction(video);
    if (!res.success) {
      onNotifyError(res.error || 'Failed to dismiss video.');
      return;
    }
    onNotifySuccess('Dismissed — this video will not appear in future searches.');
    await loadQueue(true);
  };

  const handleSaveEdit = async (id: string) => {
    setSavingId(id);
    try {
      const text = commentEdits[id] ?? '';
      const res = await saveYouTubeDraftCommentAction(id, text);
      if (!res.success || !res.comment) {
        onNotifyError(res.error || 'Failed to save edit.');
        return;
      }
      setComments((prev) => prev.map((c) => (c.id === id ? res.comment! : c)));
      onNotifySuccess('Comment edit saved.');
    } finally {
      setSavingId(null);
    }
  };

  const handleApproveAndPost = async (id: string) => {
    setPostingId(id);
    try {
      const text = commentEdits[id];
      const res = await approveAndPostYouTubeCommentAction(id, text);
      if (!res.success || !res.comment) {
        onNotifyError(res.error || 'Failed to post YouTube comment.');
        await loadQueue(true);
        return;
      }
      setComments((prev) => prev.map((c) => (c.id === id ? res.comment! : c)));
      if (res.outcome === 'queued') {
        onNotifySuccess(`Approved & queued! The drip schedule posts 1 comment every ${quota.intervalHours ?? 3} hours (max ${quota.dailyLimit}/24h).`);
      } else {
        onNotifySuccess('Comment posted live to YouTube as Nilathra Collection!');
      }
      await loadQueue(true);
    } finally {
      setPostingId(null);
    }
  };

  const handleDismissComment = async (id: string) => {
    setComments((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'dismissed' } : c)));
    const res = await dismissYouTubeCommentAction(id);
    if (!res.success) {
      onNotifyError(res.error || 'Failed to dismiss.');
      await loadQueue(true);
      return;
    }
    onNotifySuccess('Moved to Dismissed.');
  };

  const handleToggleAutoPilot = async () => {
    setTogglingAutoPilot(true);
    try {
      const next = !autoPilot.enabled;
      const res = await toggleYouTubeAutoPilotAction(next);
      if (!res.success) {
        onNotifyError(res.error || 'Failed to update YouTube Auto-Pilot.');
        return;
      }
      setAutoPilot((prev) => ({ ...prev, enabled: next }));
      onNotifySuccess(
        next
          ? 'YouTube Auto-Pilot turned ON! Maya will automatically scout high-view Sri Lanka videos and post 1 comment every 3 hours (max 8/day, never repeating a video).'
          : 'YouTube Auto-Pilot turned OFF. Only manually approved comments will post.'
      );
    } finally {
      setTogglingAutoPilot(false);
    }
  };

  const handleRunAutoPilotNow = async () => {
    setRunningAutoPilot(true);
    try {
      const res = await runYouTubeAutoPilotNowAction();
      if (!res.success) {
        onNotifyError(res.error || 'Auto-Pilot run failed.');
        return;
      }
      if ((res as any).posted) {
        onNotifySuccess(
          `Maya posted a comment on "${(res as any).videoTitle}" (${Number((res as any).viewCount || 0).toLocaleString()} views)!`
        );
      } else {
        onNotifySuccess((res as any).reason || 'Auto-Pilot skipped this slot (quota/cooldown).');
      }
      await loadQueue(true);
    } finally {
      setRunningAutoPilot(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-xs text-neutral-500">
        <Loader2 size={18} className="animate-spin text-rose-600" />
        Loading YouTube Outreach...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Configuration Banner */}
      {(!config.canSearch || !config.canPost) && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-900">
          <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-700" />
          <div className="space-y-1">
            <div className="font-bold">YouTube Data API v3 Setup Required</div>
            <p>
              {!config.canSearch
                ? 'Add YOUTUBE_REFRESH_TOKEN (with youtube.force-ssl scope) to .env.local and Vercel to enable free YouTube video search & 1-click comment posting.'
                : 'Search is ready via YOUTUBE_API_KEY, but posting comments requires YOUTUBE_REFRESH_TOKEN (OAuth with youtube.force-ssl scope) in .env.local and Vercel.'}
            </p>
          </div>
        </div>
      )}

      {/* YouTube Daily Auto-Pilot Control Bar */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
              Daily High-View YouTube Auto-Pilot
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                autoPilot.enabled
                  ? 'bg-emerald-700 text-white'
                  : 'bg-neutral-200 text-neutral-600'
              }`}
            >
              {autoPilot.enabled ? 'ON · Fully Autonomous' : 'OFF · Manual Queue Only'}
            </span>
          </div>
          <p className="text-xs text-emerald-900/80">
            Automatically finds the highest-viewed Sri Lanka travel videos not yet commented on (never posts twice on the same video), drafts a zero-link luxury insider comment, and posts <strong>1 every {quota.intervalHours ?? 3} hours</strong> (up to {quota.dailyLimit}/day).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={togglingAutoPilot || !config.canPost}
            onClick={handleToggleAutoPilot}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs transition-colors disabled:opacity-50 ${
              autoPilot.enabled
                ? 'bg-white border border-rose-300 text-rose-700 hover:bg-rose-50'
                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            {togglingAutoPilot && <Loader2 size={12} className="animate-spin" />}
            {autoPilot.enabled ? 'Turn Auto-Pilot OFF' : 'Turn Auto-Pilot ON'}
          </button>
          <button
            type="button"
            disabled={runningAutoPilot || !config.canPost || quota.remainingToday <= 0 || quota.cooldownMinutesLeft > 0}
            onClick={handleRunAutoPilotNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F2421] hover:bg-black text-[#E8C868] text-xs font-bold shadow-xs disabled:opacity-50"
            title="Scout the highest-view unvisited video, draft, and post 1 comment right now"
          >
            {runningAutoPilot ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            {runningAutoPilot ? 'Scouting & Posting...' : 'Run 1 Auto-Post Now'}
          </button>
        </div>
      </div>

      {/* Search Box */}
      <div className="rounded-2xl border border-[#E5E0D8] bg-[#FAF8F4] p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0F2421] flex items-center gap-2">
              <Youtube size={16} className="text-red-600" />
              Scout Real YouTube Videos &amp; Auto-Comment (Official YouTube Data API v3)
            </h3>
            <p className="text-xs text-neutral-600 mt-0.5">
              Searches live Sri Lanka travel videos (automatically hiding already-commented &amp; dismissed videos), drafts genuine zero-link insider comments, and posts directly as Nilathra Collection upon your approval.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${
                quota.remainingToday === 0
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              Posted (24h): {quota.postedLast24h} / {quota.dailyLimit}
            </div>
            <div className="px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5">
              <Clock size={12} />
              <span>
                Auto-Drip Queue: {counts.queued}
                {counts.queued > 0
                  ? quota.remainingToday <= 0
                    ? ' · Resumes when 24h window resets'
                    : quota.cooldownMinutesLeft > 0
                      ? ` · Next auto-post in ~${formatCooldown(quota.cooldownMinutesLeft)} (1 every ${quota.intervalHours ?? 3}h)`
                      : ` · Next auto-post on next cron (1 every ${quota.intervalHours ?? 3}h)`
                  : ` · 1 every ${quota.intervalHours ?? 3}h (approve anytime)`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {YOUTUBE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setQuery(preset)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all ${
                query === preset
                  ? 'bg-red-600 text-white border-red-600'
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
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Search real YouTube videos (e.g. Sri Lanka luxury travel 2026)..."
            className="md:col-span-7 px-3.5 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
          />
          <select
            value={publishedWithinDays}
            onChange={(e) => setPublishedWithinDays(Number(e.target.value))}
            className="md:col-span-3 px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
          >
            <option value={14}>Last 14 Days (Hottest)</option>
            <option value={30}>Last 30 Days</option>
            <option value={60}>Last 60 Days</option>
            <option value={180}>Last 6 Months</option>
            <option value={0}>Any Time</option>
          </select>
          <button
            type="button"
            disabled={searching || !config.canSearch}
            onClick={handleSearch}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
          >
            {searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            {searching ? 'Searching...' : 'Search'}
          </button>
        </div>
      </div>

      {/* Live YouTube Search Results */}
      {searchResults.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-neutral-600">
            Fresh YouTube Videos Found ({searchResults.length})
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {searchResults.map((v) => (
              <div
                key={v.video_id}
                className="rounded-2xl border border-neutral-200 bg-white p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="flex gap-3">
                  {v.thumbnail_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={v.thumbnail_url}
                      alt={v.video_title}
                      className="w-32 h-20 rounded-xl object-cover shrink-0 border border-neutral-100"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <a
                      href={v.video_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-[#0F2421] hover:text-red-600 line-clamp-2"
                    >
                      {v.video_title}
                    </a>
                    <div className="text-[11px] text-neutral-600 font-semibold truncate">
                      {v.channel_title}
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-neutral-500">
                      <span className="inline-flex items-center gap-1">
                        <Eye size={10} /> {v.view_count.toLocaleString()} views
                      </span>
                      {v.published_at && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={10} /> {new Date(v.published_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-100 flex-wrap">
                  <a
                    href={v.video_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 text-neutral-700 text-xs font-semibold hover:bg-neutral-50"
                  >
                    <ExternalLink size={12} /> Watch
                  </a>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={draftingVideoId === v.video_id}
                      onClick={() => handleDraftComment(v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2421] hover:bg-black text-white text-xs font-bold disabled:opacity-50"
                    >
                      {draftingVideoId === v.video_id ? (
                        <Loader2 size={12} className="animate-spin text-[#E8C868]" />
                      ) : (
                        <Sparkles size={12} className="text-[#E8C868]" />
                      )}
                      Draft Comment with Maya
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissVideo(v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold"
                    >
                      <XCircle size={12} /> Not Useful
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Comment Approval Queue */}
      <div className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-[#2B2B2B]">YouTube Comment Approval Queue</h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              { key: 'draft', label: `Pending Approval (${counts.draft})` },
              { key: 'queued', label: `Queued for Drip (${counts.queued})` },
              { key: 'posted', label: `Posted (${counts.posted})` },
              { key: 'dismissed', label: `Dismissed (${counts.dismissed})` },
              { key: 'all', label: `All (${counts.all})` },
            ] as const).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setQueueFilter(tab.key)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  queueFilter === tab.key
                    ? tab.key === 'queued'
                      ? 'bg-amber-600 text-white'
                      : 'bg-[#0F2421] text-white'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {visibleComments.length === 0 ? (
          <div className="p-8 rounded-2xl border border-dashed border-neutral-300 text-center text-xs text-neutral-500">
            No YouTube comments in this list yet. Search videos above and click <strong>Draft Comment with Maya</strong>.
          </div>
        ) : (
          <div className="space-y-3">
            {visibleComments.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {c.thumbnail_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={c.thumbnail_url}
                        alt={c.video_title}
                        className="w-20 h-12 rounded-lg object-cover shrink-0 border border-neutral-100"
                      />
                    )}
                    <div className="min-w-0">
                      <a
                        href={c.video_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-bold text-[#0F2421] hover:text-red-600 line-clamp-1"
                      >
                        {c.video_title}
                      </a>
                      <div className="text-[11px] text-neutral-500">
                        {c.channel_title} · {c.view_count.toLocaleString()} views
                        {c.posted_at && (
                          <span className="ml-2 text-emerald-700 font-semibold">
                            · Posted {new Date(c.posted_at).toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {c.status === 'posted' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      <CheckCircle2 size={12} /> Posted Live on YouTube
                    </span>
                  )}
                  {c.status === 'queued' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      <Clock size={12} /> Queued for Auto-Drip
                    </span>
                  )}
                  {c.status === 'failed' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                      <AlertCircle size={12} /> Failed
                    </span>
                  )}
                </div>

                {c.error_message && (
                  <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    Error: {c.error_message}
                  </div>
                )}

                <textarea
                  rows={3}
                  disabled={c.status === 'posted'}
                  value={commentEdits[c.id] ?? c.draft_comment}
                  onChange={(e) =>
                    setCommentEdits((prev) => ({ ...prev, [c.id]: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-xs text-neutral-800 bg-[#FAF8F4] focus:bg-white disabled:opacity-75"
                />

                {c.status !== 'posted' && (
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <a
                      href={c.video_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-neutral-600 hover:text-red-600"
                    >
                      <ExternalLink size={12} /> Open Video on YouTube
                    </a>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        disabled={savingId === c.id}
                        onClick={() => handleSaveEdit(c.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-bold disabled:opacity-50"
                      >
                        {savingId === c.id ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                        Save Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDismissComment(c.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
                      >
                        <XCircle size={12} /> Dismiss
                      </button>
                      {c.status !== 'queued' && (
                        <button
                          type="button"
                          disabled={postingId === c.id || !config.canPost}
                          onClick={() => handleApproveAndPost(c.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
                        >
                          {postingId === c.id ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                          {quota.remainingToday <= 0 || quota.cooldownMinutesLeft > 0
                            ? 'Approve & Queue for Drip'
                            : 'Approve & Post to YouTube'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
