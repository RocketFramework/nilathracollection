'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import BlogMarkdownContent, { extractYouTubeVideoId } from '@/components/blog/BlogMarkdownContent';
import LinkedInStudioPanel from './LinkedInStudioPanel';
import ConciergeSpocStudioPanel from './ConciergeSpocStudioPanel';
import CommunityGrowthStudioPanel from './CommunityGrowthStudioPanel';
import AriaStudioPanel from './AriaStudioPanel';
import MediaCuratorStudioPanel from './MediaCuratorStudioPanel';
import FacebookPostPickerModal from './FacebookPostPickerModal';
import GoogleTrendsBriefModal from './GoogleTrendsBriefModal';
import TravellerPromptsBriefModal from './TravellerPromptsBriefModal';
import BlogMediaLibraryModal from './BlogMediaLibraryModal';
import { listBlogLibraryImagesAction } from '@/actions/blog.actions';
import type { BlogLibraryImageDTO } from '@/dtos/blog.dto';
import {
  Bot,
  Sparkles,
  BookOpen,
  Shield,
  History,
  Plus,
  Send,
  CheckCircle2,
  XCircle,
  Loader2,
  ExternalLink,
  Upload,
  Trash2,
  Pencil,
  Save,
  Eye,
  Code2,
  AlertCircle,
  X,
  FileText,
  DollarSign,
  ImagePlus,
  Youtube,
} from 'lucide-react';
import {
  AI_AGENT_AUTHORITY_LABELS,
  AI_AGENT_AVAILABLE_TOOLS,
  AI_MODEL_OPTIONS,
  AiAgentAuthorityLevel,
  AiModelProvider,
} from '@/types/ai-workforce.type';
import {
  AiAgentDTO,
  AiAgentKnowledgeDTO,
  AiAgentRunDTO,
  AriaMarketFocus,
  AriaSourceMode,
  BlogDraftOutputDTO,
  BlogWriterBriefDTO,
  SaveAiAgentDTO,
  SaveAiAgentKnowledgeDTO,
} from '@/dtos/ai-workforce.dto';
import {
  listAiAgentsAction,
  saveAiAgentAction,
  deleteAiAgentAction,
  getAgentWorkspaceDataAction,
  saveAgentKnowledgeAction,
  deleteAgentKnowledgeAction,
  runBlogWriterDraftAction,
  reviseBlogWriterRunAction,
  saveRunDraftManuallyAction,
  approveAndPublishBlogRunAction,
  syndicateBlogRunAction,
  rejectAgentRunAction,
  runGeneralAgentTaskAction,
  uploadBlogAgentImageAction,
  triggerAutonomousBlogRunAction,
  getBloggerConnectionStatusAction,
  disconnectBloggerAction,
  getPinterestConnectionStatusAction,
  listPinterestBoardsAction,
  selectPinterestBoardAction,
  disconnectPinterestAction,
  getWordPressConnectionStatusAction,
  disconnectWordPressAction,
  getTumblrConnectionStatusAction,
  disconnectTumblrAction,
} from '@/actions/ai-workforce.actions';

interface Props {
  initialAgents: AiAgentDTO[];
  initialError: string | null;
}

const SITE_HERO_IMAGES = [
  { label: 'Hatton Tea Estate Bungalow', url: '/images/hero/hatton-tea-estate.webp' },
  { label: 'Central Highlands (Ella)', url: '/images/hero/central-highlands.webp' },
  { label: 'Southern Coast Villa', url: '/images/hero/southern-coast.webp' },
  { label: 'Wild Ceylon Leopard', url: '/images/hero/wild-ceylon.webp' },
  { label: 'North Central & Elephants', url: '/images/hero/north-central.webp' },
  { label: 'Castlereagh Bungalow', url: '/images/castlereach.webp' },
  { label: 'Ceylon Tea Trails Mansion', url: '/images/ceylon_tea_trails_mansion_suv.webp' },
  { label: 'Galle Villa Buyout', url: '/images/galle_villa_buyout.webp' },
  { label: 'Private Chef Luxury Dining', url: '/images/private_chef_luxury_dining_1773073921412.avif' },
  { label: 'Maldives Overwater Villa', url: '/images/maldives_luxury_villa.webp' },
  { label: 'Shangri-La Colombo', url: '/images/shangri-la-colombo.webp' },
];

const AUTHORITY_BADGES: Record<AiAgentAuthorityLevel, string> = {
  draft_only: 'bg-slate-100 text-slate-700 border-slate-200',
  approve_to_execute: 'bg-amber-50 text-amber-800 border-amber-200',
  autonomous: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const RUN_STATUS_BADGES: Record<string, string> = {
  running: 'bg-sky-50 text-sky-700 border-sky-200',
  awaiting_approval: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  published: 'bg-emerald-600 text-white border-emerald-600',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
};

export default function AiWorkforceClient({ initialAgents, initialError }: Props) {
  const [agents, setAgents] = useState<AiAgentDTO[]>(initialAgents);
  const [selectedAgentId, setSelectedAgentId] = useState<string>(initialAgents[0]?.id || '');
  const [activeTab, setActiveTab] = useState<'studio' | 'history' | 'knowledge' | 'authority'>('studio');

  const [errorBanner, setErrorBanner] = useState<string | null>(initialError);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Selected agent workspace data
  const [knowledge, setKnowledge] = useState<AiAgentKnowledgeDTO[]>([]);
  const [runs, setRuns] = useState<AiAgentRunDTO[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  // Active run & draft editor state
  const [activeRun, setActiveRun] = useState<AiAgentRunDTO | null>(null);
  const [editableDraft, setEditableDraft] = useState<BlogDraftOutputDTO | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');

  // Blog writer brief state
  const [brief, setBrief] = useState<BlogWriterBriefDTO>({
    topic: '',
    targetAudience: 'UHNW & Luxury International Families',
    category: 'Ultra VIP',
    tone: 'Evocative, refined Condé Nast Traveler editorial',
    wordCount: 1400,
    destinations: '',
    mustInclude: '',
    heroImage: '/images/hero/hatton-tea-estate.webp',
  });
  const [generalTaskTitle, setGeneralTaskTitle] = useState('');
  const [generalTaskPrompt, setGeneralTaskPrompt] = useState('');

  // Action busy states
  const [generating, setGenerating] = useState(false);
  const [runningAutopilot, setRunningAutopilot] = useState(false);
  const [fbPickerOpen, setFbPickerOpen] = useState(false);
  const [trendsModalOpen, setTrendsModalOpen] = useState(false);
  const [travellerPromptsModalOpen, setTravellerPromptsModalOpen] = useState(false);
  const [mediaLibraryOpen, setMediaLibraryOpen] = useState(false);
  const [blogLibraryImages, setBlogLibraryImages] = useState<BlogLibraryImageDTO[]>([]);
  const draftContentTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [ytEmbedOpen, setYtEmbedOpen] = useState(false);
  const [ytUrlInput, setYtUrlInput] = useState('');
  const [ytCaptionInput, setYtCaptionInput] = useState('');
  const [uploadingInlineImg, setUploadingInlineImg] = useState(false);
  const [imgUrlOpen, setImgUrlOpen] = useState(false);
  const [imgUrlInput, setImgUrlInput] = useState('');
  const [imgCaptionInput, setImgCaptionInput] = useState('');

  const insertMarkdownIntoDraft = (snippet: string) => {
    setEditableDraft((prev) => {
      if (!prev) return prev;
      const ta = draftContentTextareaRef.current;
      if (ta && typeof ta.selectionStart === 'number') {
        const start = ta.selectionStart;
        const end = ta.selectionEnd ?? start;
        const next = `${prev.content.slice(0, start)}\n\n${snippet}\n\n${prev.content.slice(end)}`;
        return { ...prev, content: next.replace(/\n{3,}/g, '\n\n') };
      }
      return { ...prev, content: `${prev.content.trimEnd()}\n\n${snippet}\n` };
    });
  };

  const loadBlogLibraryImages = async () => {
    try {
      const res = await listBlogLibraryImagesAction();
      if (res.success) setBlogLibraryImages(res.images);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadBlogLibraryImages();
  }, []);
  const [revising, setRevising] = useState(false);
  const [revisionInput, setRevisionInput] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  // Knowledge modal state
  const [kbModalOpen, setKbModalOpen] = useState(false);
  const [kbForm, setKbForm] = useState<SaveAiAgentKnowledgeDTO>({
    agent_id: null,
    title: '',
    category: 'Brand & SOP',
    content: '',
    is_active: true,
  });
  const [savingKb, setSavingKb] = useState(false);

  // Hire / Edit Agent modal & settings state
  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [agentForm, setAgentForm] = useState<SaveAiAgentDTO>({
    slug: '',
    name: '',
    job_title: '',
    department: 'Marketing & Editorial',
    description: '',
    persona_prompt: '',
    responsibilities: [],
    authority_level: 'approve_to_execute',
    allowed_tools: ['read_knowledge_base'],
    model_provider: 'gemini',
    model_name: 'gemini-2.5-flash',
    monthly_budget_usd: 20,
    is_active: true,
  });
  const [responsibilitiesText, setResponsibilitiesText] = useState('');
  const [savingAgent, setSavingAgent] = useState(false);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) || null,
    [agents, selectedAgentId]
  );

  const isBlogWriter = Boolean(
    selectedAgent &&
      (selectedAgent.slug === 'blog-writer' || selectedAgent.allowed_tools.includes('draft_blog_post'))
  );

  const [bloggerStatus, setBloggerStatus] = useState<{
    connected: boolean;
    blogId: string | null;
    blogName: string | null;
    blogUrl: string | null;
    hasGoogleOAuthCreds: boolean;
    source: 'oauth' | 'env' | null;
  } | null>(null);
  const [disconnectingBlogger, setDisconnectingBlogger] = useState(false);
  const [pinterestStatus, setPinterestStatus] = useState<{
    connected: boolean;
    username: string | null;
    boardId: string | null;
    boardName: string | null;
    hasAppCreds: boolean;
    useSandbox: boolean;
  } | null>(null);
  const [pinterestBoards, setPinterestBoards] = useState<Array<{ id: string; name: string; privacy?: string }>>([]);
  const [savingPinterestBoard, setSavingPinterestBoard] = useState(false);
  const [disconnectingPinterest, setDisconnectingPinterest] = useState(false);
  const [wordpressStatus, setWordpressStatus] = useState<{
    connected: boolean;
    blogId: string | null;
    blogUrl: string | null;
    blogName: string | null;
    hasAppCreds: boolean;
  } | null>(null);
  const [disconnectingWordpress, setDisconnectingWordpress] = useState(false);
  const [tumblrStatus, setTumblrStatus] = useState<{
    connected: boolean;
    blogName: string | null;
    blogUrl: string | null;
    blogTitle: string | null;
    hasAppCreds: boolean;
  } | null>(null);
  const [disconnectingTumblr, setDisconnectingTumblr] = useState(false);
  const [togglingAutopilot, setTogglingAutopilot] = useState(false);

  useEffect(() => {
    if (!isBlogWriter) return;
    let active = true;
    getBloggerConnectionStatusAction()
      .then((res) => {
        if (active && res.success) setBloggerStatus(res.status);
      })
      .catch(() => {});
    getWordPressConnectionStatusAction()
      .then((res) => {
        if (active && res.success) setWordpressStatus(res.status);
      })
      .catch(() => {});
    getTumblrConnectionStatusAction()
      .then((res) => {
        if (active && res.success) setTumblrStatus(res.status);
      })
      .catch(() => {});
    getPinterestConnectionStatusAction()
      .then((res) => {
        if (!active || !res.success) return;
        setPinterestStatus(res.status);
        if (res.status.connected) {
          listPinterestBoardsAction()
            .then((bRes) => {
              if (active && bRes.success) setPinterestBoards(bRes.boards);
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const b = sp.get('blogger');
      if (b === 'connected') {
        setSuccessBanner('Blogger connected! Aria will now auto-publish directly to Blogger without Make.com.');
      } else if (b === 'error') {
        const reason = sp.get('reason') || 'unknown_error';
        setErrorBanner(`Could not connect Blogger: ${reason}`);
      }
      const p = sp.get('pinterest');
      if (p === 'connected') {
        setSuccessBanner('Pinterest connected! Aria will now auto-publish Pins directly from Vercel without Make.com.');
      } else if (p === 'error') {
        const reason = sp.get('reason') || 'unknown_error';
        setErrorBanner(`Could not connect Pinterest: ${reason}`);
      }
      const wp = sp.get('wordpress');
      if (wp === 'connected') {
        setSuccessBanner('WordPress.com connected! Aria will now auto-publish directly to your WordPress.com blog.');
      } else if (wp === 'error') {
        const reason = sp.get('reason') || 'unknown_error';
        setErrorBanner(`Could not connect WordPress.com: ${reason}`);
      }
      const tb = sp.get('tumblr');
      if (tb === 'connected') {
        setSuccessBanner('Tumblr connected! Aria will now auto-publish visual stories directly to your Tumblr blog.');
      } else if (tb === 'error') {
        const reason = sp.get('reason') || 'unknown_error';
        setErrorBanner(`Could not connect Tumblr: ${reason}`);
      }
    }
    return () => { active = false; };
  }, [isBlogWriter]);

  const isLinkedInAgent = Boolean(
    selectedAgent &&
      (selectedAgent.slug === 'linkedin-publisher' || selectedAgent.allowed_tools.includes('draft_linkedin_post'))
  );

  const isConciergeSpocAgent = Boolean(
    selectedAgent &&
      (selectedAgent.slug === 'concierge-spoc' || selectedAgent.allowed_tools.includes('draft_spoc_reply'))
  );

  const isCommunityGrowthAgent = Boolean(
    selectedAgent &&
      (selectedAgent.slug === 'community-growth' || selectedAgent.allowed_tools.includes('generate_group_share_pack'))
  );

  const isMediaCuratorAgent = Boolean(
    selectedAgent && selectedAgent.slug === 'media-curator'
  );

  const notifySuccess = (msg: string) => {
    setSuccessBanner(msg);
    setTimeout(() => setSuccessBanner(null), 4500);
  };

  const refreshAgents = async () => {
    const res = await listAiAgentsAction();
    if (res.success) {
      setAgents(res.agents);
      if (!selectedAgentId && res.agents.length > 0) {
        setSelectedAgentId(res.agents[0].id);
      }
    }
  };

  const loadWorkspace = async (agentId: string) => {
    if (!agentId) return;
    setLoadingWorkspace(true);
    try {
      const res = await getAgentWorkspaceDataAction(agentId);
      if (res.success) {
        setKnowledge(res.knowledge);
        setRuns(res.runs);
      } else {
        setErrorBanner(res.error || 'Failed to load workspace.');
      }
    } finally {
      setLoadingWorkspace(false);
    }
  };

  useEffect(() => {
    if (selectedAgent) {
      setActiveRun(null);
      setEditableDraft(null);
      setAgentForm({
        id: selectedAgent.id,
        slug: selectedAgent.slug,
        name: selectedAgent.name,
        job_title: selectedAgent.job_title,
        department: selectedAgent.department,
        description: selectedAgent.description || '',
        persona_prompt: selectedAgent.persona_prompt,
        responsibilities: selectedAgent.responsibilities || [],
        authority_level: selectedAgent.authority_level,
        allowed_tools: selectedAgent.allowed_tools || [],
        model_provider: selectedAgent.model_provider,
        model_name: selectedAgent.model_name,
        monthly_budget_usd: selectedAgent.monthly_budget_usd,
        is_active: selectedAgent.is_active,
        autopilot_enabled: Boolean(selectedAgent.autopilot_enabled),
        autopilot_frequency: selectedAgent.autopilot_frequency || 'weekly',
        autopilot_day_of_week: selectedAgent.autopilot_day_of_week ?? 1,
        autopilot_notify_email: selectedAgent.autopilot_notify_email || '',
        autopilot_focus_notes: selectedAgent.autopilot_focus_notes || '',
      });
      setResponsibilitiesText((selectedAgent.responsibilities || []).join('\n'));
      loadWorkspace(selectedAgent.id);
    }
  }, [selectedAgentId]);

  const openRun = (run: AiAgentRunDTO) => {
    setActiveRun(run);
    if (run.output_json && 'content' in run.output_json) {
      setEditableDraft(run.output_json as BlogDraftOutputDTO);
    } else {
      setEditableDraft(null);
    }
    setActiveTab('studio');
    setViewMode('preview');
  };

  const handleGenerateBlogDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent) return;
    setErrorBanner(null);
    setGenerating(true);
    try {
      const res = await runBlogWriterDraftAction(selectedAgent.id, brief);
      if (!res.success || !res.run) {
        setErrorBanner(res.error || 'Failed to generate draft.');
        return;
      }
      setRuns((prev) => [res.run!, ...prev]);
      openRun(res.run);
      await refreshAgents();
      notifySuccess(`Draft "${res.run.title}" generated and ready for review.`);
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleAriaAutopilot = async () => {
    if (!selectedAgent) return;
    setTogglingAutopilot(true);
    setErrorBanner(null);
    try {
      const nextEnabled = !selectedAgent.autopilot_enabled;
      const res = await saveAiAgentAction({
        id: selectedAgent.id,
        slug: selectedAgent.slug,
        name: selectedAgent.name,
        job_title: selectedAgent.job_title,
        department: selectedAgent.department,
        description: selectedAgent.description,
        persona_prompt: selectedAgent.persona_prompt,
        responsibilities: selectedAgent.responsibilities || [],
        authority_level: selectedAgent.authority_level,
        allowed_tools: selectedAgent.allowed_tools || [],
        model_provider: selectedAgent.model_provider,
        model_name: selectedAgent.model_name,
        monthly_budget_usd: selectedAgent.monthly_budget_usd,
        is_active: selectedAgent.is_active,
        autopilot_enabled: nextEnabled,
        autopilot_frequency: 'every_2_days',
        autopilot_day_of_week: selectedAgent.autopilot_day_of_week ?? 1,
        autopilot_notify_email: selectedAgent.autopilot_notify_email || null,
        autopilot_focus_notes: selectedAgent.autopilot_focus_notes || null,
      });
      if (!res.success) {
        setErrorBanner(res.error || 'Failed to update Aria schedule.');
        return;
      }
      await refreshAgents();
      notifySuccess(
        nextEnabled
          ? 'Aria Auto-Pilot enabled — a new post will publish automatically every 2 days.'
          : 'Aria Auto-Pilot paused.'
      );
    } finally {
      setTogglingAutopilot(false);
    }
  };

  const handleTriggerAutopilotNow = async (options?: {
    sourceMode?: AriaSourceMode;
    targetMarket?: AriaMarketFocus;
  }) => {
    if (!selectedAgent) return;
    setErrorBanner(null);
    setRunningAutopilot(true);
    try {
      const res = await triggerAutonomousBlogRunAction(selectedAgent.id, options);
      if (!res.success || !res.run) {
        setErrorBanner(res.error || 'Autonomous run failed.');
        return;
      }
      setRuns((prev) => [res.run!, ...prev]);
      openRun(res.run);
      await refreshAgents();
      const sourceLabel =
        res.sourceUsed === 'facebook_page'
          ? 'Facebook Post'
          : res.sourceUsed === 'traveller_prompts'
            ? 'Traveller AI Prompts'
            : 'Google Trends';
      const marketLabel = res.marketUsed ? ` · ${res.marketUsed} market` : '';
      notifySuccess(
        res.publishedSlug
          ? `Published live at /blog/${res.publishedSlug} (Source: ${sourceLabel}${marketLabel})!`
          : `Draft "${res.run.title}" created (Source: ${sourceLabel}${marketLabel}) for review.`
      );
    } finally {
      setRunningAutopilot(false);
    }
  };

  const handleRunGeneralTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent || !generalTaskPrompt.trim()) return;
    setErrorBanner(null);
    setGenerating(true);
    try {
      const res = await runGeneralAgentTaskAction(selectedAgent.id, generalTaskTitle, generalTaskPrompt);
      if (!res.success || !res.run) {
        setErrorBanner(res.error || 'Failed to run task.');
        return;
      }
      setRuns((prev) => [res.run!, ...prev]);
      setActiveRun(res.run);
      setGeneralTaskTitle('');
      setGeneralTaskPrompt('');
      await refreshAgents();
      notifySuccess(`Task completed by ${selectedAgent.name}.`);
    } finally {
      setGenerating(false);
    }
  };

  const handleReviseDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRun || !revisionInput.trim()) return;
    setErrorBanner(null);
    setRevising(true);
    try {
      const res = await reviseBlogWriterRunAction(activeRun.id, revisionInput);
      if (!res.success || !res.run) {
        setErrorBanner(res.error || 'Revision failed.');
        return;
      }
      setActiveRun(res.run);
      setEditableDraft(res.run.output_json as BlogDraftOutputDTO);
      setRuns((prev) => prev.map((r) => (r.id === res.run!.id ? res.run! : r)));
      setRevisionInput('');
      await refreshAgents();
      notifySuccess('Revision applied to draft.');
    } finally {
      setRevising(false);
    }
  };

  const handleSaveManualDraft = async () => {
    if (!activeRun || !editableDraft) return;
    setSavingDraft(true);
    try {
      const res = await saveRunDraftManuallyAction(activeRun.id, editableDraft);
      if (res.success && res.run) {
        setActiveRun(res.run);
        setRuns((prev) => prev.map((r) => (r.id === res.run!.id ? res.run! : r)));
        notifySuccess('Manual edits saved to draft.');
      } else {
        setErrorBanner(res.error || 'Failed to save draft.');
      }
    } finally {
      setSavingDraft(false);
    }
  };

  const handleApproveAndPublish = async () => {
    if (!activeRun || !editableDraft) return;
    if (!confirm(`Approve and publish "${editableDraft.title}" live to /blog/${editableDraft.slug}?`)) return;
    setErrorBanner(null);
    setPublishing(true);
    try {
      const res = await approveAndPublishBlogRunAction(activeRun.id, editableDraft);
      if (!res.success || !res.run) {
        setErrorBanner(res.error || 'Publish failed.');
        return;
      }
      setActiveRun(res.run);
      setEditableDraft(res.run.output_json as BlogDraftOutputDTO);
      setRuns((prev) => prev.map((r) => (r.id === res.run!.id ? res.run! : r)));
      notifySuccess(`Published live at /blog/${res.slug} — sitemap, RSS feed, and llms-full.txt updated!`);
    } finally {
      setPublishing(false);
    }
  };

  const handleRejectRun = async () => {
    if (!activeRun) return;
    if (!confirm('Mark this draft as rejected?')) return;
    const res = await rejectAgentRunAction(activeRun.id);
    if (res.success) {
      const updated = { ...activeRun, status: 'rejected' as const };
      setActiveRun(updated);
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      notifySuccess('Draft marked as rejected.');
    }
  };

  const handleUploadHeroImage = async (file: File | null, target: 'brief' | 'draft') => {
    if (!file) return;
    setUploadingImg(true);
    setErrorBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await uploadBlogAgentImageAction(fd);
      if (!res.success || !res.url) {
        setErrorBanner(res.error || 'Image upload failed.');
        return;
      }
      if (target === 'brief') {
        setBrief((prev) => ({ ...prev, heroImage: res.url }));
      } else if (editableDraft) {
        setEditableDraft({ ...editableDraft, image: res.url });
      }
      notifySuccess('Image uploaded and optimized to WebP.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleUploadInlineImage = async (file: File | null) => {
    if (!file || !editableDraft) return;
    setUploadingInlineImg(true);
    setErrorBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await uploadBlogAgentImageAction(fd);
      if (!res.success || !res.url) {
        setErrorBanner(res.error || 'Inline image upload failed.');
        return;
      }
      const fallbackCaption = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim() || editableDraft.title || 'Nilathra Collection Sri Lanka';
      const safeAlt = fallbackCaption.replace(/[\[\]]/g, '').trim();
      insertMarkdownIntoDraft(`![${safeAlt}](${res.url})`);
      notifySuccess(`Uploaded & inserted "${safeAlt}" into your article! Switch to Preview to see it.`);
    } finally {
      setUploadingInlineImg(false);
    }
  };

  const handleSaveKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKb(true);
    setErrorBanner(null);
    try {
      const res = await saveAgentKnowledgeAction(kbForm);
      if (!res.success) {
        setErrorBanner(res.error || 'Failed to save knowledge entry.');
        return;
      }
      setKbModalOpen(false);
      if (selectedAgent) await loadWorkspace(selectedAgent.id);
      await refreshAgents();
      notifySuccess('Knowledge base updated.');
    } finally {
      setSavingKb(false);
    }
  };

  const handleDeleteKnowledge = async (id: string) => {
    if (!confirm('Delete this knowledge base entry?')) return;
    const res = await deleteAgentKnowledgeAction(id);
    if (res.success) {
      setKnowledge((prev) => prev.filter((k) => k.id !== id));
      await refreshAgents();
      notifySuccess('Knowledge entry removed.');
    }
  };

  const handleSaveAgentSettings = async (e: React.FormEvent, isNew = false) => {
    e.preventDefault();
    setSavingAgent(true);
    setErrorBanner(null);
    try {
      const payload: SaveAiAgentDTO = {
        ...agentForm,
        id: isNew ? undefined : agentForm.id,
        responsibilities: responsibilitiesText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const res = await saveAiAgentAction(payload);
      if (!res.success || !res.agent) {
        setErrorBanner(res.error || 'Failed to save virtual employee.');
        return;
      }
      await refreshAgents();
      setSelectedAgentId(res.agent.id);
      setHireModalOpen(false);
      notifySuccess(isNew ? `Hired "${res.agent.name}" into your AI Workforce.` : 'Virtual employee settings saved.');
    } finally {
      setSavingAgent(false);
    }
  };

  const handleDeleteAgent = async (agent: AiAgentDTO) => {
    if (agent.slug === 'blog-writer') {
      alert('The primary Blog Writer agent cannot be deleted (you can pause or customize it).');
      return;
    }
    if (!confirm(`Remove "${agent.name}" and its run history from your AI Workforce?`)) return;
    const res = await deleteAiAgentAction(agent.id);
    if (res.success) {
      const remaining = agents.filter((a) => a.id !== agent.id);
      setAgents(remaining);
      setSelectedAgentId(remaining[0]?.id || '');
      notifySuccess(`Removed "${agent.name}".`);
    }
  };

  const seoMetrics = useMemo(() => {
    if (!editableDraft) return null;
    const internalLinks = (editableDraft.content.match(/\]\(\/[a-z0-9\-/]+\)/gi) || []).length;
    const words = editableDraft.content.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
    return {
      excerptLen: editableDraft.excerpt.length,
      keywordsCount: editableDraft.keywords.length,
      faqCount: editableDraft.faq.length,
      internalLinks,
      words,
    };
  }, [editableDraft]);

  return (
    <div className="p-6 md:p-8 max-w-[1600px] mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-[#0F2421] text-[#D4AF37] shadow-sm">
              <Bot size={22} />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold font-playfair text-[#2B2B2B]">
                AI Workforce Command Center
              </h1>
              <p className="text-xs md:text-sm text-[#6B7280]">
                Specialized virtual employees with dedicated knowledge bases, scoped authority, and human-in-the-loop approvals.
              </p>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setAgentForm({
              slug: '',
              name: '',
              job_title: '',
              department: 'Marketing & Editorial',
              description: '',
              persona_prompt: 'You are a specialized virtual employee at Nilathra Collection...',
              responsibilities: [],
              authority_level: 'approve_to_execute',
              allowed_tools: ['read_knowledge_base'],
              model_provider: 'gemini',
              model_name: 'gemini-2.5-flash',
              monthly_budget_usd: 15,
              is_active: true,
            });
            setResponsibilitiesText('');
            setHireModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-[#E8C868] text-sm font-semibold transition-colors shadow-sm cursor-pointer"
        >
          <Plus size={16} />
          Hire New AI Agent
        </button>
      </div>

      {/* Banners */}
      {errorBanner && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm">
          <AlertCircle size={18} className="shrink-0 mt-0.5 text-red-600" />
          <div className="flex-1">{errorBanner}</div>
          <button type="button" onClick={() => setErrorBanner(null)} className="text-red-500 hover:text-red-700">
            <X size={16} />
          </button>
        </div>
      )}
      {successBanner && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">
          <CheckCircle2 size={18} className="text-emerald-600" />
          <span>{successBanner}</span>
        </div>
      )}

      {/* Main Split Grid: Virtual Employee Roster (Left) + Active Agent Workspace (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Roster */}
        <aside className="lg:col-span-3 space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] px-1">
            Virtual Employees ({agents.length})
          </div>
          {agents.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-6 text-center text-xs text-[#6B7280]">
              No agents registered yet. Run the SQL migration to seed the Blog Writer Agent, or click &ldquo;Hire New AI Agent&rdquo;.
            </div>
          ) : (
            agents.map((agent) => {
              const isSelected = agent.id === selectedAgentId;
              const spendPct = agent.monthly_budget_usd > 0
                ? Math.min(100, ((agent.monthly_spend_usd || 0) / agent.monthly_budget_usd) * 100)
                : 0;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => setSelectedAgentId(agent.id)}
                  className={`w-full text-left rounded-2xl p-4 border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#0F2421] text-white border-[#D4AF37]/60 shadow-lg'
                      : 'bg-white text-[#2B2B2B] border-[#E5E7EB] hover:border-[#D4AF37]/50 shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${agent.is_active ? 'bg-emerald-400' : 'bg-gray-400'}`} />
                        <span className={`font-semibold text-sm truncate ${isSelected ? 'text-[#E8C868]' : 'text-[#2B2B2B]'}`}>
                          {agent.name}
                        </span>
                      </div>
                      <p className={`text-xs mt-0.5 truncate ${isSelected ? 'text-white/80' : 'text-[#6B7280]'}`}>
                        {agent.job_title}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${isSelected ? 'bg-white/10 text-[#E8C868] border-[#D4AF37]/30' : AUTHORITY_BADGES[agent.authority_level]}`}>
                      {agent.authority_level === 'approve_to_execute' ? 'Approve Gate' : agent.authority_level === 'draft_only' ? 'Draft Only' : 'Autonomous'}
                    </span>
                    {agent.autopilot_enabled && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${isSelected ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                        Auto-Pilot ON
                      </span>
                    )}
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${isSelected ? 'bg-white/10 text-white/75' : 'bg-stone-100 text-stone-600'}`}>
                      {agent.model_name}
                    </span>
                    {(agent.slug === 'blog-writer' || agent.allowed_tools.includes('draft_blog_post')) && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${isSelected ? 'bg-rose-500/20 text-rose-200 border-rose-400/30' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                        Blog · Pinterest · Blogger
                      </span>
                    )}
                    {(agent.slug === 'linkedin-publisher' || agent.allowed_tools.includes('draft_linkedin_post')) && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${isSelected ? 'bg-sky-500/20 text-sky-200 border-sky-400/30' : 'bg-sky-50 text-sky-700 border-sky-200'}`}>
                        LinkedIn
                      </span>
                    )}
                    {(agent.slug === 'concierge-spoc' || agent.allowed_tools.includes('draft_spoc_reply')) && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${isSelected ? 'bg-green-500/20 text-green-200 border-green-400/30' : 'bg-green-50 text-green-700 border-green-200'}`}>
                        Email · WhatsApp
                      </span>
                    )}
                    {(agent.slug === 'community-growth' || agent.allowed_tools.includes('generate_group_share_pack')) && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${isSelected ? 'bg-amber-500/20 text-amber-200 border-amber-400/30' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                        FB Groups · YouTube
                      </span>
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-current/10 space-y-1">
                    <div className={`flex justify-between text-[10px] ${isSelected ? 'text-white/65' : 'text-[#6B7280]'}`}>
                      <span>{agent.knowledge_count || 0} KB docs · {agent.monthly_runs_count || 0} runs/mo</span>
                      <span>${(agent.monthly_spend_usd || 0).toFixed(3)} / ${agent.monthly_budget_usd}</span>
                    </div>
                    <div className={`h-1 rounded-full overflow-hidden ${isSelected ? 'bg-white/15' : 'bg-gray-100'}`}>
                      <div className="h-full bg-[#D4AF37]" style={{ width: `${spendPct}%` }} />
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Right Workspace */}
        <section className="lg:col-span-9 bg-white rounded-2xl border border-[#E5E7EB] shadow-xs overflow-hidden">
          {!selectedAgent ? (
            <div className="p-14 text-center text-[#6B7280]">
              <Bot size={40} className="mx-auto text-gray-300 mb-3" />
              <p className="font-semibold text-[#2B2B2B]">Select a virtual employee to open their workspace</p>
            </div>
          ) : (
            <>
              {/* Agent Banner + Tabs */}
              <div className="bg-gradient-to-r from-[#0F2421] to-[#1A3B34] text-white px-6 pt-5 pb-0">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4">
                  <div>
                    <span className="text-[10px] uppercase tracking-[0.25em] text-[#E8C868] font-bold">
                      {selectedAgent.department}
                    </span>
                    <h2 className="text-xl md:text-2xl font-bold font-playfair mt-0.5">
                      {selectedAgent.name} <span className="text-sm font-sans font-normal text-white/70">· {selectedAgent.job_title}</span>
                    </h2>
                    {selectedAgent.description && (
                      <p className="text-xs text-white/75 mt-1 max-w-3xl">{selectedAgent.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-3 py-1 rounded-full bg-white/10 border border-[#D4AF37]/35 text-[#E8C868] font-medium">
                      {AI_AGENT_AUTHORITY_LABELS[selectedAgent.authority_level]}
                    </span>
                  </div>
                </div>

                <div className="flex gap-1 overflow-x-auto text-xs font-semibold">
                  {(
                    [
                      { id: 'studio', label: isBlogWriter ? 'Draft Studio' : isLinkedInAgent ? 'LinkedIn Studio' : isConciergeSpocAgent ? 'Concierge SPOC Inbox' : isCommunityGrowthAgent ? 'Community Growth Studio' : isMediaCuratorAgent ? 'Visual Media Curator' : 'Task Workspace', icon: Sparkles },
                      { id: 'history', label: `Run History (${runs.length})`, icon: History },
                      { id: 'knowledge', label: `Knowledge Base (${knowledge.length})`, icon: BookOpen },
                      { id: 'authority', label: 'Role, Authority & Budget', icon: Shield },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`inline-flex items-center gap-2 px-4 py-3 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                        activeTab === t.id
                          ? 'border-[#E8C868] text-[#E8C868]'
                          : 'border-transparent text-white/65 hover:text-white'
                      }`}
                    >
                      <t.icon size={14} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* TAB 1: STUDIO / WORKSPACE */}
              {activeTab === 'studio' && (
                <div className="p-6 space-y-6">
                  {isBlogWriter ? (
                    <>
                      {/* Toggle between Clean Aria Studio and Active Draft */}
                      {!activeRun ? (
                        <AriaStudioPanel
                          agent={selectedAgent}
                          runningAutopilot={runningAutopilot}
                          generating={generating}
                          uploadingImg={uploadingImg}
                          brief={brief}
                          setBrief={setBrief}
                          blogLibraryImages={blogLibraryImages}
                          siteHeroImages={SITE_HERO_IMAGES}
                          bloggerStatus={bloggerStatus}
                          disconnectingBlogger={disconnectingBlogger}
                          onDisconnectBlogger={async () => {
                            if (!window.confirm('Disconnect direct Blogger publishing?')) return;
                            setDisconnectingBlogger(true);
                            try {
                              const res = await disconnectBloggerAction();
                              if (res.success) {
                                setBloggerStatus((prev) =>
                                  prev ? { ...prev, connected: false, blogId: null, blogName: null, blogUrl: null, source: null } : null
                                );
                                notifySuccess('Disconnected Blogger.');
                              }
                            } finally {
                              setDisconnectingBlogger(false);
                            }
                          }}
                          wordpressStatus={wordpressStatus}
                          disconnectingWordpress={disconnectingWordpress}
                          onDisconnectWordpress={async () => {
                            if (!window.confirm('Disconnect direct WordPress.com publishing?')) return;
                            setDisconnectingWordpress(true);
                            try {
                              const res = await disconnectWordPressAction();
                              if (res.success) {
                                setWordpressStatus((prev) =>
                                  prev ? { ...prev, connected: false, blogId: null, blogUrl: null, blogName: null } : null
                                );
                                notifySuccess('Disconnected WordPress.com.');
                              }
                            } finally {
                              setDisconnectingWordpress(false);
                            }
                          }}
                          tumblrStatus={tumblrStatus}
                          disconnectingTumblr={disconnectingTumblr}
                          onDisconnectTumblr={async () => {
                            if (!window.confirm('Disconnect direct Tumblr publishing?')) return;
                            setDisconnectingTumblr(true);
                            try {
                              const res = await disconnectTumblrAction();
                              if (res.success) {
                                setTumblrStatus((prev) =>
                                  prev ? { ...prev, connected: false, blogName: null, blogUrl: null, blogTitle: null } : null
                                );
                                notifySuccess('Disconnected Tumblr.');
                              }
                            } finally {
                              setDisconnectingTumblr(false);
                            }
                          }}
                          pinterestStatus={pinterestStatus}
                          pinterestBoards={pinterestBoards}
                          savingPinterestBoard={savingPinterestBoard}
                          disconnectingPinterest={disconnectingPinterest}
                          onSelectPinterestBoard={async (boardId, boardName) => {
                            setSavingPinterestBoard(true);
                            try {
                              const res = await selectPinterestBoardAction(boardId, boardName);
                              if (res.success) {
                                setPinterestStatus((prev) => (prev ? { ...prev, boardId, boardName } : null));
                                notifySuccess(`Pinterest target board set to "${boardName}".`);
                              }
                            } finally {
                              setSavingPinterestBoard(false);
                            }
                          }}
                          onDisconnectPinterest={async () => {
                            if (!window.confirm('Disconnect direct Pinterest publishing?')) return;
                            setDisconnectingPinterest(true);
                            try {
                              const res = await disconnectPinterestAction();
                              if (res.success) {
                                setPinterestStatus((prev) =>
                                  prev ? { ...prev, connected: false, username: null, boardId: null, boardName: null } : null
                                );
                                setPinterestBoards([]);
                                notifySuccess('Disconnected Pinterest.');
                              }
                            } finally {
                              setDisconnectingPinterest(false);
                            }
                          }}
                          onTriggerRunNow={handleTriggerAutopilotNow}
                          onToggleAutopilot={handleToggleAriaAutopilot}
                          togglingAutopilot={togglingAutopilot}
                          onGenerateCustomBrief={handleGenerateBlogDraft}
                          onUploadHeroImage={handleUploadHeroImage}
                          onOpenMediaLibrary={() => setMediaLibraryOpen(true)}
                          onOpenTrendsModal={() => setTrendsModalOpen(true)}
                          onOpenTravellerPromptsModal={() => setTravellerPromptsModalOpen(true)}
                          onOpenFbPicker={() => setFbPickerOpen(true)}
                        />
                      ) : editableDraft ? (
                        <div className="space-y-5">
                          {/* Active Draft Action Bar */}
                          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => { setActiveRun(null); setEditableDraft(null); }}
                                className="text-xs font-semibold text-[#6B7280] hover:text-[#2B2B2B] underline cursor-pointer"
                              >
                                ← New Brief
                              </button>
                              <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${RUN_STATUS_BADGES[activeRun.status] || 'bg-gray-100'}`}>
                                {activeRun.status.replace('_', ' ').toUpperCase()}
                              </span>
                              <span className="text-xs text-[#6B7280] font-mono">
                                {(activeRun.prompt_tokens + activeRun.completion_tokens).toLocaleString()} tok · ${activeRun.estimated_cost_usd.toFixed(4)}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <div className="inline-flex rounded-xl border border-[#D1D5DB] overflow-hidden text-xs font-semibold">
                                <button
                                  type="button"
                                  onClick={() => setViewMode('preview')}
                                  className={`px-3 py-1.5 inline-flex items-center gap-1 cursor-pointer ${viewMode === 'preview' ? 'bg-[#0F2421] text-[#E8C868]' : 'bg-white text-[#374151]'}`}
                                >
                                  <Eye size={13} /> Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setViewMode('edit')}
                                  className={`px-3 py-1.5 inline-flex items-center gap-1 cursor-pointer ${viewMode === 'edit' ? 'bg-[#0F2421] text-[#E8C868]' : 'bg-white text-[#374151]'}`}
                                >
                                  <Code2 size={13} /> Edit
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={handleSaveManualDraft}
                                disabled={savingDraft}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#D1D5DB] bg-white hover:bg-gray-50 text-xs font-semibold text-[#374151] cursor-pointer"
                              >
                                {savingDraft ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                                Save Edits
                              </button>

                              {activeRun.status !== 'rejected' && (
                                <button
                                  type="button"
                                  onClick={handleRejectRun}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
                                >
                                  <XCircle size={13} /> Reject
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={handleApproveAndPublish}
                                disabled={publishing}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-sm disabled:opacity-50 cursor-pointer"
                              >
                                {publishing ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                                {activeRun.status === 'published' ? 'Update Live Post' : 'Approve & Publish Live'}
                              </button>

                              {activeRun.status === 'published' && activeRun.published_entity_id && (
                                <>
                                  <a
                                    href={`/blog/${activeRun.published_entity_id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#D4AF37]/50 text-xs font-semibold text-[#0F2421] hover:underline"
                                  >
                                    View Live <ExternalLink size={12} />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const res = await syndicateBlogRunAction(activeRun.id);
                                      if (!res.success) {
                                        setErrorBanner(res.error || 'Syndication failed.');
                                      } else if (res.run) {
                                        setActiveRun(res.run);
                                        setRuns((prev) => prev.map((r) => (r.id === res.run!.id ? res.run! : r)));
                                        notifySuccess('Blog syndication event sent to Make.com (Pinterest / Social)!');
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-[#E8C868] text-xs font-semibold cursor-pointer"
                                    title="Send blog_published event to your Make.com webhook (Pinterest, Facebook, Blogger, WordPress, Beehiiv)"
                                  >
                                    <Send size={12} />
                                    {(activeRun.output_json as any)?.syndicated_at ? 'Re-Syndicate' : 'Syndicate Now'}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {/* SEO & GEO Quality Strip */}
                          {seoMetrics && (
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                              <div className="rounded-xl bg-[#FAF8F5] border border-[#E5E7EB] p-3">
                                <div className="text-[10px] uppercase text-[#6B7280] font-semibold">Words</div>
                                <div className="font-bold text-[#2B2B2B] mt-0.5">{seoMetrics.words.toLocaleString()}</div>
                              </div>
                              <div className="rounded-xl bg-[#FAF8F5] border border-[#E5E7EB] p-3">
                                <div className="text-[10px] uppercase text-[#6B7280] font-semibold">Meta Excerpt</div>
                                <div className={`font-bold mt-0.5 ${seoMetrics.excerptLen >= 130 && seoMetrics.excerptLen <= 280 ? 'text-emerald-700' : 'text-amber-700'}`}>
                                  {seoMetrics.excerptLen} chars
                                </div>
                              </div>
                              <div className="rounded-xl bg-[#FAF8F5] border border-[#E5E7EB] p-3">
                                <div className="text-[10px] uppercase text-[#6B7280] font-semibold">Keywords</div>
                                <div className="font-bold text-emerald-700 mt-0.5">{seoMetrics.keywordsCount}</div>
                              </div>
                              <div className="rounded-xl bg-[#FAF8F5] border border-[#E5E7EB] p-3">
                                <div className="text-[10px] uppercase text-[#6B7280] font-semibold">FAQ Schema</div>
                                <div className="font-bold text-emerald-700 mt-0.5">{seoMetrics.faqCount} pairs</div>
                              </div>
                              <div className="rounded-xl bg-[#FAF8F5] border border-[#E5E7EB] p-3">
                                <div className="text-[10px] uppercase text-[#6B7280] font-semibold">Internal Links</div>
                                <div className={`font-bold mt-0.5 ${seoMetrics.internalLinks >= 3 ? 'text-emerald-700' : 'text-amber-700'}`}>
                                  {seoMetrics.internalLinks}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Conversational Revision Bar */}
                          <form onSubmit={handleReviseDraft} className="rounded-2xl bg-[#0F2421]/5 border border-[#0F2421]/15 p-4 space-y-2.5">
                            <div className="flex items-center justify-between text-xs font-semibold text-[#0F2421]">
                              <span>Request Revision from {selectedAgent.name}</span>
                              <span className="text-[11px] font-normal text-[#6B7280]">
                                {activeRun.messages_json.length} turns in thread
                              </span>
                            </div>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={revisionInput}
                                onChange={(e) => setRevisionInput(e.target.value)}
                                placeholder="e.g., Add a section on MICHELIN Three-Key bungalows in Hatton and make the opening punchier..."
                                className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-[#D1D5DB] text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
                              />
                              <button
                                type="submit"
                                disabled={revising || !revisionInput.trim()}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-[#E8C868] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                {revising ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                Revise
                              </button>
                            </div>
                            {editableDraft.editorNotes && (
                              <p className="text-[11px] text-[#4B5563] italic">
                                Editor note: {editableDraft.editorNotes}
                              </p>
                            )}
                          </form>

                          {/* Preview or Source Editor */}
                          {viewMode === 'preview' ? (
                            <div className="rounded-2xl border border-[#E5E7EB] p-6 md:p-8 space-y-6 bg-[#FDFCFA]">
                              {Array.isArray(editableDraft.pinterestQuotes) && editableDraft.pinterestQuotes.length > 0 && (
                                <div className="rounded-xl bg-rose-50/60 border border-rose-200/70 p-4 space-y-2">
                                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-800">
                                    Pinterest Multi-Pin Quotes ({editableDraft.pinterestQuotes.length} unique quotes paired with post images)
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {editableDraft.pinterestQuotes.map((pq, idx) => (
                                      <div key={idx} className="rounded-lg bg-white border border-rose-100 p-2.5 text-xs">
                                        {pq.title && <div className="font-bold text-neutral-800 mb-0.5">Pin #{idx + 1}: {pq.title}</div>}
                                        <p className="text-neutral-600 italic">&ldquo;{pq.quote}&rdquo;</p>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                              <div className="space-y-2 border-b border-[#E5E7EB] pb-5">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="px-2.5 py-0.5 rounded-full bg-[#0F2421] text-[#E8C868] font-semibold">
                                    {editableDraft.category}
                                  </span>
                                  <span className="text-[#6B7280]">{editableDraft.readingTime}</span>
                                  <span className="text-[#6B7280] font-mono text-[11px]">/blog/{editableDraft.slug}</span>
                                </div>
                                <h2 className="text-2xl md:text-3xl font-bold font-playfair text-[#2B2B2B]">
                                  {editableDraft.title}
                                </h2>
                                <p className="text-sm text-[#4B5563] leading-relaxed">{editableDraft.excerpt}</p>
                              </div>

                              {editableDraft.image && (
                                <img
                                  src={editableDraft.image}
                                  alt={editableDraft.title}
                                  className="w-full h-64 object-cover rounded-xl shadow-sm"
                                />
                              )}

                              <article className="prose prose-sm md:prose-base max-w-none prose-headings:font-playfair prose-headings:text-[#2B2B2B] prose-a:text-[#8A6D12]">
                                <BlogMarkdownContent content={editableDraft.content} />
                              </article>

                              {editableDraft.faq.length > 0 && (
                                <div className="pt-6 border-t border-[#E5E7EB] space-y-3">
                                  <h4 className="font-bold text-sm uppercase tracking-wider text-[#2B2B2B]">
                                    FAQPage JSON-LD ({editableDraft.faq.length})
                                  </h4>
                                  <div className="space-y-2.5">
                                    {editableDraft.faq.map((f, i) => (
                                      <div key={i} className="rounded-xl bg-white border border-[#E5E7EB] p-3.5">
                                        <p className="font-semibold text-xs text-[#2B2B2B]">{f.question}</p>
                                        <p className="text-xs text-[#4B5563] mt-1 leading-relaxed">{f.answer}</p>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {editableDraft.keywords.length > 0 && (
                                <div className="pt-4 border-t border-[#E5E7EB]">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#6B7280] mb-2">SEO Keywords</p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {editableDraft.keywords.map((kw, i) => (
                                      <span key={i} className="px-2.5 py-0.5 rounded-full bg-white border border-[#E5E7EB] text-[11px] text-[#374151]">
                                        {kw}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                  <label className="block text-xs font-semibold text-[#374151] mb-1">Title</label>
                                  <input
                                    type="text"
                                    value={editableDraft.title}
                                    onChange={(e) => setEditableDraft({ ...editableDraft, title: e.target.value })}
                                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-[#374151] mb-1">URL Slug</label>
                                  <input
                                    type="text"
                                    value={editableDraft.slug}
                                    onChange={(e) => setEditableDraft({ ...editableDraft, slug: e.target.value })}
                                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm font-mono"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-[#374151] mb-1">Category</label>
                                  <input
                                    type="text"
                                    value={editableDraft.category}
                                    onChange={(e) => setEditableDraft({ ...editableDraft, category: e.target.value })}
                                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-[#374151] mb-1">Hero Image URL / Upload</label>
                                  <div className="flex gap-2">
                                    <input
                                      type="text"
                                      value={editableDraft.image}
                                      onChange={(e) => setEditableDraft({ ...editableDraft, image: e.target.value })}
                                      className="flex-1 px-3 py-2 rounded-xl border border-[#D1D5DB] text-xs font-mono"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setMediaLibraryOpen(true)}
                                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#D4AF37]/60 bg-[#FAF8F5] hover:bg-[#F3ECE0] text-xs font-semibold text-[#0F2421] cursor-pointer shrink-0"
                                      title="Pick cover image from Aria's Media Library"
                                    >
                                      <span>Library</span>
                                    </button>
                                    <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#D1D5DB] bg-[#FAF8F5] text-xs font-semibold cursor-pointer shrink-0">
                                      <Upload size={13} />
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif,image/*"
                                        className="hidden"
                                        onChange={(e) => handleUploadHeroImage(e.target.files?.[0] || null, 'draft')}
                                      />
                                    </label>
                                  </div>
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-[#374151] mb-1">Meta Excerpt</label>
                                <textarea
                                  rows={2}
                                  value={editableDraft.excerpt}
                                  onChange={(e) => setEditableDraft({ ...editableDraft, excerpt: e.target.value })}
                                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-[#374151] mb-1">Keywords (comma-separated)</label>
                                <input
                                  type="text"
                                  value={editableDraft.keywords.join(', ')}
                                  onChange={(e) =>
                                    setEditableDraft({
                                      ...editableDraft,
                                      keywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                                />
                              </div>
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <label className="block text-xs font-semibold text-[#374151]">
                                    Markdown Content (supports multiple images &amp; YouTube links)
                                  </label>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[11px] font-bold cursor-pointer">
                                      {uploadingInlineImg ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                                      {uploadingInlineImg ? 'Uploading...' : 'Upload & Insert Photo'}
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif,image/*"
                                        className="hidden"
                                        disabled={uploadingInlineImg}
                                        onChange={(e) => {
                                          handleUploadInlineImage(e.target.files?.[0] || null);
                                          e.target.value = '';
                                        }}
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => setMediaLibraryOpen(true)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-bold cursor-pointer"
                                    >
                                      <ImagePlus size={12} /> Insert from Library
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setImgUrlOpen((v) => !v)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-900 text-[11px] font-bold cursor-pointer"
                                    >
                                      <ImagePlus size={12} /> Image URL
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setYtEmbedOpen((v) => !v)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-900 text-[11px] font-bold cursor-pointer"
                                    >
                                      <Youtube size={12} /> Embed YouTube Video
                                    </button>
                                  </div>
                                </div>

                                {imgUrlOpen && (
                                  <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                    <input
                                      type="url"
                                      value={imgUrlInput}
                                      onChange={(e) => setImgUrlInput(e.target.value)}
                                      placeholder="Paste image URL (https://... or /images/...)"
                                      className="flex-1 px-3 py-1.5 rounded-lg border border-blue-200 bg-white text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={imgCaptionInput}
                                      onChange={(e) => setImgCaptionInput(e.target.value)}
                                      placeholder="Editorial caption (alt text)"
                                      className="sm:w-52 px-3 py-1.5 rounded-lg border border-blue-200 bg-white text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const cleanUrl = imgUrlInput.trim();
                                        if (!cleanUrl) {
                                          setErrorBanner('Please paste an image URL first.');
                                          return;
                                        }
                                        const safeAlt = (imgCaptionInput.trim() || editableDraft.title || 'Nilathra Collection Sri Lanka')
                                          .replace(/[\[\]]/g, '')
                                          .trim();
                                        insertMarkdownIntoDraft(`![${safeAlt}](${cleanUrl})`);
                                        setImgUrlInput('');
                                        setImgCaptionInput('');
                                        setImgUrlOpen(false);
                                        notifySuccess('Inserted image into your article! Switch to Preview to view it.');
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer shrink-0"
                                    >
                                      Insert Image
                                    </button>
                                  </div>
                                )}

                                {/* Visual Thumbnail Strip of Images Currently in This Post */}
                                {(() => {
                                  const inlineImgs = [...(editableDraft.content || '').matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)].map((m) => ({
                                    raw: m[0],
                                    alt: m[1] || 'Inline photo',
                                    url: m[2],
                                  }));
                                  if (!editableDraft.image && inlineImgs.length === 0) return null;
                                  return (
                                    <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5E7EB] space-y-2">
                                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
                                        Photos in This Post ({(editableDraft.image ? 1 : 0) + inlineImgs.length}) — click in the editor below to place cursor before inserting
                                      </div>
                                      <div className="flex flex-wrap gap-2.5">
                                        {editableDraft.image && (
                                          <div className="w-28 rounded-lg border border-[#D4AF37]/60 bg-white overflow-hidden">
                                            <img src={editableDraft.image} alt="Cover" className="w-full h-16 object-cover" />
                                            <div className="px-1.5 py-1 text-[10px] font-bold text-[#0F2421] truncate">Cover Image</div>
                                          </div>
                                        )}
                                        {inlineImgs.map((img, idx) => (
                                          <div key={`${img.url}-${idx}`} className="w-28 rounded-lg border border-neutral-200 bg-white overflow-hidden relative group">
                                            <img src={img.url} alt={img.alt} className="w-full h-16 object-cover" />
                                            <div className="px-1.5 py-1 flex items-center justify-between gap-1">
                                              <span className="text-[10px] text-neutral-600 truncate" title={img.alt}>
                                                #{idx + 1} {img.alt}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setEditableDraft({
                                                    ...editableDraft,
                                                    content: editableDraft.content.replace(img.raw, '').replace(/\n{3,}/g, '\n\n'),
                                                  })
                                                }
                                                className="text-neutral-400 hover:text-rose-600 cursor-pointer shrink-0"
                                                title="Remove this photo from article"
                                              >
                                                <X size={11} />
                                              </button>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })()}

                                {ytEmbedOpen && (
                                  <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                    <input
                                      type="url"
                                      value={ytUrlInput}
                                      onChange={(e) => setYtUrlInput(e.target.value)}
                                      placeholder="Paste YouTube URL (watch?v=..., youtu.be/..., or /shorts/...)"
                                      className="flex-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={ytCaptionInput}
                                      onChange={(e) => setYtCaptionInput(e.target.value)}
                                      placeholder="Optional video caption"
                                      className="sm:w-52 px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const vid = extractYouTubeVideoId(ytUrlInput);
                                        if (!vid) {
                                          setErrorBanner('Please paste a valid YouTube video URL (youtube.com/watch?v=..., youtu.be/..., or youtube.com/shorts/...).');
                                          return;
                                        }
                                        const cleanUrl = `https://www.youtube.com/watch?v=${vid}`;
                                        const caption = ytCaptionInput.trim();
                                        const md = caption ? `[${caption}](${cleanUrl})` : cleanUrl;
                                        insertMarkdownIntoDraft(md);
                                        setYtUrlInput('');
                                        setYtCaptionInput('');
                                        setYtEmbedOpen(false);
                                        notifySuccess('Embedded YouTube video into your article! Switch to Preview to see it live.');
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer shrink-0"
                                    >
                                      Insert Video
                                    </button>
                                  </div>
                                )}

                                <textarea
                                  ref={draftContentTextareaRef}
                                  rows={18}
                                  value={editableDraft.content}
                                  onChange={(e) => setEditableDraft({ ...editableDraft, content: e.target.value })}
                                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-xs font-mono leading-relaxed"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </>
                  ) : isLinkedInAgent ? (
                    <LinkedInStudioPanel
                      agent={selectedAgent}
                      activeRun={activeRun}
                      onRunCreatedOrUpdated={(run) => {
                        setActiveRun(run);
                        setRuns((prev) => (prev.some((r) => r.id === run.id) ? prev.map((r) => (r.id === run.id ? run : r)) : [run, ...prev]));
                        refreshAgents();
                      }}
                      onClearActiveRun={() => setActiveRun(null)}
                      onNotifySuccess={notifySuccess}
                      onNotifyError={(msg) => setErrorBanner(msg)}
                    />
                  ) : isConciergeSpocAgent ? (
                    <ConciergeSpocStudioPanel
                      agent={selectedAgent}
                      onNotifySuccess={notifySuccess}
                      onNotifyError={(msg) => setErrorBanner(msg)}
                    />
                  ) : isCommunityGrowthAgent ? (
                    <CommunityGrowthStudioPanel
                      agent={selectedAgent}
                      onNotifySuccess={notifySuccess}
                      onNotifyError={(msg) => setErrorBanner(msg)}
                    />
                  ) : isMediaCuratorAgent ? (
                    <MediaCuratorStudioPanel
                      libraryCount={blogLibraryImages.length}
                      onOpenMediaLibrary={() => setMediaLibraryOpen(true)}
                      onImportedToLibrary={() => loadBlogLibraryImages()}
                      onNotifySuccess={notifySuccess}
                      onNotifyError={(msg) => setErrorBanner(msg)}
                    />
                  ) : (
                    /* Generic Virtual Employee Task Runner */
                    <div className="space-y-5">
                      <form onSubmit={handleRunGeneralTask} className="space-y-3">
                        <h3 className="font-semibold text-base text-[#2B2B2B]">Assign Task to {selectedAgent.name}</h3>
                        <input
                          type="text"
                          value={generalTaskTitle}
                          onChange={(e) => setGeneralTaskTitle(e.target.value)}
                          placeholder="Task title (optional)"
                          className="w-full px-3.5 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                        />
                        <textarea
                          rows={4}
                          required
                          value={generalTaskPrompt}
                          onChange={(e) => setGeneralTaskPrompt(e.target.value)}
                          placeholder={`Describe the task for ${selectedAgent.name}...`}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-sm"
                        />
                        <button
                          type="submit"
                          disabled={generating}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2421] text-[#E8C868] text-sm font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                          Run Task
                        </button>
                      </form>

                      {activeRun?.output_json && 'markdown' in activeRun.output_json && (
                        <div className="rounded-2xl border border-[#E5E7EB] p-6 bg-[#FDFCFA]">
                          <article className="prose prose-sm max-w-none">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {String((activeRun.output_json as any).markdown || '')}
                            </ReactMarkdown>
                          </article>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: RUN HISTORY */}
              {activeTab === 'history' && (
                <div className="p-6">
                  {loadingWorkspace ? (
                    <div className="py-12 text-center text-sm text-[#6B7280]"><Loader2 className="animate-spin mx-auto mb-2" /> Loading runs...</div>
                  ) : runs.length === 0 ? (
                    <div className="py-12 text-center text-sm text-[#6B7280]">
                      <FileText size={32} className="mx-auto text-gray-300 mb-2" />
                      No runs recorded for {selectedAgent.name} yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#FAF8F5] border-b border-[#E5E7EB] text-[10px] uppercase tracking-wider text-[#6B7280]">
                            <th className="py-3 px-3">Date</th>
                            <th className="py-3 px-3">Title</th>
                            <th className="py-3 px-3">Status</th>
                            {isBlogWriter && <th className="py-3 px-3">Publications</th>}
                            <th className="py-3 px-3">Model</th>
                            <th className="py-3 px-3 text-right">Tokens</th>
                            <th className="py-3 px-3 text-right">Cost</th>
                            <th className="py-3 px-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0EFEA]">
                          {runs.map((r) => {
                            const out = (r.output_json || {}) as Record<string, any>;
                            const blogSlug = r.published_entity_id || (r.status === 'published' ? out.slug : null);
                            const bloggerUrl: string | null = out.blogger_post_url || null;
                            const bloggerError: string | null = out.blogger_error || null;
                            const wordpressUrl: string | null = out.wordpress_post_url || null;
                            const wordpressError: string | null = out.wordpress_error || null;
                            const tumblrUrl: string | null = out.tumblr_post_url || null;
                            const tumblrError: string | null = out.tumblr_error || null;
                            const pinUrls: string[] = Array.isArray(out.pinterest_pin_urls)
                              ? out.pinterest_pin_urls.filter(Boolean)
                              : out.pinterest_pin_url
                                ? [out.pinterest_pin_url]
                                : [];
                            const pinSkipped: string | null = out.pinterest_skipped_reason || null;
                            const pinError: string | null = out.pinterest_error || null;
                            const syndError: string | null = out.syndication_error || null;

                            return (
                              <tr key={r.id} className="hover:bg-[#FAF8F5]/70">
                                <td className="py-3 px-3 whitespace-nowrap text-[#6B7280]">
                                  {new Date(r.created_at).toLocaleDateString()}
                                </td>
                                <td className="py-3 px-3 font-semibold text-[#2B2B2B] max-w-xs truncate" title={r.title}>
                                  {r.title}
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${RUN_STATUS_BADGES[r.status] || 'bg-gray-100'}`}>
                                    {r.status.replace('_', ' ')}
                                  </span>
                                </td>
                                {isBlogWriter && (
                                  <td className="py-3 px-3">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {blogSlug ? (
                                        <a
                                          href={`/blog/${blogSlug}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[10px] font-semibold"
                                          title={`Open live post: /blog/${blogSlug}`}
                                        >
                                          Website <ExternalLink size={10} />
                                        </a>
                                      ) : (
                                        <span className="text-[10px] text-neutral-400">Draft</span>
                                      )}

                                      {bloggerUrl ? (
                                        <a
                                          href={bloggerUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 text-[10px] font-semibold"
                                          title={`Open Blogger post: ${bloggerUrl}`}
                                        >
                                          Blogger <ExternalLink size={10} />
                                        </a>
                                      ) : bloggerError ? (
                                        <span
                                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold"
                                          title={bloggerError}
                                        >
                                          Blogger err
                                        </span>
                                      ) : null}

                                      {wordpressUrl ? (
                                        <a
                                          href={wordpressUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[10px] font-semibold"
                                          title={`Open WordPress.com post: ${wordpressUrl}`}
                                        >
                                          WordPress <ExternalLink size={10} />
                                        </a>
                                      ) : wordpressError ? (
                                        <span
                                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold"
                                          title={wordpressError}
                                        >
                                          WordPress err
                                        </span>
                                      ) : null}

                                      {tumblrUrl ? (
                                        <a
                                          href={tumblrUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[10px] font-semibold"
                                          title={`Open Tumblr post: ${tumblrUrl}`}
                                        >
                                          Tumblr <ExternalLink size={10} />
                                        </a>
                                      ) : tumblrError ? (
                                        <span
                                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold"
                                          title={tumblrError}
                                        >
                                          Tumblr err
                                        </span>
                                      ) : null}

                                      {pinUrls.length > 0 ? (
                                        pinUrls.map((url, idx) => (
                                          <a
                                            key={`${r.id}-pin-${idx}`}
                                            href={url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-semibold"
                                            title={`Open Pinterest Pin #${idx + 1}: ${url}`}
                                          >
                                            {pinUrls.length > 1 ? `Pinterest #${idx + 1}` : 'Pinterest'} <ExternalLink size={10} />
                                          </a>
                                        ))
                                      ) : pinSkipped ? (
                                        <span
                                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-600 text-[10px] font-medium"
                                          title={pinSkipped}
                                        >
                                          Pinterest skipped
                                        </span>
                                      ) : pinError ? (
                                        <span
                                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold"
                                          title={pinError}
                                        >
                                          Pinterest err
                                        </span>
                                      ) : null}

                                      {!bloggerUrl && pinUrls.length === 0 && syndError && (
                                        <span
                                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-medium"
                                          title={syndError}
                                        >
                                          Syndication err
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                )}
                                <td className="py-3 px-3 text-[#6B7280] font-mono text-[11px]">{r.model_used || '—'}</td>
                                <td className="py-3 px-3 text-right font-mono">{(r.prompt_tokens + r.completion_tokens).toLocaleString()}</td>
                                <td className="py-3 px-3 text-right font-mono text-emerald-700">${r.estimated_cost_usd.toFixed(4)}</td>
                                <td className="py-3 px-3 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => openRun(r)}
                                    className="px-2.5 py-1 rounded-lg bg-[#0F2421] text-[#E8C868] font-semibold hover:bg-[#173631] cursor-pointer"
                                  >
                                    Open
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: KNOWLEDGE BASE */}
              {activeTab === 'knowledge' && (
                <div className="p-6 space-y-5">
                  {/* Live Database Knowledge Sources (Concierge SPOC Only) */}
                  {isConciergeSpocAgent && (() => {
                    const tools = selectedAgent.allowed_tools || [];
                    const hasGranular = tools.some((t) =>
                      ['read_tour_tasks', 'read_tour_pos', 'read_tour_financials'].includes(t)
                    );
                    const liveSources = [
                      {
                        label: 'Active Tours, Itineraries & Companions',
                        table: 'tours · tour_itineraries · daily_activities · tourist_team',
                        enabled: tools.length === 0 || tools.includes('read_active_tours'),
                        note: 'Reads live dates, hotels, meal plans, companions, drivers & assigned Tour Agent.',
                      },
                      {
                        label: 'Tour Tasks & Team Assignments',
                        table: 'tour_tasks',
                        enabled: !hasGranular || tools.includes('read_tour_tasks'),
                        note: 'Reads existing open/completed tasks so Rohan avoids duplicates and routes new tasks accurately.',
                      },
                      {
                        label: 'Purchase Orders & Supplier Confirmations',
                        table: 'purchase_orders · tour_rfq_emails · tour_rfp_emails · hotels',
                        enabled: !hasGranular || tools.includes('read_tour_pos'),
                        note: 'Reads PO statuses & hotel contacts (supplier net costs are strictly firewalled from tourist replies).',
                      },
                      {
                        label: 'Customer Invoices & Payments (Firewalled)',
                        table: 'customer_invoices · customer_advance_payments',
                        enabled: !hasGranular || tools.includes('read_tour_financials'),
                        note: 'Reads customer totals & balance due (strictly firewalled — never exposed in supplier replies).',
                      },
                      {
                        label: 'Gmail Inbound & Thread History',
                        table: 'Gmail API (@nilathra.com via Cloudflare)',
                        enabled: tools.includes('read_gmail_inbox'),
                        note: 'Reads full chronological thread context before drafting each email reply.',
                      },
                      {
                        label: 'WhatsApp Business Cloud API (Real-Time)',
                        table: 'Webhook: /api/webhooks/whatsapp',
                        enabled: tools.includes('read_whatsapp_inbox'),
                        note: 'Receives live WhatsApp messages, matches guest phone numbers, and drafts concise mobile replies.',
                      },
                    ];

                    return (
                      <div className="rounded-2xl border border-[#0F2421]/15 bg-[#FAF8F4] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="font-bold text-sm text-[#0F2421]">
                              Live Connected Nilathra Database Context
                            </h4>
                            <p className="text-[11px] text-[#6B7280]">
                              Unlike editorial agents, {selectedAgent.name} queries live operational records for each matched tour in real time.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab('authority')}
                            className="px-3 py-1.5 rounded-xl bg-white border border-neutral-200 hover:border-emerald-700 text-[11px] font-bold text-[#0F2421] cursor-pointer"
                          >
                            Manage Data Permissions
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {liveSources.map((src) => (
                            <div key={src.label} className="rounded-xl bg-white border border-neutral-200/80 p-3 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-neutral-800">{src.label}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                    src.enabled
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-neutral-100 text-neutral-500 border border-neutral-200'
                                  }`}
                                >
                                  {src.enabled ? 'Connected' : 'Restricted'}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-neutral-400">{src.table}</div>
                              <p className="text-[11px] text-neutral-600">{src.note}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-base text-[#2B2B2B]">
                        {isConciergeSpocAgent ? 'Concierge SOPs, Policies & Escalation Playbooks' : 'Knowledge Base'}
                      </h3>
                      <p className="text-xs text-[#6B7280]">
                        {isConciergeSpocAgent
                          ? `Static operational policies (cancellation rules, VIP protocols, tone guidelines) injected alongside live tour data for ${selectedAgent.name}.`
                          : `Active documents (both Global Brand KB and Agent-specific KB) are injected into every prompt for ${selectedAgent.name}.`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {isBlogWriter && (
                        <>
                          <button
                            type="button"
                            onClick={() => setTrendsModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold cursor-pointer"
                          >
                            <Sparkles size={14} className="text-emerald-700" />
                            Google Trends &amp; Source Countries
                          </button>
                          <button
                            type="button"
                            onClick={() => setTravellerPromptsModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-900 text-xs font-bold cursor-pointer"
                          >
                            <Sparkles size={14} className="text-violet-700" />
                            Traveller AI Prompts
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setKbForm({
                            agent_id: selectedAgent.id,
                            title: '',
                            category: isConciergeSpocAgent ? 'Concierge Operations' : 'Brand & SOP',
                            content: '',
                            is_active: true,
                          });
                          setKbModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F2421] text-[#E8C868] text-xs font-semibold cursor-pointer"
                      >
                        <Plus size={14} /> {isConciergeSpocAgent ? 'Add Concierge SOP' : 'Add Knowledge Doc'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {knowledge.map((doc) => (
                      <div key={doc.id} className="rounded-2xl border border-[#E5E7EB] p-4 bg-[#FDFCFA] space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${doc.agent_id === null ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>
                                {doc.agent_id === null ? 'Global (All Agents)' : 'Agent Specific'}
                              </span>
                              <span className="text-[11px] text-[#6B7280]">{doc.category}</span>
                              {!doc.is_active && <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">Disabled</span>}
                            </div>
                            <h4 className="font-semibold text-sm text-[#2B2B2B] mt-1">{doc.title}</h4>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setKbForm({
                                  id: doc.id,
                                  agent_id: doc.agent_id,
                                  title: doc.title,
                                  category: doc.category,
                                  content: doc.content,
                                  is_active: doc.is_active,
                                });
                                setKbModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-[#6B7280] hover:bg-gray-100 cursor-pointer"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteKnowledge(doc.id)}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-[#4B5563] whitespace-pre-wrap line-clamp-4">{doc.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 4: ROLE, AUTHORITY & BUDGET */}
              {activeTab === 'authority' && (
                <form onSubmit={(e) => handleSaveAgentSettings(e, false)} className="p-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#374151] mb-1">Virtual Employee Name</label>
                      <input
                        type="text"
                        required
                        value={agentForm.name}
                        onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#374151] mb-1">Job Title</label>
                      <input
                        type="text"
                        required
                        value={agentForm.job_title}
                        onChange={(e) => setAgentForm({ ...agentForm, job_title: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#374151] mb-1">Department</label>
                      <input
                        type="text"
                        value={agentForm.department}
                        onChange={(e) => setAgentForm({ ...agentForm, department: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#374151] mb-1">Authority Level</label>
                      <select
                        value={agentForm.authority_level}
                        onChange={(e) => setAgentForm({ ...agentForm, authority_level: e.target.value as AiAgentAuthorityLevel })}
                        className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm bg-white"
                      >
                        {isConciergeSpocAgent ? (
                          <>
                            <option value="approve_to_execute">Approve to Send (Admin or Assigned Tour SPOC Gate)</option>
                            <option value="draft_only">Draft Only (Manual Copy/Paste — Sending Disabled)</option>
                          </>
                        ) : (
                          <>
                            <option value="draft_only">Draft Only (Human Executes)</option>
                            <option value="approve_to_execute">Approve to Execute (Human Gate)</option>
                            <option value="autonomous">Autonomous (Auto-Execute)</option>
                          </>
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#374151] mb-1">LLM Model</label>
                      <select
                        value={agentForm.model_name}
                        onChange={(e) => {
                          const spec = AI_MODEL_OPTIONS.find((m) => m.model === e.target.value);
                          setAgentForm({
                            ...agentForm,
                            model_name: e.target.value,
                            model_provider: (spec?.provider || 'gemini') as AiModelProvider,
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm bg-white"
                      >
                        {AI_MODEL_OPTIONS.map((m) => (
                          <option key={m.model} value={m.model}>{m.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#374151] mb-1">Monthly Spend Cap (USD)</label>
                      <div className="relative">
                        <DollarSign size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={agentForm.monthly_budget_usd}
                          onChange={(e) => setAgentForm({ ...agentForm, monthly_budget_usd: Number(e.target.value) })}
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#374151] mb-1">Persona &amp; System Instructions</label>
                    <textarea
                      rows={5}
                      required
                      value={agentForm.persona_prompt}
                      onChange={(e) => setAgentForm({ ...agentForm, persona_prompt: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-xs leading-relaxed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#374151] mb-1">Responsibilities (one per line)</label>
                    <textarea
                      rows={4}
                      value={responsibilitiesText}
                      onChange={(e) => setResponsibilitiesText(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-xs leading-relaxed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#374151] mb-2">
                      {isConciergeSpocAgent ? 'Live Database Access & SPOC Operational Permissions' : 'Allowed Tools'}
                    </label>
                    <div className="flex flex-wrap gap-2.5">
                      {AI_AGENT_AVAILABLE_TOOLS.filter((tool) => {
                        if (isConciergeSpocAgent) return tool.group === 'spoc' || tool.group === 'shared';
                        if (isLinkedInAgent) return tool.group === 'linkedin' || tool.group === 'shared';
                        if (isCommunityGrowthAgent) return tool.group === 'community' || tool.group === 'shared';
                        if (isBlogWriter) return tool.group === 'editorial' || tool.group === 'shared';
                        return true;
                      }).map((tool) => {
                        const checked = agentForm.allowed_tools.includes(tool.id);
                        return (
                          <label key={tool.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAF8F5] text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? Array.from(new Set([...agentForm.allowed_tools, tool.id]))
                                  : agentForm.allowed_tools.filter((id) => id !== tool.id);
                                setAgentForm({ ...agentForm, allowed_tools: next });
                              }}
                            />
                            <span>{tool.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Schedule / Auto-Pilot Section */}
                  {isConciergeSpocAgent ? (
                    <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F5] p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h4 className="font-semibold text-sm text-[#0F2421]">Background Inbox Auto-Triage (Approval-Gated)</h4>
                          <p className="text-xs text-[#6B7280] mt-0.5">
                            Automatically scans unread <span className="font-mono">@nilathra.com</span> emails during scheduled cron sweeps and queues reply drafts + proposed tasks. Replies are <strong>never</strong> auto-sent without Admin or Tour SPOC approval.
                          </p>
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0F2421] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(agentForm.autopilot_enabled)}
                            onChange={(e) => setAgentForm({ ...agentForm, autopilot_enabled: e.target.checked })}
                          />
                          Enable Background Triage
                        </label>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1">Triage Focus &amp; Escalation Directives</label>
                        <textarea
                          rows={2}
                          value={agentForm.autopilot_focus_notes || ''}
                          onChange={(e) => setAgentForm({ ...agentForm, autopilot_focus_notes: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-xs bg-white"
                          placeholder="e.g., Flag any flight time changes or hotel cancellations as urgent; always route deposit receipts to Finance."
                        />
                      </div>
                    </div>
                  ) : (
                  <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F5] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="font-semibold text-sm text-[#0F2421]">Autonomous Weekly Auto-Pilot Schedule</h4>
                        <p className="text-xs text-[#6B7280] mt-0.5">
                          Automatically sense live luxury travel trends and publish fresh articles on schedule (09:00 AM LKT).
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0F2421] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(agentForm.autopilot_enabled)}
                          onChange={(e) => setAgentForm({ ...agentForm, autopilot_enabled: e.target.checked })}
                        />
                        Enable Auto-Pilot
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1">Frequency</label>
                        <select
                          value={agentForm.autopilot_frequency || 'weekly'}
                          onChange={(e) =>
                            setAgentForm({
                              ...agentForm,
                              autopilot_frequency: e.target.value as
                                | 'daily'
                                | 'every_2_days'
                                | 'weekly'
                                | 'biweekly'
                                | 'monthly',
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm bg-white"
                        >
                          <option value="daily">Every Day (1 article/day)</option>
                          <option value="every_2_days">Every 2 Days (Google Trends + AI Prompts + Facebook)</option>
                          <option value="weekly">Every Week (1 article/wk)</option>
                          <option value="biweekly">Every 2 Weeks</option>
                          <option value="monthly">Once a Month</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1">
                          Publish Day (LKT)
                        </label>
                        {agentForm.autopilot_frequency === 'daily' ||
                        agentForm.autopilot_frequency === 'every_2_days' ? (
                          <div className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-neutral-50 text-xs text-[#6B7280]">
                            Auto-scheduled at 09:00 AM LKT (every{' '}
                            {agentForm.autopilot_frequency === 'daily' ? 'day' : '2 days'})
                          </div>
                        ) : (
                          <select
                            value={agentForm.autopilot_day_of_week ?? 1}
                            onChange={(e) => setAgentForm({ ...agentForm, autopilot_day_of_week: Number(e.target.value) })}
                            className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm bg-white"
                          >
                            <option value={0}>Sunday</option>
                            <option value={1}>Monday</option>
                            <option value={2}>Tuesday</option>
                            <option value={3}>Wednesday</option>
                            <option value={4}>Thursday</option>
                            <option value={5}>Friday</option>
                            <option value={6}>Saturday</option>
                          </select>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#374151] mb-1">Last Auto-Pilot Run</label>
                        <div className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs text-[#6B7280]">
                          {selectedAgent.autopilot_last_run_at
                            ? new Date(selectedAgent.autopilot_last_run_at).toLocaleString()
                            : 'Never run yet'}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#374151] mb-1">Trend-Sensing Focus Guidance</label>
                      <textarea
                        rows={2}
                        value={agentForm.autopilot_focus_notes || ''}
                        onChange={(e) => setAgentForm({ ...agentForm, autopilot_focus_notes: e.target.value })}
                        placeholder="e.g., Prioritize GCC/Dubai families, European winter sun, MICHELIN Three-Key stays, private aviation, seasonal wildlife..."
                        className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-xs bg-white"
                      />
                    </div>
                  </div>
                  )}

                  <div className="flex items-center justify-between pt-4 border-t border-[#E5E7EB]">
                    <div className="flex items-center gap-4">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#374151] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={agentForm.is_active}
                          onChange={(e) => setAgentForm({ ...agentForm, is_active: e.target.checked })}
                        />
                        Agent Active
                      </label>
                      {selectedAgent.slug !== 'blog-writer' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAgent(selectedAgent)}
                          className="text-xs text-red-600 hover:underline cursor-pointer"
                        >
                          Remove Agent
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={savingAgent}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2421] text-[#E8C868] text-sm font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingAgent ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                      Save Authority &amp; Settings
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </section>
      </div>

      {/* Knowledge Base Modal */}
      {kbModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-xl shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0F2421] text-white">
              <h3 className="font-semibold font-playfair text-[#E8C868]">
                {kbForm.id ? 'Edit Knowledge Entry' : 'Add Knowledge Base Document'}
              </h3>
              <button type="button" onClick={() => setKbModalOpen(false)} className="text-white/70 hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveKnowledge} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Scope</label>
                  <select
                    value={kbForm.agent_id || '__global__'}
                    onChange={(e) => setKbForm({ ...kbForm, agent_id: e.target.value === '__global__' ? null : e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm bg-white"
                  >
                    <option value="__global__">Global (Shared by All Agents)</option>
                    {selectedAgent && <option value={selectedAgent.id}>Only {selectedAgent.name}</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Category</label>
                  <input
                    type="text"
                    value={kbForm.category}
                    onChange={(e) => setKbForm({ ...kbForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={kbForm.title}
                  onChange={(e) => setKbForm({ ...kbForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Knowledge Content *</label>
                <textarea
                  rows={8}
                  required
                  value={kbForm.content}
                  onChange={(e) => setKbForm({ ...kbForm, content: e.target.value })}
                  placeholder="Enter SOPs, brand voice rules, verified facts, approved hotel lists, or guidelines..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-xs leading-relaxed"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#374151] cursor-pointer">
                <input
                  type="checkbox"
                  checked={kbForm.is_active}
                  onChange={(e) => setKbForm({ ...kbForm, is_active: e.target.checked })}
                />
                Active (injected into agent context)
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button type="button" onClick={() => setKbModalOpen(false)} className="px-4 py-2 rounded-xl border border-[#D1D5DB] text-xs font-semibold">Cancel</button>
                <button type="submit" disabled={savingKb} className="px-5 py-2 rounded-xl bg-[#0F2421] text-[#E8C868] text-xs font-semibold">
                  {savingKb ? 'Saving...' : 'Save Document'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hire New AI Agent Modal */}
      {hireModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-[#E5E7EB] my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0F2421] text-white">
              <h3 className="font-semibold font-playfair text-[#E8C868]">Hire New Virtual AI Employee</h3>
              <button type="button" onClick={() => setHireModalOpen(false)} className="text-white/70 hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={(e) => handleSaveAgentSettings(e, true)} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Agent Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Maya — Social Media Strategist"
                    value={agentForm.name}
                    onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value, slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Job Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Luxury Social & Newsletter Specialist"
                    value={agentForm.job_title}
                    onChange={(e) => setAgentForm({ ...agentForm, job_title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Department</label>
                  <input
                    type="text"
                    value={agentForm.department}
                    onChange={(e) => setAgentForm({ ...agentForm, department: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Authority Level</label>
                  <select
                    value={agentForm.authority_level}
                    onChange={(e) => setAgentForm({ ...agentForm, authority_level: e.target.value as AiAgentAuthorityLevel })}
                    className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm bg-white"
                  >
                    <option value="draft_only">Draft Only</option>
                    <option value="approve_to_execute">Approve to Execute</option>
                    <option value="autonomous">Autonomous</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Short Description</label>
                <input
                  type="text"
                  value={agentForm.description || ''}
                  onChange={(e) => setAgentForm({ ...agentForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Persona &amp; System Prompt *</label>
                <textarea
                  rows={4}
                  required
                  value={agentForm.persona_prompt}
                  onChange={(e) => setAgentForm({ ...agentForm, persona_prompt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Responsibilities (one per line)</label>
                <textarea
                  rows={3}
                  value={responsibilitiesText}
                  onChange={(e) => setResponsibilitiesText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D1D5DB] text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button type="button" onClick={() => setHireModalOpen(false)} className="px-4 py-2 rounded-xl border border-[#D1D5DB] text-xs font-semibold">Cancel</button>
                <button type="submit" disabled={savingAgent} className="px-5 py-2 rounded-xl bg-[#0F2421] text-[#E8C868] text-xs font-semibold">
                  {savingAgent ? 'Hiring...' : 'Hire AI Agent'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Facebook Page Post Picker Modal (Aria Blog Writer) */}
      <FacebookPostPickerModal
        isOpen={fbPickerOpen}
        onClose={() => setFbPickerOpen(false)}
        onRunCreated={(run, publishedSlug, syndicated) => {
          setActiveRun(run);
          if (run.output_json && typeof run.output_json === 'object' && 'content' in run.output_json) {
            setEditableDraft(run.output_json as BlogDraftOutputDTO);
          }
          setRuns((prev) => [run, ...prev.filter((r) => r.id !== run.id)]);
          refreshAgents();
          if (publishedSlug) {
            notifySuccess(
              `Facebook post converted & published at /blog/${publishedSlug}${syndicated ? ' · Syndicated to Pinterest / Social!' : '!'}`
            );
          } else {
            notifySuccess('Facebook post drafted by Aria — review and click Approve & Publish when ready!');
          }
        }}
      />

      {/* Google Trends Research & Knowledge Base Modal */}
      <GoogleTrendsBriefModal
        isOpen={trendsModalOpen}
        agentId={selectedAgent?.id || ''}
        onClose={() => setTrendsModalOpen(false)}
        onKnowledgeSaved={(msg) => {
          notifySuccess(msg);
          if (selectedAgent) {
            getAgentWorkspaceDataAction(selectedAgent.id).then((res) => {
              if (res.success) setKnowledge(res.knowledge);
            });
          }
        }}
        onApplyBrief={async (selectedBrief, autoRun) => {
          setBrief(selectedBrief);
          if (!autoRun || !selectedAgent) {
            notifySuccess('Loaded Google Trends brief into Aria’s form — tweak or click Generate Draft!');
            return;
          }
          setGenerating(true);
          setErrorBanner(null);
          try {
            const res = await runBlogWriterDraftAction(selectedAgent.id, selectedBrief);
            if (!res.success || !res.run) {
              setErrorBanner(res.error || 'Failed to generate trend-based blog draft.');
              return;
            }
            setActiveRun(res.run);
            if (res.run.output_json && typeof res.run.output_json === 'object' && 'content' in res.run.output_json) {
              setEditableDraft(res.run.output_json as BlogDraftOutputDTO);
            }
            setRuns((prev) => [res.run!, ...prev.filter((r) => r.id !== res.run!.id)]);
            refreshAgents();
            notifySuccess('Aria drafted your Google Trends article — review and click Approve & Publish!');
          } finally {
            setGenerating(false);
          }
        }}
      />

      {/* Traveller AI Prompts & Real Questions Radar Modal */}
      <TravellerPromptsBriefModal
        isOpen={travellerPromptsModalOpen}
        agentId={selectedAgent?.id || ''}
        onClose={() => setTravellerPromptsModalOpen(false)}
        onKnowledgeSaved={(msg) => {
          notifySuccess(msg);
          if (selectedAgent) {
            getAgentWorkspaceDataAction(selectedAgent.id).then((res) => {
              if (res.success) setKnowledge(res.knowledge);
            });
          }
        }}
        onApplyBrief={async (selectedBrief, autoRun) => {
          setBrief(selectedBrief);
          if (!autoRun || !selectedAgent) {
            notifySuccess('Loaded Traveller Prompt brief into Aria’s form — tweak or click Generate Draft!');
            return;
          }
          setGenerating(true);
          setErrorBanner(null);
          try {
            const res = await runBlogWriterDraftAction(selectedAgent.id, selectedBrief);
            if (!res.success || !res.run) {
              setErrorBanner(res.error || 'Failed to generate traveller-prompt blog draft.');
              return;
            }
            setActiveRun(res.run);
            if (res.run.output_json && typeof res.run.output_json === 'object' && 'content' in res.run.output_json) {
              setEditableDraft(res.run.output_json as BlogDraftOutputDTO);
            }
            setRuns((prev) => [res.run!, ...prev.filter((r) => r.id !== res.run!.id)]);
            refreshAgents();
            notifySuccess('Aria drafted your Traveller AI Prompt article — review and click Approve & Publish!');
          } finally {
            setGenerating(false);
          }
        }}
      />
      {/* Blog Media Library Modal (Upload & Auto-Pick Unused Photos for Aria) */}
      <BlogMediaLibraryModal
        isOpen={mediaLibraryOpen}
        onClose={() => {
          setMediaLibraryOpen(false);
          loadBlogLibraryImages();
        }}
        onSelectForBrief={(imageUrl, title) => {
          setBrief((prev) => ({ ...prev, heroImage: imageUrl }));
          if (editableDraft) {
            setEditableDraft((prev) => (prev ? { ...prev, image: imageUrl } : prev));
            notifySuccess(`Assigned "${title}" as the cover image for this blog draft.`);
          } else {
            notifySuccess(`Selected "${title}" as the cover image for this brief.`);
          }
          loadBlogLibraryImages();
        }}
        onInsertInline={
          editableDraft
            ? (imageUrl, title) => {
                const safeAlt = (title || 'Nilathra Collection Sri Lanka').replace(/[\[\]]/g, '').trim();
                insertMarkdownIntoDraft(`![${safeAlt}](${imageUrl})`);
                notifySuccess(`Inserted "${title}" into the article body! Switch to Preview to view it.`);
                loadBlogLibraryImages();
              }
            : undefined
        }
      />
    </div>
  );
}
