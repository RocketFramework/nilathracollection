'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Shuffle,
  TrendingUp,
  MessageSquareText,
  Facebook,
  Globe,
  Clock,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  PenLine,
  ChevronDown,
  ChevronUp,
  Upload,
  Play,
  Pause,
  ExternalLink,
} from 'lucide-react';
import {
  AiAgentDTO,
  AriaMarketFocus,
  AriaSourceMode,
  BlogWriterBriefDTO,
} from '@/dtos/ai-workforce.dto';
import { BlogLibraryImageDTO } from '@/dtos/blog.dto';

interface AriaStudioPanelProps {
  agent: AiAgentDTO;
  runningAutopilot: boolean;
  generating: boolean;
  uploadingImg: boolean;
  brief: BlogWriterBriefDTO;
  setBrief: React.Dispatch<React.SetStateAction<BlogWriterBriefDTO>>;
  blogLibraryImages: BlogLibraryImageDTO[];
  siteHeroImages: Array<{ url: string; label: string }>;
  bloggerStatus: {
    connected: boolean;
    blogId: string | null;
    blogName: string | null;
    blogUrl: string | null;
    hasGoogleOAuthCreds?: boolean;
    source: 'oauth' | 'env' | null;
  } | null;
  disconnectingBlogger: boolean;
  onDisconnectBlogger: () => Promise<void>;
  wordpressStatus: {
    connected: boolean;
    blogId: string | null;
    blogUrl: string | null;
    blogName: string | null;
    hasAppCreds: boolean;
  } | null;
  disconnectingWordpress: boolean;
  onDisconnectWordpress: () => Promise<void>;
  tumblrStatus: {
    connected: boolean;
    blogName: string | null;
    blogUrl: string | null;
    blogTitle: string | null;
    hasAppCreds: boolean;
  } | null;
  disconnectingTumblr: boolean;
  onDisconnectTumblr: () => Promise<void>;
  pinterestStatus: {
    connected: boolean;
    username: string | null;
    boardId: string | null;
    boardName: string | null;
    hasAppCreds: boolean;
    useSandbox: boolean;
  } | null;
  pinterestBoards: Array<{ id: string; name: string; privacy?: string }>;
  savingPinterestBoard: boolean;
  disconnectingPinterest: boolean;
  onSelectPinterestBoard: (boardId: string, boardName: string) => Promise<void>;
  onDisconnectPinterest: () => Promise<void>;
  onTriggerRunNow: (options: {
    sourceMode: AriaSourceMode;
    targetMarket: AriaMarketFocus;
  }) => Promise<void>;
  onToggleAutopilot: () => Promise<void>;
  togglingAutopilot: boolean;
  onGenerateCustomBrief: (e: React.FormEvent) => Promise<void>;
  onUploadHeroImage: (file: File | null, target: 'brief' | 'draft') => Promise<void>;
  onOpenMediaLibrary: () => void;
  onOpenTrendsModal: () => void;
  onOpenTravellerPromptsModal: () => void;
  onOpenFbPicker: () => void;
}

function formatNextRunLabel(agent: AiAgentDTO): string {
  if (!agent.autopilot_enabled) return 'Paused';
  const freq = agent.autopilot_frequency || 'every_2_days';
  const intervalDays =
    freq === 'daily' ? 1 : freq === 'every_2_days' ? 2 : freq === 'biweekly' ? 14 : freq === 'monthly' ? 30 : 7;

  if (!agent.autopilot_last_run_at) return 'Next cron cycle (9:00 AM LKT)';
  const lastMs = new Date(agent.autopilot_last_run_at).getTime();
  if (Number.isNaN(lastMs)) return 'Next cron cycle (9:00 AM LKT)';
  const nextDate = new Date(lastMs + intervalDays * 24 * 60 * 60 * 1000);
  if (nextDate.getTime() <= Date.now()) return 'Due on next daily sweep (9:00 AM LKT)';
  return nextDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' · 9:00 AM LKT';
}

function formatFrequencyLabel(freq?: string): string {
  if (freq === 'every_2_days') return 'Every 2 Days';
  if (freq === 'daily') return 'Daily';
  if (freq === 'biweekly') return 'Every 2 Weeks';
  if (freq === 'monthly') return 'Monthly';
  return 'Weekly';
}

export default function AriaStudioPanel({
  agent,
  runningAutopilot,
  generating,
  uploadingImg,
  brief,
  setBrief,
  blogLibraryImages,
  siteHeroImages,
  bloggerStatus,
  disconnectingBlogger,
  onDisconnectBlogger,
  wordpressStatus,
  disconnectingWordpress,
  onDisconnectWordpress,
  tumblrStatus,
  disconnectingTumblr,
  onDisconnectTumblr,
  pinterestStatus,
  pinterestBoards,
  savingPinterestBoard,
  disconnectingPinterest,
  onSelectPinterestBoard,
  onDisconnectPinterest,
  onTriggerRunNow,
  onToggleAutopilot,
  togglingAutopilot,
  onGenerateCustomBrief,
  onUploadHeroImage,
  onOpenMediaLibrary,
  onOpenTrendsModal,
  onOpenTravellerPromptsModal,
  onOpenFbPicker,
}: AriaStudioPanelProps) {
  const [sourceMode, setSourceMode] = useState<AriaSourceMode>('random');
  const [targetMarket, setTargetMarket] = useState<AriaMarketFocus>('random');
  const [showCustomBrief, setShowCustomBrief] = useState(false);

  const isAutonomous = agent.authority_level === 'autonomous';

  const sourceOptions: Array<{
    id: AriaSourceMode;
    label: string;
    hint: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }> = [
    { id: 'random', label: 'Random Source', hint: 'Auto-rotates all 3', icon: Shuffle },
    { id: 'google_trends', label: 'Google Trends', hint: 'EN · DE · FR search spikes', icon: TrendingUp },
    { id: 'traveller_prompts', label: 'Traveller AI Prompts', hint: 'Real AI questions', icon: MessageSquareText },
    { id: 'facebook_page', label: 'Facebook Post', hint: 'Unconverted page post', icon: Facebook },
  ];

  const marketOptions: Array<{ id: AriaMarketFocus; label: string }> = [
    { id: 'random', label: 'Auto (EN / DE / FR)' },
    { id: 'EN', label: 'English' },
    { id: 'DE', label: 'German (DACH)' },
    { id: 'FR', label: 'French (FR/BE)' },
  ];

  return (
    <div className="space-y-5">
      {/* 1. AT-A-GLANCE STATUS & 3-STEP PIPELINE */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0F2421] to-[#173631] text-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  agent.autopilot_enabled
                    ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/30'
                    : 'bg-white/10 text-white/70 border border-white/15'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${agent.autopilot_enabled ? 'bg-emerald-400 animate-pulse' : 'bg-white/40'}`} />
                {agent.autopilot_enabled ? `Auto-Pilot ON · ${formatFrequencyLabel(agent.autopilot_frequency)}` : 'Auto-Pilot Paused'}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#D4AF37]/20 text-[#E8C868] border border-[#D4AF37]/30">
                {isAutonomous ? 'Auto-Publish Live' : 'Draft & Wait for Approval'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-white/75">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays size={13} className="text-[#E8C868]" />
                Next Scheduled: <strong className="text-white">{formatNextRunLabel(agent)}</strong>
              </span>
              {agent.autopilot_last_run_at && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={13} className="text-[#E8C868]" />
                  Last Run:{' '}
                  <strong className="text-white">
                    {new Date(agent.autopilot_last_run_at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </strong>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleAutopilot}
            disabled={togglingAutopilot}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            {togglingAutopilot ? (
              <Loader2 size={13} className="animate-spin" />
            ) : agent.autopilot_enabled ? (
              <Pause size={13} />
            ) : (
              <Play size={13} />
            )}
            {agent.autopilot_enabled ? 'Pause Schedule' : 'Enable Every 2 Days'}
          </button>
        </div>

        {/* 3-Step Visual Workflow */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-4 text-xs">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#E8C868]">1. Pick Source (Random)</div>
            <p className="text-white/85 mt-1 leading-relaxed">
              Randomly chooses <strong>Google Trends</strong>, <strong>Traveller AI Prompts</strong>, or a <strong>Facebook Post</strong> for EN, DE &amp; FR travelers.
            </p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#E8C868]">2. Story + Kavi Visuals</div>
            <p className="text-white/85 mt-1 leading-relaxed">
              Writes zero-cliché insider journalism, calls <strong>Kavi</strong> for fresh free real photos (saved to Media Library) &amp; embeds a <strong>YouTube video</strong>.
            </p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#E8C868]">3. Publish Everywhere</div>
            <p className="text-white/85 mt-1 leading-relaxed">
              Publishes unique versions to <strong>Nilathra.com</strong>, <strong>Blogger</strong>, <strong>WordPress</strong>, <strong>Tumblr</strong>, and <strong>multi-pin Pinterest</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* 2. PRIMARY ACTION CARD: RUN ARIA NOW */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#1F2937]">Run Aria Now</h3>
            <p className="text-xs text-[#6B7280]">
              Leave on <strong>Random Source</strong> &amp; <strong>Auto (EN/DE/FR)</strong> for one-click magic, or pick a specific source below.
            </p>
          </div>
        </div>

        {/* Source Picker */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B7280] mb-2">
            Inspiration Source
          </label>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {sourceOptions.map((opt) => {
              const Icon = opt.icon;
              const active = sourceMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSourceMode(opt.id)}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'border-[#0F2421] bg-[#0F2421]/5 ring-1 ring-[#0F2421]/20'
                      : 'border-[#E5E7EB] bg-[#FAFAFA] hover:border-[#D4AF37]/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon size={15} className={active ? 'text-[#0F2421]' : 'text-[#6B7280]'} />
                    <span className={`text-xs font-bold ${active ? 'text-[#0F2421]' : 'text-[#374151]'}`}>
                      {opt.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6B7280] mt-1">{opt.hint}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Market Focus + Primary CTA */}
        <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B7280] mb-2">
              Target Reader Market
            </label>
            <div className="flex flex-wrap gap-1.5">
              {marketOptions.map((m) => {
                const active = targetMarket === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setTargetMarket(m.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0F2421] text-[#E8C868] border-[#0F2421]'
                        : 'bg-white text-[#4B5563] border-[#D1D5DB] hover:border-[#0F2421]/40'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onTriggerRunNow({ sourceMode, targetMarket })}
            disabled={runningAutopilot || generating}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
          >
            {runningAutopilot ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {runningAutopilot
              ? 'Aria is Researching & Writing...'
              : isAutonomous
                ? 'Create & Publish Post Now'
                : 'Create Draft for Review'}
          </button>
        </div>
      </div>

      {/* 3. PUBLISHING CHANNELS (COMPACT STATUS STRIP) */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-[#FAF8F5] p-4 space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
          Connected Publishing Channels
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Nilathra Website */}
          <div className="rounded-xl bg-white border border-neutral-200 p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                <span>Nilathra Website</span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-0.5 truncate">
                /blog + Sitemap + IndexNow + AI
              </p>
            </div>
            <a
              href="/blog"
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-600"
              title="Open Nilathra Journal"
            >
              <ExternalLink size={13} />
            </a>
          </div>

          {/* Blogger.com */}
          <div className="rounded-xl bg-white border border-neutral-200 p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                {bloggerStatus?.connected ? (
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={14} className="text-amber-500 shrink-0" />
                )}
                <span>Blogger.com</span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-0.5 truncate">
                {bloggerStatus?.connected
                  ? bloggerStatus.blogName || 'Connected'
                  : 'Not connected'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {bloggerStatus?.connected ? (
                <>
                  <a
                    href="/api/integrations/blogger/connect"
                    className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold"
                  >
                    Reconnect
                  </a>
                  {bloggerStatus.source === 'oauth' && (
                    <button
                      type="button"
                      disabled={disconnectingBlogger}
                      onClick={onDisconnectBlogger}
                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                    >
                      Off
                    </button>
                  )}
                </>
              ) : (
                <a
                  href="/api/integrations/blogger/connect"
                  className="px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-black text-white text-[11px] font-semibold"
                >
                  Connect
                </a>
              )}
            </div>
          </div>

          {/* WordPress.com */}
          <div className="rounded-xl bg-white border border-neutral-200 p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                {wordpressStatus?.connected ? (
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={14} className="text-amber-500 shrink-0" />
                )}
                <span>WordPress.com</span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-0.5 truncate">
                {wordpressStatus?.connected
                  ? wordpressStatus.blogName || wordpressStatus.blogUrl || 'Connected'
                  : 'Not connected'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {wordpressStatus?.connected ? (
                <>
                  {wordpressStatus.blogUrl && (
                    <a
                      href={wordpressStatus.blogUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-600"
                      title="Open WordPress.com blog"
                    >
                      <ExternalLink size={12} />
                    </a>
                  )}
                  <a
                    href="/api/integrations/wordpress/connect"
                    className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold"
                  >
                    Reconnect
                  </a>
                  <button
                    type="button"
                    disabled={disconnectingWordpress}
                    onClick={onDisconnectWordpress}
                    className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                  >
                    Off
                  </button>
                </>
              ) : (
                <a
                  href="/api/integrations/wordpress/connect"
                  className="px-2.5 py-1 rounded-lg bg-[#21759B] hover:bg-[#195E7E] text-white text-[11px] font-semibold"
                >
                  Connect
                </a>
              )}
            </div>
          </div>

          {/* Tumblr */}
          <div className="rounded-xl bg-white border border-neutral-200 p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                {tumblrStatus?.connected ? (
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={14} className="text-amber-500 shrink-0" />
                )}
                <span>Tumblr</span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-0.5 truncate">
                {tumblrStatus?.connected
                  ? tumblrStatus.blogName
                    ? `${tumblrStatus.blogName}.tumblr.com`
                    : tumblrStatus.blogUrl || 'Connected'
                  : 'Not connected'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {tumblrStatus?.connected ? (
                <>
                  {tumblrStatus.blogUrl && (
                    <a
                      href={tumblrStatus.blogUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-600"
                      title="Open Tumblr blog"
                    >
                      <ExternalLink size={12} />
                    </a>
                  )}
                  <a
                    href="/api/integrations/tumblr/connect"
                    className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold"
                  >
                    Reconnect
                  </a>
                  <button
                    type="button"
                    disabled={disconnectingTumblr}
                    onClick={onDisconnectTumblr}
                    className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                  >
                    Off
                  </button>
                </>
              ) : (
                <a
                  href="/api/integrations/tumblr/connect"
                  className="px-2.5 py-1 rounded-lg bg-[#001935] hover:bg-black text-white text-[11px] font-semibold"
                >
                  Connect
                </a>
              )}
            </div>
          </div>

          {/* Pinterest Multi-Pin */}
          <div className="rounded-xl bg-white border border-neutral-200 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                  {pinterestStatus?.connected ? (
                    <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle size={14} className="text-amber-500 shrink-0" />
                  )}
                  <span>Pinterest Multi-Pin</span>
                </div>
                <p className="text-[11px] text-neutral-500 mt-0.5 truncate">
                  {pinterestStatus?.connected
                    ? `${pinterestStatus.username ? `@${pinterestStatus.username}` : 'Connected'} · New Media Library imgs only`
                    : 'Not connected'}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {pinterestStatus?.connected ? (
                  <>
                    <a
                      href="/api/integrations/pinterest/connect"
                      className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold"
                    >
                      Reconnect
                    </a>
                    <button
                      type="button"
                      disabled={disconnectingPinterest}
                      onClick={onDisconnectPinterest}
                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                    >
                      Off
                    </button>
                  </>
                ) : (
                  <a
                    href="/api/integrations/pinterest/connect"
                    className="px-2.5 py-1 rounded-lg bg-[#E60023] hover:bg-[#C8001E] text-white text-[11px] font-semibold"
                  >
                    Connect
                  </a>
                )}
              </div>
            </div>

            {pinterestStatus?.connected && pinterestBoards.length > 0 && (
              <select
                value={pinterestStatus.boardId || ''}
                disabled={savingPinterestBoard}
                onChange={(e) => {
                  const b = pinterestBoards.find((x) => x.id === e.target.value);
                  if (b) onSelectPinterestBoard(b.id, b.name);
                }}
                className="w-full text-[11px] rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 font-medium text-neutral-700"
              >
                {pinterestBoards.map((b) => (
                  <option key={b.id} value={b.id}>
                    Board: {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      {/* 4. QUICK EXPLORE & MANUAL BRIEF TOOLS (CLEAN, NON-CLUTTERED) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenMediaLibrary}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 cursor-pointer"
          >
            <ImageIcon size={13} className="text-amber-600" />
            Media Library ({blogLibraryImages.length})
          </button>
          <button
            type="button"
            onClick={onOpenTrendsModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 cursor-pointer"
          >
            <Globe size={13} className="text-emerald-600" />
            Browse Google Trends
          </button>
          <button
            type="button"
            onClick={onOpenTravellerPromptsModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 cursor-pointer"
          >
            <MessageSquareText size={13} className="text-violet-600" />
            Browse AI Prompts
          </button>
          <button
            type="button"
            onClick={onOpenFbPicker}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 cursor-pointer"
          >
            <Facebook size={13} className="text-blue-600" />
            Pick Facebook Post
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowCustomBrief((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4AF37]/50 bg-[#FAF8F5] hover:bg-[#F3ECE0] text-xs font-bold text-[#0F2421] cursor-pointer"
        >
          <PenLine size={13} />
          <span>Write Custom Topic</span>
          {showCustomBrief ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {/* Collapsible Custom Brief Form */}
      {showCustomBrief && (
        <form
          onSubmit={onGenerateCustomBrief}
          className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-4 animate-in fade-in duration-200"
        >
          <div>
            <h4 className="text-sm font-bold text-[#1F2937]">Assign a Custom Topic to Aria</h4>
            <p className="text-xs text-[#6B7280]">
              Aria will write a human-grade article with Media Library / Web photos, YouTube video, and 4 unique Pinterest quotes.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#374151] mb-1">Topic / Working Title *</label>
              <input
                type="text"
                required
                value={brief.topic}
                onChange={(e) => setBrief({ ...brief, topic: e.target.value })}
                placeholder="e.g., Private Yacht & Tea Estate 10-Day Honeymoon in Sri Lanka"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1">Target Audience</label>
              <input
                type="text"
                value={brief.targetAudience}
                onChange={(e) => setBrief({ ...brief, targetAudience: e.target.value })}
                placeholder="e.g., German & French luxury honeymooners, UK families..."
                className="w-full px-3.5 py-2 rounded-xl border border-[#D1D5DB] text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Category</label>
                <select
                  value={brief.category}
                  onChange={(e) => setBrief({ ...brief, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm bg-white"
                >
                  {['Ultra VIP', 'Luxury Travel', 'Wildlife', 'Gastronomy', 'Destinations', 'Culture', 'Wellness'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Target Words</label>
                <input
                  type="number"
                  min={600}
                  max={3500}
                  step={100}
                  value={brief.wordCount || 1500}
                  onChange={(e) => setBrief({ ...brief, wordCount: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1">Key Destinations / Route</label>
              <input
                type="text"
                value={brief.destinations || ''}
                onChange={(e) => setBrief({ ...brief, destinations: e.target.value })}
                placeholder="e.g., Hatton (4N), Yala (2N), Galle (3N)"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D1D5DB] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1">Cover Image</label>
              <div className="flex gap-2">
                <select
                  value={
                    blogLibraryImages.some((i) => i.image_url === brief.heroImage) ||
                    siteHeroImages.some((i) => i.url === brief.heroImage)
                      ? brief.heroImage
                      : '__custom__'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') setBrief({ ...brief, heroImage: e.target.value });
                  }}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm bg-white"
                >
                  {blogLibraryImages.length > 0 && (
                    <optgroup label="Media Library">
                      {blogLibraryImages.map((img) => (
                        <option key={img.id} value={img.image_url}>
                          {img.title} {img.used_count === 0 ? '★ Unused' : `(Used ${img.used_count}x)`}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Site Hero Images">
                    {siteHeroImages.map((img) => (
                      <option key={img.url} value={img.url}>{img.label}</option>
                    ))}
                  </optgroup>
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D1D5DB] bg-[#FAF8F5] hover:bg-gray-100 text-xs font-semibold cursor-pointer shrink-0">
                  {uploadingImg ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif,image/*"
                    className="hidden"
                    disabled={uploadingImg}
                    onChange={(e) => onUploadHeroImage(e.target.files?.[0] || null, 'brief')}
                  />
                </label>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#374151] mb-1">Special Angle / Must-Include Details</label>
              <textarea
                rows={2}
                value={brief.mustInclude || ''}
                onChange={(e) => setBrief({ ...brief, mustInclude: e.target.value })}
                placeholder="Optional notes, properties, or specific traveler questions to include..."
                className="w-full px-3.5 py-2 rounded-xl border border-[#D1D5DB] text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={generating}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-[#E8C868] text-sm font-semibold shadow-sm disabled:opacity-60 cursor-pointer"
            >
              {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {generating ? 'Aria is Writing...' : 'Generate Custom Draft'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
