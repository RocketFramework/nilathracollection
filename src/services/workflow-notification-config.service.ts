import { createAdminClient } from '@/utils/supabase/admin';
import type {
    TourWorkflowAlertDismissalDTO,
    WorkflowNotificationRuleConfigDTO,
} from '@/dtos/workflow-alert.dto';
import { WORKFLOW_ALERT_RULES } from './workflow-alerts.engine';

export class WorkflowNotificationConfigService {
    static async getRuleConfigs(): Promise<WorkflowNotificationRuleConfigDTO[]> {
        const supabase = createAdminClient();
        let dbRows: Array<{ rule_key: string; enabled: boolean; threshold_days: number | null; updated_at?: string | null }> = [];

        try {
            const { data, error } = await supabase
                .from('workflow_notification_rules')
                .select('rule_key, enabled, threshold_days, updated_at');
            if (!error && Array.isArray(data)) {
                dbRows = data;
            }
        } catch {
            // Table may not be migrated yet — gracefully fall back to defaults
        }

        const byKey = new Map(dbRows.map((r) => [r.rule_key, r]));

        return WORKFLOW_ALERT_RULES.map((rule) => {
            const saved = byKey.get(rule.ruleKey);
            return {
                ruleKey: rule.ruleKey,
                stepId: rule.stepId,
                stepLabel: rule.stepLabel,
                name: rule.name,
                description: rule.description,
                enabled: saved ? Boolean(saved.enabled) : rule.defaultEnabled,
                defaultEnabled: rule.defaultEnabled,
                hasThresholdDays: Boolean(rule.hasThresholdDays),
                thresholdDays: saved && saved.threshold_days !== null && saved.threshold_days !== undefined
                    ? Number(saved.threshold_days)
                    : (rule.defaultThresholdDays ?? null),
                defaultThresholdDays: rule.defaultThresholdDays ?? null,
                severityLabel: rule.severityLabel,
                updatedAt: saved?.updated_at ?? null,
            };
        });
    }

    static async upsertRuleConfig(
        ruleKey: string,
        enabled: boolean,
        thresholdDays?: number | null
    ): Promise<void> {
        const validRule = WORKFLOW_ALERT_RULES.find((r) => r.ruleKey === ruleKey);
        if (!validRule) {
            throw new Error(`Unknown workflow notification rule: ${ruleKey}`);
        }

        const supabase = createAdminClient();
        const { error } = await supabase
            .from('workflow_notification_rules')
            .upsert(
                {
                    rule_key: ruleKey,
                    enabled: Boolean(enabled),
                    threshold_days: validRule.hasThresholdDays
                        ? (thresholdDays != null && Number.isFinite(Number(thresholdDays)) ? Math.max(1, Math.round(Number(thresholdDays))) : validRule.defaultThresholdDays ?? 3)
                        : null,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'rule_key' }
            );

        if (error) {
            if (error.code === '42P01' || String(error.message || '').includes('workflow_notification_rules')) {
                throw new Error('Please run data/migrations/create_workflow_notification_rules.sql in Supabase SQL Editor first.');
            }
            throw error;
        }
    }

    static async getDismissalsForTour(tourId: string): Promise<TourWorkflowAlertDismissalDTO[]> {
        if (!tourId) return [];
        const supabase = createAdminClient();
        try {
            const { data, error } = await supabase
                .from('tour_workflow_alert_dismissals')
                .select('tour_id, rule_key, reason, dismissed_by, dismissed_by_name, dismissed_at')
                .eq('tour_id', tourId);

            if (error || !Array.isArray(data)) {
                return [];
            }

            return data.map((row: any) => ({
                tourId: row.tour_id,
                ruleKey: row.rule_key,
                reason: row.reason ?? null,
                dismissedBy: row.dismissed_by ?? null,
                dismissedByName: row.dismissed_by_name ?? null,
                dismissedAt: row.dismissed_at,
            }));
        } catch {
            // Table may not be migrated yet — gracefully return empty
            return [];
        }
    }

    static async dismissAlertForTour(
        tourId: string,
        ruleKey: string,
        reason?: string | null,
        dismissedBy?: string | null,
        dismissedByName?: string | null
    ): Promise<TourWorkflowAlertDismissalDTO> {
        const validRule = WORKFLOW_ALERT_RULES.find((r) => r.ruleKey === ruleKey);
        if (!validRule) {
            throw new Error(`Unknown workflow notification rule: ${ruleKey}`);
        }

        const supabase = createAdminClient();
        const nowIso = new Date().toISOString();
        const cleanReason = reason && reason.trim() ? reason.trim() : null;

        const { data, error } = await supabase
            .from('tour_workflow_alert_dismissals')
            .upsert(
                {
                    tour_id: tourId,
                    rule_key: ruleKey,
                    reason: cleanReason,
                    dismissed_by: dismissedBy || null,
                    dismissed_by_name: dismissedByName || null,
                    dismissed_at: nowIso,
                },
                { onConflict: 'tour_id,rule_key' }
            )
            .select('tour_id, rule_key, reason, dismissed_by, dismissed_by_name, dismissed_at')
            .single();

        if (error) {
            if (error.code === '42P01' || String(error.message || '').includes('tour_workflow_alert_dismissals')) {
                throw new Error('Please run data/migrations/create_tour_workflow_alert_dismissals.sql in Supabase SQL Editor first.');
            }
            throw error;
        }

        return {
            tourId: data.tour_id,
            ruleKey: data.rule_key,
            reason: data.reason ?? null,
            dismissedBy: data.dismissed_by ?? null,
            dismissedByName: data.dismissed_by_name ?? null,
            dismissedAt: data.dismissed_at,
        };
    }

    static async restoreDismissedAlertForTour(tourId: string, ruleKey: string): Promise<void> {
        if (!tourId || !ruleKey) return;
        const supabase = createAdminClient();
        const { error } = await supabase
            .from('tour_workflow_alert_dismissals')
            .delete()
            .eq('tour_id', tourId)
            .eq('rule_key', ruleKey);

        if (error) {
            if (error.code === '42P01' || String(error.message || '').includes('tour_workflow_alert_dismissals')) {
                throw new Error('Please run data/migrations/create_tour_workflow_alert_dismissals.sql in Supabase SQL Editor first.');
            }
            throw error;
        }
    }
}
