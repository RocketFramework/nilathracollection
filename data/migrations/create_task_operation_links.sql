-- =====================================================================
-- Operational Task Links Framework
-- Tracks tasks created for specific operational entities/activities
-- (e.g. customer_invoice -> share_invoice, purchase_order -> send_po)
-- Enforces one active link per (entity_type, entity_id, operation_key)
-- and cascades cleanly when a linked task is deleted.
-- =====================================================================

CREATE TABLE IF NOT EXISTS task_operation_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid REFERENCES tours(id) ON DELETE CASCADE,
  entity_type text NOT NULL,       -- e.g. 'customer_invoice', 'purchase_order', 'daily_activity', 'supplier_invoice'
  entity_id text NOT NULL,         -- ID of the entity (UUID or composite identifier)
  operation_key text NOT NULL,     -- e.g. 'share_invoice', 'collect_balance', 'send_po', 'confirm_booking'
  task_id uuid NOT NULL REFERENCES tour_tasks(id) ON DELETE CASCADE,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_task_operation_link UNIQUE (entity_type, entity_id, operation_key)
);

CREATE INDEX IF NOT EXISTS idx_task_op_links_tour ON task_operation_links(tour_id);
CREATE INDEX IF NOT EXISTS idx_task_op_links_entity ON task_operation_links(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_task_op_links_task ON task_operation_links(task_id);

-- Speed up context lookups directly on tour_tasks as well
CREATE INDEX IF NOT EXISTS idx_tour_tasks_context ON tour_tasks(context_type, context_id) WHERE context_type IS NOT NULL;

ALTER TABLE task_operation_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS task_op_links_select ON task_operation_links;
CREATE POLICY task_op_links_select ON task_operation_links FOR SELECT TO authenticated USING (
  get_user_role(auth.uid()) = 'admin'
  OR EXISTS (SELECT 1 FROM tour_tasks k WHERE k.id = task_operation_links.task_id)
);

DROP POLICY IF EXISTS task_op_links_insert ON task_operation_links;
CREATE POLICY task_op_links_insert ON task_operation_links FOR INSERT TO authenticated WITH CHECK (
  get_user_role(auth.uid()) = 'admin'
  OR EXISTS (SELECT 1 FROM tours t WHERE t.id = task_operation_links.tour_id AND t.agent_id = auth.uid())
);
