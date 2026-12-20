-- Stores per-tour dismissed workflow notifications so staff can mute false alarms
-- (e.g. items handled outside the standard flow) with an optional reason & audit trail.
CREATE TABLE IF NOT EXISTS tour_workflow_alert_dismissals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tour_id UUID NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
    rule_key TEXT NOT NULL,
    reason TEXT NULL,
    dismissed_by UUID NULL,
    dismissed_by_name TEXT NULL,
    dismissed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tour_id, rule_key)
);

CREATE INDEX IF NOT EXISTS idx_tour_workflow_alert_dismissals_tour
    ON tour_workflow_alert_dismissals (tour_id);
