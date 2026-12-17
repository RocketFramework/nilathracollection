'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import WhatsAppMessageBody from '@/components/whatsapp/WhatsAppMessageBody';
import Link from 'next/link';
import {
  Mail,
  RefreshCw,
  Send,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  ExternalLink,
  Save,
  Loader2,
  ShieldCheck,
  User,
  Building2,
  Inbox,
  Clock,
  Wand2,
  ListChecks,
  Plus,
  MessageCircle,
} from 'lucide-react';
import { AiAgentDTO } from '@/dtos/ai-workforce.dto';
import { SpocEmailDraftDTO, SpocProposedTaskDTO, SpocTourOptionDTO } from '@/dtos/concierge-spoc.dto';
import { TaskUserOptionDTO } from '@/dtos/task.dto';
import { SpocDraftStatus } from '@/types/ai-workforce.type';
import { TaskPriority } from '@/types/types';
import {
  getSpocInboxWorkspaceAction,
  scanSpocInboxAction,
  saveSpocDraftEditsAction,
  redraftSpocEmailAction,
  approveAndSendSpocDraftAction,
  rejectSpocDraftAction,
  createTasksFromSpocDraftAction,
} from '@/actions/concierge-spoc.actions';

interface Props {
  agent: AiAgentDTO;
  onNotifySuccess: (msg: string) => void;
  onNotifyError: (msg: string) => void;
}

const CATEGORY_BADGES: Record<string, { label: string; cls: string }> = {
  tourist: { label: 'Tourist / Guest', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  supplier: { label: 'Hotel / Supplier', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  inquiry: { label: 'New Inquiry', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  noise: { label: 'Noise / Auto', cls: 'bg-neutral-100 text-neutral-500 border-neutral-200' },
};

const URGENCY_BADGES: Record<string, string> = {
  urgent: 'bg-rose-600 text-white',
  high: 'bg-orange-500 text-white',
  normal: 'bg-neutral-100 text-neutral-600',
  low: 'bg-neutral-50 text-neutral-400',
};

const STATUS_TABS: Array<{ key: SpocDraftStatus | 'all'; label: string }> = [
  { key: 'pending_approval', label: 'Pending Approval' },
  { key: 'approved_sent', label: 'Approved & Sent' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'ignored', label: 'Ignored' },
  { key: 'all', label: 'All' },
];

function formatReceivedDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatFullReceivedDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ConciergeSpocStudioPanel({
  agent,
  onNotifySuccess,
  onNotifyError,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<SpocDraftStatus | 'all'>('pending_approval');
  const [channelFilter, setChannelFilter] = useState<'all' | 'email' | 'whatsapp'>('all');
  const [drafts, setDrafts] = useState<SpocEmailDraftDTO[]>([]);
  const [tours, setTours] = useState<SpocTourOptionDTO[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<TaskUserOptionDTO[]>([]);
  const [actorInfo, setActorInfo] = useState<{ userId: string; displayName: string; isAdmin: boolean } | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(true);
  const [scanning, setScanning] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [redrafting, setRedrafting] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);
  const [rejecting, setRejecting] = useState<boolean>(false);
  const [creatingTaskId, setCreatingTaskId] = useState<string | null>(null);

  // Editable task rows for the currently selected email draft
  const [taskDrafts, setTaskDrafts] = useState<
    Array<SpocProposedTaskDTO & { selected: boolean; assigneeId: string }>
  >([]);
  const [isAddingCustomTask, setIsAddingCustomTask] = useState<boolean>(false);
  const [customTaskTitle, setCustomTaskTitle] = useState<string>('');
  const [customTaskAssignee, setCustomTaskAssignee] = useState<string>('');
  const [customTaskPriority, setCustomTaskPriority] = useState<TaskPriority>('medium');
  const [customTaskDue, setCustomTaskDue] = useState<string>(
    new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0]
  );

  // Editable draft form state
  const [draftFromAlias, setDraftFromAlias] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const [draftCc, setDraftCc] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBodyText, setDraftBodyText] = useState('');
  const [markInboundRead, setMarkInboundRead] = useState(true);

  // Re-link tour & custom regenerate instructions
  const [relinkTourId, setRelinkTourId] = useState<string>('');
  const [redraftInstructions, setRedraftInstructions] = useState<string>('');
  const [showIncomingBody, setShowIncomingBody] = useState<boolean>(true);

  const loadWorkspace = useCallback(async (filter: SpocDraftStatus | 'all') => {
    setLoading(true);
    try {
      const res = await getSpocInboxWorkspaceAction(filter);
      if (!res.success) {
        onNotifyError(res.error || 'Failed to load SPOC inbox.');
        setDrafts([]);
      } else {
        setDrafts(res.drafts);
        setTours(res.tours);
        setAssignableUsers(res.assignableUsers || []);
        if (res.actor) {
          setActorInfo({
            userId: res.actor.userId,
            displayName: res.actor.displayName,
            isAdmin: res.actor.isAdmin,
          });
        }
        setSelectedId((prev) => {
          if (prev && res.drafts.some((d) => d.id === prev)) return prev;
          return res.drafts[0]?.id || '';
        });
      }
    } finally {
      setLoading(false);
    }
  }, [onNotifyError]);

  useEffect(() => {
    loadWorkspace(statusFilter);
  }, [statusFilter, loadWorkspace]);

  const visibleDrafts = useMemo(() => {
    if (channelFilter === 'all') return drafts;
    return drafts.filter((d) => (d.channel || 'email') === channelFilter);
  }, [drafts, channelFilter]);

  const selectedDraft = useMemo(
    () => visibleDrafts.find((d) => d.id === selectedId) || visibleDrafts[0] || null,
    [visibleDrafts, selectedId]
  );

  useEffect(() => {
    if (!selectedDraft) return;
    setDraftFromAlias(selectedDraft.draft_from_alias || selectedDraft.recipient_alias || 'concierge@nilathra.com');
    setDraftTo(selectedDraft.draft_to || selectedDraft.sender_email || '');
    // Reply-All: use saved draft_cc, or auto-populate from original cc_header for already-triaged drafts
    if (selectedDraft.draft_cc) {
      setDraftCc(selectedDraft.draft_cc);
    } else if (selectedDraft.channel !== 'whatsapp' && selectedDraft.cc_header) {
      const excluded = new Set(
        [
          (selectedDraft.sender_email || '').toLowerCase(),
          (selectedDraft.recipient_alias || '').toLowerCase(),
          'champikanirosh@gmail.com',
        ].filter(Boolean)
      );
      const parsedCc = selectedDraft.cc_header
        .split(/[;\n]|,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
        .map((p) => {
          const m = p.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/) || p.match(/([^<>\s,;"']+@[^<>\s,;"']+)/);
          return m ? m[1].trim().toLowerCase() : '';
        })
        .filter((addr) => addr && !excluded.has(addr));
      setDraftCc(Array.from(new Set(parsedCc)).join(', '));
    } else {
      setDraftCc('');
    }
    setDraftSubject(selectedDraft.draft_subject || '');
    setDraftBodyText(selectedDraft.draft_body_text || '');
    setRelinkTourId(selectedDraft.matched_tour_id || '');
    setRedraftInstructions('');
    setIsAddingCustomTask(false);

    const firstFinance = assignableUsers.find((u) => (u.role || '').toLowerCase().includes('finance'));
    const defaultUser = assignableUsers[0]?.id || '';

    setTaskDrafts(
      (selectedDraft.proposed_tasks || []).map((pt) => {
        const resolvedAssignee =
          pt.recommended_assignee_id ||
          (pt.target_team === 'finance' ? firstFinance?.id : selectedDraft.assigned_spoc_id) ||
          defaultUser;
        return {
          ...pt,
          assigneeId: resolvedAssignee,
          selected: !pt.created_task_id,
        };
      })
    );
    setCustomTaskAssignee(selectedDraft.assigned_spoc_id || defaultUser);
  }, [selectedDraft, assignableUsers]);

  const handleScanInbox = async (unreadOnly: boolean) => {
    setScanning(true);
    try {
      const res = await scanSpocInboxAction({ maxResults: 12, unreadOnly });
      if (!res.success || !res.result) {
        onNotifyError(res.error || 'Inbox scan failed.');
        return;
      }
      const r = res.result;
      const summaryParts = [
        `Scanned ${r.scannedCount} inbound email(s)`,
        `${r.newlyDraftedCount} new reply draft(s) queued`,
      ];
      if (r.ignoredNoiseCount > 0) summaryParts.push(`${r.ignoredNoiseCount} noise ignored`);
      if (r.skippedAlreadyProcessedCount > 0) summaryParts.push(`${r.skippedAlreadyProcessedCount} already triaged`);
      onNotifySuccess(summaryParts.join(' · '));
      if (r.errors.length > 0) {
        onNotifyError(`Some emails had errors: ${r.errors.join(' | ')}`);
      }
      await loadWorkspace(statusFilter);
    } finally {
      setScanning(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!selectedDraft) return;
    setSaving(true);
    try {
      const res = await saveSpocDraftEditsAction(selectedDraft.id, {
        draft_from_alias: draftFromAlias,
        draft_to: draftTo,
        draft_cc: draftCc,
        draft_subject: draftSubject,
        draft_body_text: draftBodyText,
      });
      if (!res.success || !res.draft) {
        onNotifyError(res.error || 'Failed to save draft.');
        return;
      }
      setDrafts((prev) => prev.map((d) => (d.id === res.draft!.id ? res.draft! : d)));
      onNotifySuccess('Draft edits saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleRedraft = async () => {
    if (!selectedDraft) return;
    setRedrafting(true);
    try {
      const res = await redraftSpocEmailAction(selectedDraft.id, {
        tourId: relinkTourId || null,
        instructions: redraftInstructions.trim() || undefined,
      });
      if (!res.success || !res.draft) {
        onNotifyError(res.error || 'Failed to regenerate draft.');
        return;
      }
      setDrafts((prev) => prev.map((d) => (d.id === res.draft!.id ? res.draft! : d)));
      setRedraftInstructions('');
      onNotifySuccess('Regenerated SPOC draft using live tour context.');
    } finally {
      setRedrafting(false);
    }
  };

  const handleCreateSingleTask = async (taskItem: SpocProposedTaskDTO & { assigneeId: string }) => {
    if (!selectedDraft) return;
    if (!taskItem.title.trim() || !taskItem.assigneeId) {
      onNotifyError('Please enter a task title and select an assignee.');
      return;
    }
    setCreatingTaskId(taskItem.id);
    try {
      const res = await createTasksFromSpocDraftAction(selectedDraft.id, [
        {
          proposedTaskId: taskItem.id,
          title: taskItem.title,
          description: taskItem.description,
          assignedTo: taskItem.assigneeId,
          priority: taskItem.priority,
          dueDate: taskItem.due_date,
          stepKey: taskItem.step_key,
          targetTeam: taskItem.target_team,
        },
      ]);
      if (!res.success || !res.draft) {
        onNotifyError(res.error || 'Failed to create task.');
        return;
      }
      setDrafts((prev) => prev.map((d) => (d.id === res.draft!.id ? res.draft! : d)));
      const createdNo = res.createdTasks?.[0]?.taskNo;
      const assigneeName = res.createdTasks?.[0]?.assignedToName || 'team member';
      onNotifySuccess(`Task${createdNo ? ` #${createdNo}` : ''} created in Task Manager and assigned to ${assigneeName}!`);
    } finally {
      setCreatingTaskId(null);
    }
  };

  const handleCreateCustomTask = async () => {
    if (!selectedDraft) return;
    if (!customTaskTitle.trim() || !customTaskAssignee) {
      onNotifyError('Please enter a task title and select an assignee.');
      return;
    }
    setCreatingTaskId('__custom__');
    try {
      const res = await createTasksFromSpocDraftAction(selectedDraft.id, [
        {
          title: customTaskTitle.trim(),
          description: customTaskTitle.trim(),
          assignedTo: customTaskAssignee,
          priority: customTaskPriority,
          dueDate: customTaskDue || null,
          stepKey: 'general',
        },
      ]);
      if (!res.success || !res.draft) {
        onNotifyError(res.error || 'Failed to create custom task.');
        return;
      }
      setDrafts((prev) => prev.map((d) => (d.id === res.draft!.id ? res.draft! : d)));
      setCustomTaskTitle('');
      setIsAddingCustomTask(false);
      const createdNo = res.createdTasks?.[0]?.taskNo;
      const assigneeName = res.createdTasks?.[0]?.assignedToName || 'team member';
      onNotifySuccess(`Task${createdNo ? ` #${createdNo}` : ''} created and assigned to ${assigneeName}!`);
    } finally {
      setCreatingTaskId(null);
    }
  };

  const handleApproveAndSend = async () => {
    if (!selectedDraft) return;
    if (!draftTo.trim() || !draftBodyText.trim()) {
      onNotifyError('Recipient email and reply body are required before sending.');
      return;
    }
    const pendingSelectedTasks = taskDrafts.filter((t) => t.selected && !t.created_task_id && t.title.trim() && t.assigneeId);
    const taskSuffix =
      pendingSelectedTasks.length > 0
        ? `\n\nThis will also create ${pendingSelectedTasks.length} selected follow-up task(s) in the Task Manager.`
        : '';

    const isWa = selectedDraft.channel === 'whatsapp';
    const confirmMsg = isWa
      ? `Approve and send this WhatsApp reply to "${draftTo}"?${taskSuffix}`
      : `Approve and send this reply from "${draftFromAlias}" to "${draftTo}" via Gmail?${taskSuffix}`;

    if (!window.confirm(confirmMsg)) {
      return;
    }
    setSending(true);
    try {
      const res = await approveAndSendSpocDraftAction(
        selectedDraft.id,
        {
          draft_from_alias: draftFromAlias,
          draft_to: draftTo,
          draft_cc: draftCc,
          draft_subject: draftSubject,
          draft_body_text: draftBodyText,
        },
        markInboundRead
      );
      if (!res.success || !res.draft) {
        onNotifyError(res.error || 'Failed to send reply.');
        return;
      }

      let createdCount = 0;
      if (pendingSelectedTasks.length > 0) {
        const taskRes = await createTasksFromSpocDraftAction(
          selectedDraft.id,
          pendingSelectedTasks.map((t) => ({
            proposedTaskId: t.id,
            title: t.title,
            description: t.description,
            assignedTo: t.assigneeId,
            priority: t.priority,
            dueDate: t.due_date,
            stepKey: t.step_key,
            targetTeam: t.target_team,
          }))
        );
        if (taskRes.success) {
          createdCount = taskRes.createdTasks?.length || 0;
        }
      }

      onNotifySuccess(
        `Reply approved and sent from ${draftFromAlias} to ${draftTo}${createdCount > 0 ? ` · ${createdCount} task(s) added to Task Manager` : ''}!`
      );
      await loadWorkspace(statusFilter);
    } finally {
      setSending(false);
    }
  };

  const handleReject = async () => {
    if (!selectedDraft) return;
    const reason = window.prompt('Optional reason for rejecting / dismissing this draft:') ?? undefined;
    setRejecting(true);
    try {
      const res = await rejectSpocDraftAction(selectedDraft.id, reason);
      if (!res.success) {
        onNotifyError(res.error || 'Failed to reject draft.');
        return;
      }
      onNotifySuccess('Draft dismissed and will not be sent.');
      await loadWorkspace(statusFilter);
    } finally {
      setRejecting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Studio Header & Scan Controls */}
      <div className="rounded-2xl border border-[#E5E0D8] bg-[#FAF8F4] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0F2421] text-[#E8C868] text-[10px] font-bold uppercase tracking-wider">
              <ShieldCheck size={12} /> Human Approval Gate Active
            </span>
            <span className="text-[11px] font-semibold text-neutral-500">
              Model: <span className="font-mono text-neutral-800">{agent.model_provider}/{agent.model_name}</span>
            </span>
            {actorInfo && (
              <span className="text-[11px] text-neutral-500">
                · Signed in as <strong className="text-neutral-800">{actorInfo.displayName}</strong> ({actorInfo.isAdmin ? 'Admin — All Tours' : 'Tour SPOC — Assigned Tours'})
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-600">
            Scans unreplied emails sent directly to <span className="font-mono">@nilathra.com</span> (ignoring CC-only and already-replied threads), matches each to the live tour &amp; procurement state, and drafts replies with a strict Tourist vs. Supplier confidentiality firewall.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={scanning}
            onClick={() => handleScanInbox(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-800/30 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold transition-colors disabled:opacity-50"
          >
            {scanning ? <Loader2 size={14} className="animate-spin" /> : <Inbox size={14} />}
            Scan Unread
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={() => handleScanInbox(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
          >
            {scanning ? <Loader2 size={14} className="animate-spin text-[#E8C868]" /> : <RefreshCw size={14} className="text-[#E8C868]" />}
            {scanning ? 'Triaging Inbox...' : 'Scan Recent Inbox'}
          </button>
        </div>
      </div>

      {/* Status & Channel Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === tab.key
                  ? 'bg-[#0F2421] text-white shadow-sm'
                  : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-xl">
          {([
            { key: 'all', label: 'All Channels' },
            { key: 'email', label: 'Email' },
            { key: 'whatsapp', label: 'WhatsApp' },
          ] as const).map((ch) => (
            <button
              key={ch.key}
              type="button"
              onClick={() => setChannelFilter(ch.key)}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1 ${
                channelFilter === ch.key
                  ? ch.key === 'whatsapp'
                    ? 'bg-green-600 text-white shadow-xs'
                    : 'bg-white text-[#0F2421] shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {ch.key === 'whatsapp' && <MessageCircle size={12} />}
              {ch.key === 'email' && <Mail size={12} />}
              {ch.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split-Pane Workspace */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center text-neutral-500 gap-2">
          <Loader2 size={24} className="animate-spin text-emerald-800" />
          <span className="text-xs font-semibold">Loading Concierge SPOC Approval Queue...</span>
        </div>
      ) : visibleDrafts.length === 0 ? (
        <div className="py-14 px-6 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 text-center space-y-2">
          <Mail size={28} className="mx-auto text-neutral-300" />
          <p className="text-sm font-bold text-neutral-700">No messages in this queue</p>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            Click <strong>Scan Recent Inbox</strong> to pull inbound <span className="font-mono">@nilathra.com</span> emails, or connect your Meta WhatsApp webhook to <span className="font-mono">/api/webhooks/whatsapp</span> for real-time WhatsApp triage.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Pane: Triage Queue */}
          <div className="xl:col-span-4 space-y-2.5 max-h-[760px] overflow-y-auto pr-1">
            {visibleDrafts.map((d) => {
              const isSelected = d.id === selectedDraft?.id;
              const isWa = d.channel === 'whatsapp';
              const cat = CATEGORY_BADGES[d.sender_category] || CATEGORY_BADGES.inquiry;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedId(d.id)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition-all space-y-2 ${
                    isSelected
                      ? 'bg-white border-emerald-700 ring-2 ring-emerald-700/15 shadow-sm'
                      : 'bg-white border-neutral-200 hover:border-neutral-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-extrabold uppercase ${
                          isWa
                            ? 'bg-green-50 text-green-700 border-green-200'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        }`}
                      >
                        {isWa ? <MessageCircle size={9} /> : <Mail size={9} />}
                        {isWa ? 'WhatsApp' : 'Email'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full border text-[9px] font-bold uppercase ${cat.cls}`}>
                        {cat.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(d.urgency === 'urgent' || d.urgency === 'high') && (
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${URGENCY_BADGES[d.urgency]}`}>
                          {d.urgency}
                        </span>
                      )}
                      <span
                        title={formatFullReceivedDateTime(d.received_at)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-neutral-100 text-neutral-700 text-[10px] font-semibold font-mono shrink-0"
                      >
                        <Clock size={10} className="text-neutral-500" />
                        {formatReceivedDateTime(d.received_at)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-neutral-900 truncate">
                      {d.sender_name || d.sender_email}
                    </div>
                    <div className="text-[11px] font-semibold text-neutral-700 truncate mt-0.5">
                      {d.subject}
                    </div>
                  </div>

                  {d.detected_intent && (
                    <div className="text-[10px] text-emerald-800 bg-emerald-50/70 border border-emerald-100 rounded-lg px-2 py-1 truncate font-medium">
                      Intent: {d.detected_intent}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 text-[10px] text-neutral-500 pt-1 border-t border-neutral-100">
                    <span className="truncate">
                      {d.matched_tour_label ? `Tour: ${d.matched_tour_label}` : 'Unmatched / General Inquiry'}
                    </span>
                    {d.risk_flags.length > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-amber-700 font-bold shrink-0">
                        <AlertTriangle size={11} /> {d.risk_flags.length}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Pane: Selected Email Review & Approval Composer */}
          {selectedDraft && (
            <div className="xl:col-span-8 space-y-4">
              {/* Audit Banner if already Sent or Rejected */}
              {selectedDraft.status === 'approved_sent' && (
                <div className="px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-xs text-emerald-900">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 size={16} className="text-emerald-700 shrink-0" />
                    <span>
                      Approved &amp; sent by <strong>{selectedDraft.approved_by_name || 'Team'}</strong> on{' '}
                      {selectedDraft.approved_at ? new Date(selectedDraft.approved_at).toLocaleString() : '—'} from{' '}
                      <span className="font-mono">{selectedDraft.draft_from_alias}</span>
                    </span>
                  </div>
                </div>
              )}

              {selectedDraft.status === 'rejected' && (
                <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs text-rose-800 font-semibold">
                  <XCircle size={16} className="shrink-0" />
                  <span>
                    Dismissed by <strong>{selectedDraft.approved_by_name || 'Team'}</strong>
                    {selectedDraft.rejection_reason ? ` — Reason: ${selectedDraft.rejection_reason}` : ''}
                  </span>
                </div>
              )}

              {/* 1. Tour Match & SPOC Routing Card */}
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {selectedDraft.sender_category === 'supplier' ? (
                      <Building2 size={16} className="text-amber-700" />
                    ) : (
                      <User size={16} className="text-emerald-800" />
                    )}
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-neutral-800">
                      Tour Context &amp; SPOC Assignment
                    </h4>
                    <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[10px] font-bold">
                      {selectedDraft.match_confidence}% Match
                    </span>
                  </div>
                  {selectedDraft.matched_tour_id && (
                    <Link
                      href={`/admin-new?tourId=${selectedDraft.matched_tour_id}&track=basic&step=ai-builder`}
                      target="_blank"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-[11px] font-bold"
                    >
                      Open Tour in AI Builder <ExternalLink size={12} />
                    </Link>
                  )}
                </div>

                {selectedDraft.match_reasoning && (
                  <p className="text-xs text-neutral-600">{selectedDraft.match_reasoning}</p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end pt-1">
                  <div className="md:col-span-8">
                    <label className="text-[10px] font-bold text-neutral-500 uppercase block mb-1">
                      Linked Active Tour (re-assign if needed)
                    </label>
                    <select
                      value={relinkTourId}
                      onChange={(e) => setRelinkTourId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
                    >
                      <option value="">-- No linked tour (General Inquiry) --</option>
                      {tours.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label} {t.assigned_spoc_name ? `· SPOC: ${t.assigned_spoc_name}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-4">
                    <div className="text-[10px] font-bold text-neutral-500 uppercase mb-1">Assigned Tour SPOC</div>
                    <div className="px-3 py-2 rounded-xl bg-neutral-50 border border-neutral-200 text-xs font-semibold text-neutral-800 truncate">
                      {selectedDraft.assigned_spoc_name || 'Unassigned (Any Admin/Agent)'}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. SPOC Executive Briefing & Risk Flags */}
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles size={15} className="text-amber-700" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                    Rohan&apos;s SPOC Briefing
                  </h4>
                </div>
                {selectedDraft.spoc_briefing_notes && (
                  <p className="text-xs text-neutral-800 leading-relaxed">{selectedDraft.spoc_briefing_notes}</p>
                )}

                {selectedDraft.risk_flags.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700 flex items-center gap-1">
                      <AlertTriangle size={12} /> Verify Before Approving
                    </div>
                    <ul className="space-y-1">
                      {selectedDraft.risk_flags.map((flag, i) => (
                        <li
                          key={i}
                          className="text-xs text-rose-900 bg-rose-50 border border-rose-200/80 rounded-lg px-2.5 py-1.5"
                        >
                          {flag}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Interactive Triggered Follow-Up Tasks -> Nilathra Task Manager */}
                <div className="space-y-2.5 pt-2 border-t border-amber-200/70">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                      <ListChecks size={13} /> Follow-Up Tasks for Team ({taskDrafts.length})
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href="/admin/tasks"
                        target="_blank"
                        className="text-[10px] font-bold text-neutral-500 hover:text-emerald-800 inline-flex items-center gap-1"
                      >
                        Open Task Manager <ExternalLink size={10} />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setIsAddingCustomTask((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-800/30 text-emerald-900 hover:bg-emerald-50 text-[10px] font-bold"
                      >
                        <Plus size={11} /> Add Task
                      </button>
                    </div>
                  </div>

                  {taskDrafts.length === 0 && !isAddingCustomTask && (
                    <p className="text-[11px] text-neutral-500 italic">
                      No follow-up tasks proposed by Rohan for this email. Click <strong>Add Task</strong> if you want to assign one to Finance or an agent.
                    </p>
                  )}

                  {taskDrafts.map((task, idx) => {
                    const isCreated = Boolean(task.created_task_id);
                    const teamColor =
                      task.target_team === 'finance'
                        ? 'bg-purple-50 text-purple-800 border-purple-200'
                        : task.target_team === 'admin'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200';
                    return (
                      <div
                        key={task.id}
                        className={`rounded-xl border p-3 space-y-2 ${
                          isCreated ? 'bg-emerald-50/60 border-emerald-200' : 'bg-white border-neutral-200'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          {!isCreated ? (
                            <input
                              type="checkbox"
                              checked={task.selected}
                              onChange={(e) =>
                                setTaskDrafts((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, selected: e.target.checked } : row))
                                )
                              }
                              title="Auto-create this task when approving reply"
                              className="mt-1 rounded border-neutral-300 text-emerald-800"
                            />
                          ) : (
                            <CheckCircle2 size={15} className="text-emerald-700 mt-0.5 shrink-0" />
                          )}
                          <div className="flex-1 space-y-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`px-2 py-0.5 rounded-full border text-[9px] font-bold uppercase ${teamColor}`}>
                                {task.target_team}
                              </span>
                              {isCreated ? (
                                <span className="text-xs font-bold text-emerald-900">
                                  Task #{task.created_task_no} Created → {task.recommended_assignee_name || 'Assigned'}
                                </span>
                              ) : (
                                <input
                                  type="text"
                                  value={task.title}
                                  onChange={(e) =>
                                    setTaskDrafts((prev) =>
                                      prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                                    )
                                  }
                                  className="flex-1 min-w-[200px] px-2.5 py-1 rounded-lg border border-neutral-200 text-xs font-semibold text-neutral-800"
                                />
                              )}
                            </div>

                            {!isCreated ? (
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                <select
                                  value={task.assigneeId}
                                  onChange={(e) =>
                                    setTaskDrafts((prev) =>
                                      prev.map((row, i) => (i === idx ? { ...row, assigneeId: e.target.value } : row))
                                    )
                                  }
                                  className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-neutral-200 text-[11px] bg-white"
                                >
                                  <option value="">-- Select Assignee --</option>
                                  {assignableUsers.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.name}{u.role ? ` (${u.role})` : ''}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={task.priority}
                                  onChange={(e) =>
                                    setTaskDrafts((prev) =>
                                      prev.map((row, i) =>
                                        i === idx ? { ...row, priority: e.target.value as TaskPriority } : row
                                      )
                                    )
                                  }
                                  className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-neutral-200 text-[11px] bg-white"
                                >
                                  <option value="low">Low</option>
                                  <option value="medium">Medium</option>
                                  <option value="high">High</option>
                                  <option value="urgent">Urgent</option>
                                </select>
                                <input
                                  type="date"
                                  value={task.due_date || ''}
                                  onChange={(e) =>
                                    setTaskDrafts((prev) =>
                                      prev.map((row, i) => (i === idx ? { ...row, due_date: e.target.value } : row))
                                    )
                                  }
                                  className="sm:col-span-3 px-2 py-1.5 rounded-lg border border-neutral-200 text-[11px] bg-white"
                                />
                                <button
                                  type="button"
                                  disabled={creatingTaskId === task.id}
                                  onClick={() => handleCreateSingleTask(task)}
                                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-[10px] font-bold disabled:opacity-50"
                                >
                                  {creatingTaskId === task.id ? '...' : 'Create Now'}
                                </button>
                              </div>
                            ) : (
                              <p className="text-[11px] text-emerald-800">{task.title}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Quick Add Custom Task Row */}
                  {isAddingCustomTask && (
                    <div className="rounded-xl border border-emerald-300 bg-white p-3 space-y-2">
                      <input
                        type="text"
                        value={customTaskTitle}
                        onChange={(e) => setCustomTaskTitle(e.target.value)}
                        placeholder="Task title (e.g., 'Verify wire transfer receipt for Day 4 upgrade')..."
                        className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 text-xs"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <select
                          value={customTaskAssignee}
                          onChange={(e) => setCustomTaskAssignee(e.target.value)}
                          className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-neutral-200 text-[11px] bg-white"
                        >
                          <option value="">-- Assign to Finance / Agent / Admin --</option>
                          {assignableUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}{u.role ? ` (${u.role})` : ''}
                            </option>
                          ))}
                        </select>
                        <select
                          value={customTaskPriority}
                          onChange={(e) => setCustomTaskPriority(e.target.value as TaskPriority)}
                          className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-neutral-200 text-[11px] bg-white"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="urgent">Urgent</option>
                        </select>
                        <input
                          type="date"
                          value={customTaskDue}
                          onChange={(e) => setCustomTaskDue(e.target.value)}
                          className="sm:col-span-3 px-2 py-1.5 rounded-lg border border-neutral-200 text-[11px] bg-white"
                        />
                        <button
                          type="button"
                          disabled={creatingTaskId === '__custom__'}
                          onClick={handleCreateCustomTask}
                          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-[#0F2421] hover:bg-[#173631] text-white text-[10px] font-bold disabled:opacity-50"
                        >
                          {creatingTaskId === '__custom__' ? '...' : 'Add Task'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Incoming Message View */}
              <div className="rounded-2xl border border-neutral-200 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowIncomingBody((v) => !v)}
                  className="w-full px-4 py-3 bg-neutral-50 border-b border-neutral-100 flex items-center justify-between text-left"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-neutral-800 flex-wrap">
                    {selectedDraft.channel === 'whatsapp' ? (
                      <MessageCircle size={14} className="text-green-600" />
                    ) : (
                      <Mail size={14} className="text-neutral-500" />
                    )}
                    <span>
                      Incoming {selectedDraft.channel === 'whatsapp' ? 'WhatsApp Message' : 'Email'} from{' '}
                      {selectedDraft.sender_name || selectedDraft.sender_phone || selectedDraft.sender_email}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-neutral-200 text-[10px] font-semibold font-mono text-neutral-700">
                      <Clock size={10} className="text-amber-600" />
                      {formatFullReceivedDateTime(selectedDraft.received_at)}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-800">
                    {showIncomingBody ? 'Hide' : 'Show'}
                  </span>
                </button>
                {showIncomingBody && (
                  <div className="p-4 space-y-2 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-neutral-500 pb-2 border-b border-neutral-100">
                      {selectedDraft.channel === 'whatsapp' ? (
                        <>
                          <div><strong>WhatsApp Number:</strong> <span className="font-mono text-neutral-800">{selectedDraft.sender_phone || selectedDraft.sender_email}</span></div>
                          <div><strong>Received:</strong> <span className="font-mono text-neutral-800 font-semibold">{formatFullReceivedDateTime(selectedDraft.received_at)}</span></div>
                        </>
                      ) : (
                        <>
                          <div><strong>From:</strong> {selectedDraft.sender_name ? `${selectedDraft.sender_name} <${selectedDraft.sender_email}>` : selectedDraft.sender_email}</div>
                          <div><strong>Received To:</strong> <span className="font-mono text-neutral-700">{selectedDraft.recipient_alias}</span></div>
                          <div><strong>Received At:</strong> <span className="font-mono text-neutral-800 font-semibold">{formatFullReceivedDateTime(selectedDraft.received_at)}</span></div>
                          {selectedDraft.cc_header && (
                            <div className="sm:col-span-2"><strong>Original CC:</strong> <span className="font-mono text-neutral-700 break-all">{selectedDraft.cc_header}</span></div>
                          )}
                          <div className="sm:col-span-2"><strong>Subject:</strong> <span className="text-neutral-800 font-semibold">{selectedDraft.subject}</span></div>
                        </>
                      )}
                    </div>
                    <div className="max-h-96 overflow-y-auto bg-neutral-50/60 p-3 rounded-xl border border-neutral-100">
                      <WhatsAppMessageBody
                        text={selectedDraft.incoming_body_text || selectedDraft.incoming_snippet}
                        textClassName="whitespace-pre-wrap font-sans text-xs text-neutral-700 leading-relaxed"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Drafted Reply Composer + Regenerate + Approval Gate */}
              <div className={`rounded-2xl border bg-white p-5 shadow-sm space-y-4 ${selectedDraft.channel === 'whatsapp' ? 'border-green-600/30' : 'border-emerald-800/25'}`}>
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-neutral-100 pb-3">
                  <div className="flex items-center gap-2">
                    {selectedDraft.channel === 'whatsapp' ? (
                      <MessageCircle size={15} className="text-green-600" />
                    ) : (
                      <Send size={15} className="text-emerald-800" />
                    )}
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-neutral-900">
                      {selectedDraft.channel === 'whatsapp'
                        ? 'Drafted WhatsApp Reply (Meta Cloud API)'
                        : 'Drafted Reply (Gmail Send-As)'}
                    </h4>
                  </div>
                  <span className="text-[10px] text-neutral-400 font-mono flex items-center gap-1">
                    <Clock size={11} /> Cost: ${selectedDraft.estimated_cost_usd.toFixed(4)}
                  </span>
                </div>

                {selectedDraft.channel === 'whatsapp' ? (
                  <div>
                    <label className="text-[10px] font-bold text-neutral-500 uppercase block mb-1">
                      To WhatsApp Number
                    </label>
                    <input
                      type="text"
                      value={draftTo}
                      onChange={(e) => setDraftTo(e.target.value)}
                      disabled={selectedDraft.status === 'approved_sent'}
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono bg-white disabled:bg-neutral-50"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-neutral-500 uppercase block mb-1">
                        From (Verified Gmail Send-As Alias)
                      </label>
                      <input
                        type="text"
                        value={draftFromAlias}
                        onChange={(e) => setDraftFromAlias(e.target.value)}
                        disabled={selectedDraft.status === 'approved_sent'}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono bg-white disabled:bg-neutral-50"
                        placeholder="concierge@nilathra.com"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-neutral-500 uppercase block mb-1">
                        To
                      </label>
                      <input
                        type="text"
                        value={draftTo}
                        onChange={(e) => setDraftTo(e.target.value)}
                        disabled={selectedDraft.status === 'approved_sent'}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono bg-white disabled:bg-neutral-50"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-neutral-500 uppercase block mb-1">
                        CC (Optional)
                      </label>
                      <input
                        type="text"
                        value={draftCc}
                        onChange={(e) => setDraftCc(e.target.value)}
                        disabled={selectedDraft.status === 'approved_sent'}
                        placeholder="Optional CC addresses"
                        className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono bg-white disabled:bg-neutral-50"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-neutral-500 uppercase block mb-1">
                        Reply Subject
                      </label>
                      <input
                        type="text"
                        value={draftSubject}
                        onChange={(e) => setDraftSubject(e.target.value)}
                        disabled={selectedDraft.status === 'approved_sent'}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-semibold bg-white disabled:bg-neutral-50"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-bold text-neutral-500 uppercase block mb-1">
                    {selectedDraft.channel === 'whatsapp' ? 'WhatsApp Reply Message (Editable before approval)' : 'Reply Message Body (Editable before approval)'}
                  </label>
                  <textarea
                    rows={selectedDraft.channel === 'whatsapp' ? 6 : 10}
                    value={draftBodyText}
                    onChange={(e) => setDraftBodyText(e.target.value)}
                    disabled={selectedDraft.status === 'approved_sent'}
                    className="w-full px-3.5 py-3 rounded-xl border border-neutral-200 text-xs leading-relaxed bg-white focus:outline-none focus:border-emerald-800 disabled:bg-neutral-50"
                  />
                </div>

                {/* Regenerate with Custom Instructions */}
                {selectedDraft.status !== 'approved_sent' && (
                  <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={redraftInstructions}
                      onChange={(e) => setRedraftInstructions(e.target.value)}
                      placeholder="Give Rohan instructions to revise (e.g., 'Offer helicopter transfer and ask for flight number')..."
                      className="flex-1 px-3 py-2 rounded-lg border border-neutral-200 bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={redrafting}
                      onClick={handleRedraft}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-900 text-white text-xs font-bold shrink-0 disabled:opacity-50"
                    >
                      {redrafting ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                      {redrafting ? 'Re-drafting...' : 'Re-draft with Context'}
                    </button>
                  </div>
                )}

                {/* Approval Footer */}
                {selectedDraft.status !== 'approved_sent' && (
                  <div className="pt-3 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-neutral-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={markInboundRead}
                        onChange={(e) => setMarkInboundRead(e.target.checked)}
                        className="rounded border-neutral-300 text-emerald-800"
                      />
                      <span>
                        {selectedDraft.channel === 'whatsapp'
                          ? 'Send WhatsApp read receipt (blue ticks) after sending'
                          : 'Mark original Gmail email as read after sending'}
                      </span>
                    </label>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        disabled={rejecting}
                        onClick={handleReject}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold disabled:opacity-50"
                      >
                        <XCircle size={14} />
                        {rejecting ? 'Dismissing...' : 'Reject'}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleSaveEdits}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-50 text-xs font-bold disabled:opacity-50"
                      >
                        <Save size={14} />
                        {saving ? 'Saving...' : 'Save Draft'}
                      </button>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={handleApproveAndSend}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm disabled:opacity-50 ${
                          selectedDraft.channel === 'whatsapp'
                            ? 'bg-green-600 hover:bg-green-700'
                            : 'bg-[#0F2421] hover:bg-[#173631]'
                        }`}
                      >
                        {sending ? (
                          <Loader2 size={14} className="animate-spin text-[#E8C868]" />
                        ) : selectedDraft.channel === 'whatsapp' ? (
                          <MessageCircle size={14} />
                        ) : (
                          <Send size={14} className="text-[#E8C868]" />
                        )}
                        {sending
                          ? selectedDraft.channel === 'whatsapp'
                            ? 'Sending WhatsApp...'
                            : 'Sending via Gmail...'
                          : selectedDraft.channel === 'whatsapp'
                            ? 'Approve & Send on WhatsApp'
                            : 'Approve & Send Reply'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
