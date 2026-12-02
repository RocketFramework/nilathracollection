'use client';

import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Send,
  Copy,
  Check,
  CheckCircle2,
  Loader2,
  Eye,
  Code2,
  ExternalLink,
  Link2,
  Building2,
} from 'lucide-react';
import {
  AiAgentDTO,
  AiAgentRunDTO,
  LinkedInBriefDTO,
  LinkedInConnectionStatusDTO,
  LinkedInPostDraftDTO,
} from '@/dtos/ai-workforce.dto';
import {
  getLinkedInStatusAction,
  runLinkedInDraftAction,
  reviseLinkedInRunAction,
  publishLinkedInRunAction,
  triggerAutonomousLinkedInRunAction,
} from '@/actions/ai-workforce.actions';

interface Props {
  agent: AiAgentDTO;
  activeRun: AiAgentRunDTO | null;
  onRunCreatedOrUpdated: (run: AiAgentRunDTO) => void;
  onClearActiveRun: () => void;
  onNotifySuccess: (msg: string) => void;
  onNotifyError: (msg: string) => void;
}

export default function LinkedInStudioPanel({
  agent,
  activeRun,
  onRunCreatedOrUpdated,
  onClearActiveRun,
  onNotifySuccess,
  onNotifyError,
}: Props) {
  const [connStatus, setConnStatus] = useState<LinkedInConnectionStatusDTO | null>(null);
  const [brief, setBrief] = useState<LinkedInBriefDTO>({
    topic: '',
    targetAudience: 'Family Offices, Luxury Travel Advisors & UHNW Executives',
    tone: 'Poised, understated executive editorial',
    linkUrl: '',
    mustInclude: '',
  });
  const [editable, setEditable] = useState<LinkedInPostDraftDTO | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [revisionInput, setRevisionInput] = useState('');

  const [generating, setGenerating] = useState(false);
  const [runningAuto, setRunningAuto] = useState(false);
  const [revising, setRevising] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getLinkedInStatusAction().then((res) => {
      if (res.success && res.status) setConnStatus(res.status);
    });
  }, []);

  useEffect(() => {
    if (activeRun?.output_json && 'hook' in activeRun.output_json) {
      setEditable(activeRun.output_json as LinkedInPostDraftDTO);
    } else {
      setEditable(null);
    }
  }, [activeRun]);

  const toLinkedInBold = (text: string): string => {
    const cleaned = text.replace(/\*\*/g, '');
    let out = '';
    for (const ch of cleaned) {
      const code = ch.codePointAt(0)!;
      if (code >= 65 && code <= 90) out += String.fromCodePoint(0x1d5d4 + (code - 65));
      else if (code >= 97 && code <= 122) out += String.fromCodePoint(0x1d5ee + (code - 97));
      else if (code >= 48 && code <= 57) out += String.fromCodePoint(0x1d7ec + (code - 48));
      else out += ch;
    }
    return out;
  };

  const fullPostText = editable
    ? [
        editable.hook?.trim() ? toLinkedInBold(editable.hook.trim()) : '',
        editable.body?.trim(),
        (editable.hashtags || []).map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' '),
      ]
        .filter(Boolean)
        .join('\n\n')
    : '';

  const handleCopy = async () => {
    if (!fullPostText) return;
    await navigator.clipboard.writeText(fullPostText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await runLinkedInDraftAction(agent.id, brief);
      if (!res.success || !res.run) {
        onNotifyError(res.error || 'Failed to draft LinkedIn post.');
        return;
      }
      onRunCreatedOrUpdated(res.run);
      onNotifySuccess(`Drafted LinkedIn Company Page post "${res.run.title}".`);
    } finally {
      setGenerating(false);
    }
  };

  const handleAutoRunNow = async () => {
    const willPost = agent.authority_level === 'autonomous' && connStatus?.mode !== 'draft_only';
    if (
      !confirm(
        willPost
          ? `${agent.name} will pick the newest un-promoted blog/trend, write a post, and PUBLISH it to the Nilathra Collection LinkedIn Company Page now. Proceed?`
          : `${agent.name} will pick the newest un-promoted blog/trend and draft a LinkedIn Company Page post ready to copy or publish. Proceed?`
      )
    ) {
      return;
    }
    setRunningAuto(true);
    try {
      const res = await triggerAutonomousLinkedInRunAction(agent.id);
      if (!res.success || !res.run) {
        onNotifyError(res.error || 'Autonomous LinkedIn run failed.');
        return;
      }
      onRunCreatedOrUpdated(res.run);
      if (res.publishedUrn) {
        onNotifySuccess(`Published directly to Nilathra LinkedIn Company Page (${res.publishedUrn})!`);
      } else if (res.publishWarning) {
        onNotifySuccess(`LinkedIn post drafted! Note: ${res.publishWarning}`);
      } else {
        onNotifySuccess(`LinkedIn post "${res.run.title}" drafted for review.`);
      }
    } finally {
      setRunningAuto(false);
    }
  };

  const handleRevise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRun || !revisionInput.trim()) return;
    setRevising(true);
    try {
      const res = await reviseLinkedInRunAction(activeRun.id, revisionInput);
      if (!res.success || !res.run) {
        onNotifyError(res.error || 'Revision failed.');
        return;
      }
      onRunCreatedOrUpdated(res.run);
      setRevisionInput('');
      onNotifySuccess('LinkedIn post revised.');
    } finally {
      setRevising(false);
    }
  };

  const handlePublish = async () => {
    if (!activeRun || !editable) return;
    if (!confirm('Publish this post to the Nilathra Collection LinkedIn Company Page now?')) return;
    setPublishing(true);
    try {
      const res = await publishLinkedInRunAction(activeRun.id, editable);
      if (!res.success || !res.run) {
        onNotifyError(res.error || 'Failed to publish to LinkedIn.');
        return;
      }
      onRunCreatedOrUpdated(res.run);
      onNotifySuccess(`Published to Nilathra LinkedIn Company Page via ${res.channel}!`);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Connection Status & Auto-Pilot Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FAF8F5] border border-[#D4AF37]/35 p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0F2421]">
              <Building2 size={14} className="text-[#0A66C2]" />
              Nilathra Company Page Only
            </span>
            {connStatus?.mode === 'direct_api' ? (
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                LinkedIn Organization API Connected
              </span>
            ) : connStatus?.mode === 'webhook' ? (
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                Webhook Publisher Connected
              </span>
            ) : (
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                Draft &amp; Copy Mode (Add LINKEDIN_ACCESS_TOKEN + LINKEDIN_ORG_URN to Auto-Post)
              </span>
            )}
          </div>
          <p className="text-xs text-[#6B7280]">
            {agent.autopilot_enabled
              ? `Weekly Auto-Pilot ON (${agent.autopilot_frequency || 'weekly'}) — automatically promotes your newest blog post or seasonal insight to the Nilathra LinkedIn Company Page.`
              : 'Auto-Pilot is currently OFF. Enable it in Role, Authority & Budget.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleAutoRunNow}
          disabled={runningAuto || generating}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-semibold shadow-sm disabled:opacity-50 cursor-pointer shrink-0"
        >
          {runningAuto ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {runningAuto ? 'Creating LinkedIn Post...' : 'Auto-Create LinkedIn Post Now'}
        </button>
      </div>

      {!activeRun || !editable ? (
        <form onSubmit={handleGenerate} className="space-y-4">
          <div>
            <h3 className="font-semibold text-base text-[#2B2B2B]">Or Assign a Specific LinkedIn Company Post</h3>
            <p className="text-xs text-[#6B7280]">
              {agent.name} writes executive B2B &amp; UHNW posts tailored strictly for the Nilathra Collection LinkedIn Company Page.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#374151] mb-1">Topic / Angle *</label>
              <input
                type="text"
                required
                value={brief.topic}
                onChange={(e) => setBrief({ ...brief, topic: e.target.value })}
                placeholder="e.g., Why Dubai family offices are choosing 4-night Hatton tea-estate buyouts over Europe this summer"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1">Target Audience</label>
              <input
                type="text"
                value={brief.targetAudience || ''}
                onChange={(e) => setBrief({ ...brief, targetAudience: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-[#D1D5DB] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1">Link URL to Attach (Optional)</label>
              <input
                type="url"
                value={brief.linkUrl || ''}
                onChange={(e) => setBrief({ ...brief, linkUrl: e.target.value })}
                placeholder="https://www.nilathra.com/blog/..."
                className="w-full px-3.5 py-2 rounded-xl border border-[#D1D5DB] text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#374151] mb-1">Key Points / Must Include</label>
              <textarea
                rows={2}
                value={brief.mustInclude || ''}
                onChange={(e) => setBrief({ ...brief, mustInclude: e.target.value })}
                placeholder="e.g., Mention MICHELIN Three-Key options, NDA confidentiality, private helicopters..."
                className="w-full px-3.5 py-2 rounded-xl border border-[#D1D5DB] text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={generating}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-[#E8C868] text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {generating ? 'Drafting Post...' : 'Draft LinkedIn Company Post'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClearActiveRun}
                className="text-xs font-semibold text-[#6B7280] hover:text-[#2B2B2B] underline cursor-pointer"
              >
                ← New Post
              </button>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 uppercase">
                {activeRun.status.replace('_', ' ')}
              </span>
              <span className="text-xs font-mono text-[#6B7280]">${activeRun.estimated_cost_usd.toFixed(4)}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-[#D1D5DB] overflow-hidden text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`px-3 py-1.5 inline-flex items-center gap-1 cursor-pointer ${viewMode === 'preview' ? 'bg-[#0F2421] text-[#E8C868]' : 'bg-white'}`}
                >
                  <Eye size={13} /> Preview
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  className={`px-3 py-1.5 inline-flex items-center gap-1 cursor-pointer ${viewMode === 'edit' ? 'bg-[#0F2421] text-[#E8C868]' : 'bg-white'}`}
                >
                  <Code2 size={13} /> Edit
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#D1D5DB] bg-white hover:bg-gray-50 text-xs font-semibold text-[#374151] cursor-pointer"
              >
                {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                {copied ? 'Copied!' : 'Copy Post'}
              </button>

              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing || connStatus?.mode === 'draft_only'}
                title={connStatus?.mode === 'draft_only' ? 'Configure LINKEDIN_ACCESS_TOKEN + LINKEDIN_ORG_URN or LINKEDIN_WEBHOOK_URL first' : 'Publish to Nilathra LinkedIn Company Page'}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-semibold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {publishing ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Publish to Nilathra LinkedIn Page
              </button>
            </div>
          </div>

          {/* Revision Input */}
          <form onSubmit={handleRevise} className="flex gap-2">
            <input
              type="text"
              value={revisionInput}
              onChange={(e) => setRevisionInput(e.target.value)}
              placeholder="Ask Maya to revise (e.g., 'Make the hook sharper for Dubai family offices' or 'Shorten to 150 words')..."
              className="flex-1 px-3.5 py-2 rounded-xl border border-[#D1D5DB] text-sm"
            />
            <button
              type="submit"
              disabled={revising || !revisionInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2421] text-[#E8C868] text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {revising ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Revise
            </button>
          </form>

          {viewMode === 'preview' ? (
            /* Realistic LinkedIn Company Page Card Preview */
            <div className="max-w-xl mx-auto rounded-2xl border border-[#D1D5DB] bg-white shadow-sm overflow-hidden">
              <div className="p-4 flex items-center gap-3 border-b border-gray-100">
                <div className="w-11 h-11 rounded-lg bg-[#0F2421] text-[#D4AF37] font-playfair font-bold flex items-center justify-center text-lg">
                  N
                </div>
                <div>
                  <p className="font-bold text-sm text-gray-900">Nilathra Collection</p>
                  <p className="text-[11px] text-gray-500">Sri Lanka &amp; Maldives Ultra-Luxury DMC · Company Page</p>
                </div>
              </div>
              <div className="p-4 space-y-3 text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">
                <p className="font-semibold text-gray-950">{editable.hook}</p>
                <p>{editable.body}</p>
                {editable.hashtags?.length > 0 && (
                  <p className="text-[#0A66C2] font-medium text-xs">
                    {editable.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}
                  </p>
                )}
              </div>
              {editable.imageUrl && (
                <img src={editable.imageUrl} alt={editable.title} className="w-full h-56 object-cover border-t border-gray-100" />
              )}
              {editable.linkUrl && (
                <div className="px-4 py-3 bg-[#F3F6F8] border-t border-gray-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-900 truncate">{editable.linkTitle || editable.title}</p>
                    <p className="text-[11px] text-gray-500 truncate flex items-center gap-1">
                      <Link2 size={11} /> {editable.linkUrl}
                    </p>
                  </div>
                  <a href={editable.linkUrl} target="_blank" rel="noopener noreferrer" className="text-[#0A66C2] shrink-0">
                    <ExternalLink size={14} />
                  </a>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Opening Hook</label>
                <textarea
                  rows={2}
                  value={editable.hook}
                  onChange={(e) => setEditable({ ...editable, hook: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Post Body</label>
                <textarea
                  rows={8}
                  value={editable.body}
                  onChange={(e) => setEditable({ ...editable, body: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Hashtags (comma-separated)</label>
                  <input
                    type="text"
                    value={(editable.hashtags || []).join(', ')}
                    onChange={(e) =>
                      setEditable({
                        ...editable,
                        hashtags: e.target.value.split(',').map((s) => s.replace(/^#/, '').trim()).filter(Boolean),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Article Link URL</label>
                  <input
                    type="url"
                    value={editable.linkUrl || ''}
                    onChange={(e) => setEditable({ ...editable, linkUrl: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
