'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/utils/supabase/server';
import { WorkflowNotificationConfigService } from '@/services/workflow-notification-config.service';

export async function getWorkflowNotificationRulesAction() {
    try {
        const rules = await WorkflowNotificationConfigService.getRuleConfigs();
        return { success: true, rules };
    } catch (error: any) {
        console.error('Error fetching workflow notification rules:', error);
        return { success: false, error: error.message || 'Failed to load workflow notification rules.', rules: [] };
    }
}

export async function updateWorkflowNotificationRuleAction(
    ruleKey: string,
    enabled: boolean,
    thresholdDays?: number | null
) {
    try {
        await WorkflowNotificationConfigService.upsertRuleConfig(ruleKey, enabled, thresholdDays);
        revalidatePath('/admin/settings/workflow-notifications');
        revalidatePath('/admin-new');
        return { success: true };
    } catch (error: any) {
        console.error('Error updating workflow notification rule:', error);
        return { success: false, error: error.message || 'Failed to update workflow notification rule.' };
    }
}

export async function getTourWorkflowAlertDismissalsAction(tourId: string) {
    try {
        const dismissals = await WorkflowNotificationConfigService.getDismissalsForTour(tourId);
        return { success: true, dismissals };
    } catch (error: any) {
        console.error('Error fetching tour workflow alert dismissals:', error);
        return { success: false, error: error.message || 'Failed to load dismissed notifications.', dismissals: [] };
    }
}

export async function dismissTourWorkflowAlertAction(
    tourId: string,
    ruleKey: string,
    reason?: string
) {
    try {
        let dismissedBy: string | null = null;
        let dismissedByName: string | null = null;
        try {
            const supabase = await createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                dismissedBy = user.id;
                dismissedByName =
                    (user.user_metadata?.full_name as string) ||
                    (user.user_metadata?.name as string) ||
                    user.email ||
                    null;
            }
        } catch {
            // ignore auth lookup failure
        }

        const dismissal = await WorkflowNotificationConfigService.dismissAlertForTour(
            tourId,
            ruleKey,
            reason,
            dismissedBy,
            dismissedByName
        );
        revalidatePath('/admin-new');
        return { success: true, dismissal };
    } catch (error: any) {
        console.error('Error dismissing tour workflow alert:', error);
        return { success: false, error: error.message || 'Failed to dismiss notification.' };
    }
}

export async function restoreTourWorkflowAlertAction(tourId: string, ruleKey: string) {
    try {
        await WorkflowNotificationConfigService.restoreDismissedAlertForTour(tourId, ruleKey);
        revalidatePath('/admin-new');
        return { success: true };
    } catch (error: any) {
        console.error('Error restoring tour workflow alert:', error);
        return { success: false, error: error.message || 'Failed to restore notification.' };
    }
}
