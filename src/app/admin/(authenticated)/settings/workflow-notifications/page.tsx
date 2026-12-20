'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, AlertTriangle, Loader2, RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { WorkflowNotificationRuleConfigDTO } from '@/dtos/workflow-alert.dto';
import {
    getWorkflowNotificationRulesAction,
    updateWorkflowNotificationRuleAction,
} from '@/actions/workflow-notification.actions';

export default function WorkflowNotificationsSettingsPage() {
    const [rules, setRules] = useState<WorkflowNotificationRuleConfigDTO[]>([]);
    const [loading, setLoading] = useState(true);
    const [savingKey, setSavingKey] = useState<string | null>(null);
    const [thresholdDrafts, setThresholdDrafts] = useState<Record<string, string>>({});
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const loadRules = async () => {
        setLoading(true);
        setFeedback(null);
        try {
            const res = await getWorkflowNotificationRulesAction();
            if (res.success) {
                setRules(res.rules || []);
                const drafts: Record<string, string> = {};
                (res.rules || []).forEach((r) => {
                    if (r.hasThresholdDays) {
                        drafts[r.ruleKey] = String(r.thresholdDays ?? r.defaultThresholdDays ?? 3);
                    }
                });
                setThresholdDrafts(drafts);
            } else {
                setFeedback({ type: 'error', text: res.error || 'Failed to load notification rules.' });
            }
        } catch (err: any) {
            setFeedback({ type: 'error', text: err.message || 'Failed to load notification rules.' });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadRules();
    }, []);

    const handleToggle = async (rule: WorkflowNotificationRuleConfigDTO) => {
        const nextEnabled = !rule.enabled;
        setSavingKey(rule.ruleKey);
        setFeedback(null);
        // Optimistic update
        setRules((prev) =>
            prev.map((r) => (r.ruleKey === rule.ruleKey ? { ...r, enabled: nextEnabled } : r))
        );
        try {
            const res = await updateWorkflowNotificationRuleAction(
                rule.ruleKey,
                nextEnabled,
                rule.hasThresholdDays ? (rule.thresholdDays ?? rule.defaultThresholdDays ?? 3) : null
            );
            if (!res.success) {
                // Revert
                setRules((prev) =>
                    prev.map((r) => (r.ruleKey === rule.ruleKey ? { ...r, enabled: rule.enabled } : r))
                );
                setFeedback({ type: 'error', text: res.error || 'Failed to save toggle.' });
            } else {
                setFeedback({
                    type: 'success',
                    text: `"${rule.name}" ${nextEnabled ? 'enabled' : 'disabled'}.`,
                });
            }
        } catch (err: any) {
            setRules((prev) =>
                prev.map((r) => (r.ruleKey === rule.ruleKey ? { ...r, enabled: rule.enabled } : r))
            );
            setFeedback({ type: 'error', text: err.message || 'Failed to save toggle.' });
        } finally {
            setSavingKey(null);
        }
    };

    const handleSaveThreshold = async (rule: WorkflowNotificationRuleConfigDTO) => {
        const parsed = parseInt(thresholdDrafts[rule.ruleKey] || '', 10);
        if (!Number.isFinite(parsed) || parsed < 1) {
            setFeedback({ type: 'error', text: 'Threshold days must be a positive whole number (1 or more).' });
            return;
        }
        setSavingKey(rule.ruleKey);
        setFeedback(null);
        try {
            const res = await updateWorkflowNotificationRuleAction(rule.ruleKey, rule.enabled, parsed);
            if (!res.success) {
                setFeedback({ type: 'error', text: res.error || 'Failed to update threshold.' });
            } else {
                setRules((prev) =>
                    prev.map((r) => (r.ruleKey === rule.ruleKey ? { ...r, thresholdDays: parsed } : r))
                );
                setFeedback({
                    type: 'success',
                    text: `Updated "${rule.name}" threshold to ${parsed} day${parsed === 1 ? '' : 's'}.`,
                });
            }
        } catch (err: any) {
            setFeedback({ type: 'error', text: err.message || 'Failed to update threshold.' });
        } finally {
            setSavingKey(null);
        }
    };

    const groupedByStep = useMemo(() => {
        const map = new Map<string, { stepId: string; stepLabel: string; rules: WorkflowNotificationRuleConfigDTO[] }>();
        for (const r of rules) {
            if (!map.has(r.stepId)) {
                map.set(r.stepId, { stepId: r.stepId, stepLabel: r.stepLabel, rules: [] });
            }
            map.get(r.stepId)!.rules.push(r);
        }
        return Array.from(map.values());
    }, [rules]);

    const enabledCount = rules.filter((r) => r.enabled).length;

    return (
        <div className="max-w-5xl mx-auto p-6 sm:p-8 space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-5">
                <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                        <SlidersHorizontal className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-serif font-bold text-neutral-900">
                            Workflow Step Notifications
                        </h1>
                        <p className="text-xs text-neutral-500 mt-1">
                            Enable, disable, and configure step-completion alerts shown across the Final Track tour planner sidebar.
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    <span className="px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                        {enabledCount} / {rules.length} Active
                    </span>
                    <button
                        type="button"
                        onClick={loadRules}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-700 cursor-pointer disabled:opacity-50"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        Refresh
                    </button>
                </div>
            </div>

            {feedback && (
                <div
                    className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                        feedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                >
                    {feedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{feedback.text}</span>
                </div>
            )}

            {loading ? (
                <div className="flex items-center justify-center py-16 text-neutral-500 gap-2 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading notification rules...
                </div>
            ) : (
                <div className="space-y-6">
                    {groupedByStep.map((group) => (
                        <div
                            key={group.stepId}
                            className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden"
                        >
                            <div className="px-5 py-3.5 bg-[#FAF8F4] border-b border-neutral-200/80 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Bell className="w-4 h-4 text-emerald-800" />
                                    <h2 className="text-sm font-bold text-neutral-900">{group.stepLabel}</h2>
                                    <span className="text-[10px] font-mono text-neutral-400">({group.stepId})</span>
                                </div>
                                <span className="text-[11px] font-semibold text-neutral-500">
                                    {group.rules.filter((r) => r.enabled).length} of {group.rules.length} enabled
                                </span>
                            </div>

                            <div className="divide-y divide-neutral-100">
                                {group.rules.map((rule) => {
                                    const isSaving = savingKey === rule.ruleKey;
                                    return (
                                        <div
                                            key={rule.ruleKey}
                                            className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                                                rule.enabled ? 'bg-white' : 'bg-neutral-50/70 opacity-75'
                                            }`}
                                        >
                                            <div className="space-y-1 flex-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-sm font-bold text-neutral-900">
                                                        {rule.name}
                                                    </span>
                                                    <span className="px-2 py-0.5 rounded-full bg-neutral-100 border border-neutral-200 text-[10px] font-semibold text-neutral-600">
                                                        {rule.severityLabel}
                                                    </span>
                                                    <span className="text-[10px] font-mono text-neutral-400">
                                                        {rule.ruleKey}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-neutral-500 leading-relaxed">
                                                    {rule.description}
                                                </p>

                                                {rule.hasThresholdDays && (
                                                    <div className="flex items-center gap-2 pt-2">
                                                        <label className="text-[11px] font-bold text-neutral-600">
                                                            Trigger after (days):
                                                        </label>
                                                        <input
                                                            type="number"
                                                            min={1}
                                                            max={90}
                                                            value={thresholdDrafts[rule.ruleKey] ?? ''}
                                                            onChange={(e) =>
                                                                setThresholdDrafts((prev) => ({
                                                                    ...prev,
                                                                    [rule.ruleKey]: e.target.value,
                                                                }))
                                                            }
                                                            className="w-16 px-2 py-1 text-xs font-mono border border-neutral-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-emerald-600/20"
                                                        />
                                                        <button
                                                            type="button"
                                                            disabled={isSaving}
                                                            onClick={() => handleSaveThreshold(rule)}
                                                            className="px-2.5 py-1 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                                        >
                                                            Save Days
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-3 shrink-0">
                                                <span
                                                    className={`text-xs font-bold ${
                                                        rule.enabled ? 'text-emerald-700' : 'text-neutral-400'
                                                    }`}
                                                >
                                                    {rule.enabled ? 'Enabled' : 'Disabled'}
                                                </span>
                                                <button
                                                    type="button"
                                                    role="switch"
                                                    aria-checked={rule.enabled}
                                                    disabled={isSaving}
                                                    onClick={() => handleToggle(rule)}
                                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                                                        rule.enabled ? 'bg-emerald-700' : 'bg-neutral-300'
                                                    }`}
                                                >
                                                    <span
                                                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                                            rule.enabled ? 'translate-x-6' : 'translate-x-1'
                                                        }`}
                                                    />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
