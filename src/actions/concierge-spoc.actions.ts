'use server';

import { revalidatePath } from 'next/cache';
import { ConciergeSpocService } from '@/services/concierge-spoc.service';
import { TaskService } from '@/services/task.service';
import { SpocDraftStatus } from '@/types/ai-workforce.type';
import { TaskPriority } from '@/types/types';
import { UpdateSpocDraftDTO } from '@/dtos/concierge-spoc.dto';

export async function getSpocInboxWorkspaceAction(statusFilter?: SpocDraftStatus | 'all') {
  try {
    const [{ drafts, actor }, tourIndex, assignableUsers] = await Promise.all([
      ConciergeSpocService.listDrafts(statusFilter),
      ConciergeSpocService.listActiveToursForSpoc(),
      TaskService.listAssignableUsers().catch(() => []),
    ]);
    return {
      success: true,
      drafts,
      tours: tourIndex.tours,
      assignableUsers,
      actor,
    };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to load Concierge SPOC Inbox.',
      drafts: [],
      tours: [],
      assignableUsers: [],
      actor: null,
    };
  }
}

export async function scanSpocInboxAction(options?: { maxResults?: number; unreadOnly?: boolean }) {
  try {
    const result = await ConciergeSpocService.scanInboxAndDraftReplies({
      maxResults: options?.maxResults ?? 12,
      unreadOnly: options?.unreadOnly ?? false,
    });
    revalidatePath('/admin/ai-workforce');
    return { success: true, result };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to scan Gmail inbox.',
      result: null,
    };
  }
}

export async function saveSpocDraftEditsAction(draftId: string, dto: UpdateSpocDraftDTO) {
  try {
    const draft = await ConciergeSpocService.updateDraft(draftId, dto);
    return { success: true, draft };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save draft edits.' };
  }
}

export async function redraftSpocEmailAction(
  draftId: string,
  options: { tourId?: string | null; instructions?: string }
) {
  try {
    const draft = await ConciergeSpocService.redraftWithInstructions(draftId, options);
    return { success: true, draft };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to regenerate SPOC draft.' };
  }
}

export async function approveAndSendSpocDraftAction(
  draftId: string,
  override?: UpdateSpocDraftDTO,
  markInboundRead = true
) {
  try {
    const draft = await ConciergeSpocService.approveAndSendDraft(draftId, override, markInboundRead);
    revalidatePath('/admin/ai-workforce');
    return { success: true, draft };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to approve and send email.' };
  }
}

export async function rejectSpocDraftAction(draftId: string, reason?: string) {
  try {
    const draft = await ConciergeSpocService.rejectDraft(draftId, reason);
    revalidatePath('/admin/ai-workforce');
    return { success: true, draft };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to dismiss draft.' };
  }
}

export async function createTasksFromSpocDraftAction(
  draftId: string,
  tasksToCreate: Array<{
    proposedTaskId?: string;
    title: string;
    description?: string;
    assignedTo: string;
    priority: TaskPriority;
    dueDate?: string | null;
    stepKey?: string;
    targetTeam?: 'finance' | 'spoc' | 'operations' | 'admin';
  }>
) {
  try {
    const res = await ConciergeSpocService.createTasksFromSpocDraft(draftId, tasksToCreate);
    revalidatePath('/admin/ai-workforce');
    revalidatePath('/admin/tasks');
    revalidatePath('/admin/m-tasks');
    return { success: true, draft: res.draft, createdTasks: res.createdTasks };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to create task(s).' };
  }
}
