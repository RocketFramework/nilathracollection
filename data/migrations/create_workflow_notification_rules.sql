-- Stores Admin enable/disable toggles and optional day thresholds for workflow step notifications
CREATE TABLE IF NOT EXISTS workflow_notification_rules (
    rule_key TEXT PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT true,
    threshold_days INTEGER NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
