-- Studios sign up themselves: a one-time code (OTP) proves they own the email (WhatsApp later), then the account is
-- created with one small free trial event. Only the code's hash is stored.
CREATE TABLE signup_codes (
    id           UUID PRIMARY KEY,
    channel      VARCHAR(16)  NOT NULL,
    destination  VARCHAR(320) NOT NULL,
    code_hash    VARCHAR(64)  NOT NULL,
    attempts     INT          NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ  NOT NULL,
    used_at      TIMESTAMPTZ
);
CREATE INDEX ix_signup_codes_destination ON signup_codes (destination, created_at DESC);

ALTER TABLE admin_users ADD COLUMN whatsapp VARCHAR(20);
ALTER TABLE admin_users ADD COLUMN self_signup BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE admin_users ADD COLUMN city VARCHAR(80);
-- Free trial events left (a small event: 5 GB, open 14 days, no face search). Spent before anything else.
ALTER TABLE admin_users ADD COLUMN trial_events INT NOT NULL DEFAULT 0;
-- The same studio name in the same city signs up only once.
CREATE INDEX ix_admin_users_name_city ON admin_users (lower(trim(display_name)), lower(trim(city)));
