'use client';

import React, { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Eye, EyeOff, Flag, Loader2, RotateCcw, X } from 'lucide-react';
import type {
    TourWorkflowAlertDismissalDTO,
    WorkflowAlertResultDTO,
} from '@/dtos/workflow-alert.dto';

interface StepWorkflowAlertsBannerProps {
    tourId: string | null;
    activeAlerts: WorkflowAlertResultDTO[];
    dismissedAlerts: Array<{
        alert: WorkflowAlertResultDTO;
        dismissal: TourWorkflowAlertDismissalDTO;
    }>;
    onDismiss: (ruleKey: string, reason: string) => Promise<void>;
    onRestore: (ruleKey: string) => Promise<void>;
    disabled?: boolean;
}

export default function StepWorkflowAlertsBanner({
    tourId,
    activeAlerts,
    dismissedAlerts,
    onDismiss,
    onRestore,
    disabled = false,
}: StepWorkflowAlertsBannerProps) {
    const [isExpanded, setIsExpanded] = useState<boolean>(false);
    const [dismissingKey, setDismissingKey] = useState<string | null>(null);
    const [reasonDraft, setReasonDraft] = useState<string>('');
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [showDismissed, setShowDismissed] = useState<boolean>(false);

    if (activeAlerts.length === 0 && dismissedAlerts.length === 0) {
        return null;
    }

    const hasUrgent = activeAlerts.some((a) => a.severity === 'urgent');
    const hasRefund = activeAlerts.some((a) => a.severity === 'refund');

    const toggleBarClass = activeAlerts.length === 0
        ? 'bg-white/80 border-neutral-200 text-neutral-600 hover:bg-neutral-50'
        : hasUrgent
            ? 'bg-red-50/80 border-red-200 text-red-800 hover:bg-red-50'
            : hasRefund
                ? 'bg-indigo-50/80 border-indigo-200 text-indigo-800 hover:bg-indigo-50'
                : 'bg-amber-50/80 border-amber-200 text-amber-900 hover:bg-amber-50';

    const badgeClass = activeAlerts.length === 0
        ? 'bg-neutral-100 text-neutral-600 border-neutral-200'
        : hasUrgent
            ? 'bg-red-100 text-red-700 border-red-200'
            : hasRefund
                ? 'bg-indigo-100 text-indigo-700 border-indigo-200'
                : 'bg-amber-100 text-amber-800 border-amber-200';

    const handleConfirmDismiss = async (ruleKey: string) => {
        if (!tourId) return;
        setBusyKey(ruleKey);
        try {
            await onDismiss(ruleKey, reasonDraft.trim());
            setDismissingKey(null);
            setReasonDraft('');
        } finally {
            setBusyKey(null);
        }
    };

    const handleRestore = async (ruleKey: string) => {
        if (!tourId) return;
        setBusyKey(ruleKey);
        try {
            await onRestore(ruleKey);
        } finally {
            setBusyKey(null);
        }
    };

    return (
        <div className="space-y-2">
            {/* Compact collapsed toggle bar */}
            <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors shadow-2xs ${toggleBarClass}`}
            >
                <span className="inline-flex items-center gap-2 min-w-0">
                    {activeAlerts.length > 0 ? (
                        hasUrgent ? (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                            <Flag className="w-3.5 h-3.5 shrink-0 fill-current" />
                        )
                    ) : (
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">
                        {activeAlerts.length > 0
                            ? `${activeAlerts.length} Notification${activeAlerts.length > 1 ? 's' : ''}`
                            : 'No Active Notifications'}
                    </span>
                    {dismissedAlerts.length > 0 && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badgeClass}`}>
                            {dismissedAlerts.length} Dismissed
                        </span>
                    )}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold opacity-80 shrink-0">
                    <span>{isExpanded ? 'Hide' : 'Expand'}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
            </button>

            {isExpanded && (
                <div className="space-y-2.5">
                    {activeAlerts.map((al) => {
                        const isUrgent = al.severity === 'urgent';
                        const isRefund = al.severity === 'refund';
                        const isConfirming = dismissingKey === al.ruleKey;
                        const isBusy = busyKey === al.ruleKey;

                        const boxClass = isUrgent
                            ? 'bg-red-50/90 border-red-200 text-red-950'
                            : isRefund
                                ? 'bg-indigo-50/90 border-indigo-200 text-indigo-950'
                                : 'bg-amber-50/90 border-amber-200 text-amber-950';

                        const iconWrapClass = isUrgent
                            ? 'bg-red-100 text-red-700 border-red-200'
                            : isRefund
                                ? 'bg-indigo-100 text-indigo-700 border-indigo-200'
                                : 'bg-amber-100 text-amber-700 border-amber-200';

                        const dismissBtnClass = isUrgent
                            ? 'border-red-200 bg-white/80 hover:bg-red-100 text-red-700'
                            : isRefund
                                ? 'border-indigo-200 bg-white/80 hover:bg-indigo-100 text-indigo-700'
                                : 'border-amber-200 bg-white/80 hover:bg-amber-100 text-amber-800';

                        return (
                            <div
                                key={al.ruleKey}
                                className={`rounded-2xl border px-4 py-3 shadow-2xs transition-all ${boxClass}`}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-2.5 min-w-0">
                                        <div className={`p-1.5 rounded-xl border shrink-0 mt-0.5 ${iconWrapClass}`}>
                                            {isUrgent ? (
                                                <AlertCircle className="w-4 h-4" />
                                            ) : (
                                                <Flag className="w-4 h-4 fill-current" />
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-xs font-extrabold tracking-tight">
                                                    {al.title}
                                                </span>
                                                {al.count != null && al.count > 0 && (
                                                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${iconWrapClass}`}>
                                                        {al.count}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs opacity-90 mt-0.5 leading-snug">
                                                {al.message}
                                            </p>
                                            {al.details && al.details.length > 0 && (
                                                <ul className="mt-1.5 space-y-0.5 text-[11px] opacity-85">
                                                    {al.details.slice(0, 5).map((d, idx) => (
                                                        <li key={idx} className="leading-snug">
                                                            • <span className="font-semibold">{d.label}</span>
                                                            {d.subtext ? ` — ${d.subtext}` : ''}
                                                        </li>
                                                    ))}
                                                    {al.details.length > 5 && (
                                                        <li className="font-semibold opacity-75">
                                                            +{al.details.length - 5} more
                                                        </li>
                                                    )}
                                                </ul>
                                            )}
                                        </div>
                                    </div>

                                    {tourId && !isConfirming && (
                                        <button
                                            type="button"
                                            disabled={disabled || isBusy}
                                            onClick={() => {
                                                setDismissingKey(al.ruleKey);
                                                setReasonDraft('');
                                            }}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-bold shrink-0 transition-colors disabled:opacity-40 ${dismissBtnClass}`}
                                            title="Dismiss this notification for this tour (e.g. handled outside this workflow)"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                            <span>Dismiss</span>
                                        </button>
                                    )}
                                </div>

                                {isConfirming && (
                                    <div className="mt-3 pt-2.5 border-t border-black/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                        <input
                                            type="text"
                                            value={reasonDraft}
                                            onChange={(e) => setReasonDraft(e.target.value)}
                                            placeholder="Reason (optional) — e.g. Handled directly with hotel / guest"
                                            className="flex-1 px-3 py-1.5 rounded-xl border border-neutral-300 bg-white text-xs text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:border-emerald-700"
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    handleConfirmDismiss(al.ruleKey);
                                                }
                                            }}
                                            autoFocus
                                        />
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleConfirmDismiss(al.ruleKey)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-bold transition-colors disabled:opacity-50"
                                            >
                                                {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
                                                <span>Confirm Dismiss</span>
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => {
                                                    setDismissingKey(null);
                                                    setReasonDraft('');
                                                }}
                                                className="px-2.5 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-700 text-[11px] font-semibold transition-colors"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {dismissedAlerts.length > 0 && (
                        <div className="rounded-xl border border-neutral-200/80 bg-white/70 px-3.5 py-2">
                            <button
                                type="button"
                                onClick={() => setShowDismissed((prev) => !prev)}
                                className="w-full flex items-center justify-between text-[11px] font-semibold text-neutral-500 hover:text-neutral-800 transition-colors"
                            >
                                <span className="inline-flex items-center gap-1.5">
                                    {showDismissed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                    <span>
                                        {dismissedAlerts.length} dismissed notification{dismissedAlerts.length > 1 ? 's' : ''} on this step
                                    </span>
                                </span>
                                <span className="text-[10px] uppercase tracking-wider font-bold text-neutral-400">
                                    {showDismissed ? 'Hide' : 'Show'}
                                </span>
                            </button>

                            {showDismissed && (
                                <div className="mt-2.5 pt-2 border-t border-neutral-100 space-y-2">
                                    {dismissedAlerts.map(({ alert: al, dismissal }) => {
                                        const isBusy = busyKey === al.ruleKey;
                                        return (
                                            <div
                                                key={al.ruleKey}
                                                className="flex items-start justify-between gap-3 rounded-xl bg-neutral-50 border border-neutral-200/70 px-3 py-2"
                                            >
                                                <div className="min-w-0">
                                                    <div className="text-xs font-bold text-neutral-700 line-through decoration-neutral-400">
                                                        {al.title}
                                                    </div>
                                                    <p className="text-[11px] text-neutral-500 mt-0.5">{al.message}</p>
                                                    <div className="text-[10px] text-neutral-400 mt-1 flex items-center gap-2 flex-wrap">
                                                        <span>
                                                            Dismissed{dismissal.dismissedByName ? ` by ${dismissal.dismissedByName}` : ''} on{' '}
                                                            {new Date(dismissal.dismissedAt).toLocaleString()}
                                                        </span>
                                                        {dismissal.reason && (
                                                            <span className="px-1.5 py-0.5 rounded bg-neutral-200/70 text-neutral-700 font-medium">
                                                                Reason: {dismissal.reason}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    disabled={disabled || isBusy}
                                                    onClick={() => handleRestore(al.ruleKey)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-100 text-[11px] font-bold text-neutral-700 shrink-0 transition-colors disabled:opacity-40"
                                                    title="Restore this notification so it alerts again"
                                                >
                                                    {isBusy ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                    ) : (
                                                        <RotateCcw className="w-3 h-3" />
                                                    )}
                                                    <span>Restore</span>
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
