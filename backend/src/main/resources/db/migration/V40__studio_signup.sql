-- Studios sign up themselves: a one-time code (OTP) proves they own the email (WhatsApp later), then the account is
-- created with one free event. Only the code's hash is stored.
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
