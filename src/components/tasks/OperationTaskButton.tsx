'use client';

import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, ClipboardPlus, Clock, Loader2 } from 'lucide-react';
import { createOperationTaskAction } from '@/actions/task.actions';
import type { OperationTaskLinkDTO } from '@/dtos/task.dto';
import type { TaskDueBasis, TaskPriority } from '@/types/types';

export interface OperationTaskButtonProps {
    tourId: string;
    entityType: string;
    entityId: string;
    operationKey: string;
    stepKey: string;
    title: string;
    description?: string | null;
    priority?: TaskPriority;
    dueOffsetDays?: number | null;
    dueOffsetBasis?: TaskDueBasis | null;
    requiresReview?: boolean;
    points?: number;
    assignedTo?: string | null;
    assigneeRole?: 'spoc' | 'finance' | 'admin';
    existingTask?: OperationTaskLinkDTO | null;
    onCreated?: (link: OperationTaskLinkDTO) => void;
    label?: string;
    compact?: boolean;
    className?: string;
}

export function buildOperationTaskMapKey(entityType: string, entityId: string, operationKey: string): string {
    return `${entityType}:${entityId}:${operationKey}`;
}

export default function OperationTaskButton({
    tourId,
    entityType,
    entityId,
    operationKey,
    stepKey,
    title,
    description,
    priority = 'high',
    dueOffsetDays = 1,
    dueOffsetBasis = 'creation',
    requiresReview = false,
    points = 10,
    assignedTo = null,
    assigneeRole = 'spoc',
    existingTask,
    onCreated,
    label = 'Create Task',
    compact = false,
    className = '',
}: OperationTaskButtonProps) {
    const [isCreating, setIsCreating] = useState(false);
    const [localLink, setLocalLink] = useState<OperationTaskLinkDTO | null>(null);

    const activeLink = existingTask || localLink;

    const handleCreate = async () => {
        if (isCreating || activeLink || !tourId) return;
        setIsCreating(true);
        try {
            const res = await createOperationTaskAction({
                tourId,
                entityType,
                entityId,
                operationKey,
                stepKey,
                title,
                description: description ?? null,
                priority,
                dueOffsetDays,
                dueOffsetBasis,
                requiresReview,
                points,
                assignedTo,
                assigneeRole,
            });
            if (res?.link) {
                setLocalLink(res.link);
                onCreated?.(res.link);
            }
        } catch (err: any) {
            alert(err?.message || 'Failed to create operational task.');
        } finally {
            setIsCreating(false);
        }
    };

    if (activeLink) {
        const isDone = activeLink.taskStatus === 'completed';
        const isCancelled = activeLink.taskStatus === 'cancelled';
        const statusLabel = activeLink.taskStatus.replace(/_/g, ' ');
        const createdDate = activeLink.createdAt
            ? new Date(activeLink.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
            : '';
        const tooltip = `Task #${activeLink.taskNo}: ${activeLink.taskTitle}\nAssigned to: ${activeLink.assignedToName}\nStatus: ${statusLabel}${createdDate ? `\nCreated: ${createdDate}` : ''}`;

        const badgeStyle = isDone
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : isCancelled
                ? 'bg-neutral-100 text-neutral-500 border-neutral-200'
                : 'bg-indigo-50 text-indigo-800 border-indigo-200';

        return (
            <span
                title={tooltip}
                className={`inline-flex items-center gap-1.5 rounded-xl border font-bold select-none ${
                    compact ? 'px-2.5 py-1 text-[10px]' : 'px-3 py-1.5 text-xs'
                } ${badgeStyle} ${className}`}
            >
                {isDone ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                    <ClipboardCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                )}
                <span className="truncate max-w-[200px]">
                    Task #{activeLink.taskNo} · {isDone ? 'Done' : statusLabel}
                </span>
                <span className="text-[10px] font-medium opacity-75 hidden sm:inline truncate max-w-[110px]">
                    ({activeLink.assignedToName})
                </span>
            </span>
        );
    }

    return (
        <button
            type="button"
            onClick={handleCreate}
            disabled={isCreating || !tourId}
            title={`Create task "${title}" and assign to ${assigneeRole === 'finance' ? 'Finance' : assigneeRole === 'admin' ? 'Admin' : 'the tour SPOC'}`}
            className={`inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-900 font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50 ${
                compact ? 'px-2.5 py-1 text-[10px]' : 'px-3 py-1.5 text-xs'
            } ${className}`}
        >
            {isCreating ? (
                <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-700" />
                    <span>Creating...</span>
                </>
            ) : (
                <>
                    <ClipboardPlus className="w-3.5 h-3.5 text-indigo-700" />
                    <span>{label}</span>
                </>
            )}
        </button>
    );
}
