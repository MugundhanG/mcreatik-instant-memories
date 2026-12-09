-- Monthly storage plans (December 2026): unlimited events, one storage pool per studio, galleries open while paid.
ALTER TABLE billing_settings
    ADD COLUMN starter_price INT NOT NULL DEFAULT 999,
    ADD COLUMN pro_price     INT NOT NULL DEFAULT 1999,
    ADD COLUMN studio_price  INT NOT NULL DEFAULT 3499,
    ADD COLUMN starter_gb    INT NOT NULL DEFAULT 200,
    ADD COLUMN pro_gb        INT NOT NULL DEFAULT 500,
    ADD COLUMN studio_gb     INT NOT NULL DEFAULT 1000;

ALTER TABLE admin_users
    -- Storage McreatiK adds on top of the plan (custom deals, more than 1 TB).
    ADD COLUMN extra_storage_gb INT NOT NULL DEFAULT 0,
    -- Lapsed-plan emails sent for this paid-until date: 1 ended, 2 offline, 3 last warning before deletion.
    ADD COLUMN plan_notice_for DATE,
    ADD COLUMN plan_notice_stage INT NOT NULL DEFAULT 0,
    -- Storage warning sent at this share of the plan (80 or 100); reset when usage drops.
    ADD COLUMN storage_warned_pct INT NOT NULL DEFAULT 0;
