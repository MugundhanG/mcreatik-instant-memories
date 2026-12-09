-- When a live event's camera stopped sending, the studio and McreatiK get one email per gap: this is when it went out.
ALTER TABLE uploaders ADD COLUMN stall_alerted_at TIMESTAMPTZ;
