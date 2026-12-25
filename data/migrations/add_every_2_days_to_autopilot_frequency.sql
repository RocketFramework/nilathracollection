-- Allow 'daily' and 'every_2_days' in ai_agents.autopilot_frequency
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT con.conname
    INTO constraint_name
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
    WHERE rel.relname = 'ai_agents'
      AND att.attname = 'autopilot_frequency'
      AND con.contype = 'c'
    LIMIT 1;

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE ai_agents DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE ai_agents
    ADD CONSTRAINT ai_agents_autopilot_frequency_check
    CHECK (autopilot_frequency IN ('daily', 'every_2_days', 'weekly', 'biweekly', 'monthly'));
