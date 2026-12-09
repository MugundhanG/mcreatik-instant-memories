-- Find my photos comes with the Pro and Studio plans (not Starter), switched on per event by the studio. To keep AWS
-- costs below the plan price, each plan may switch it on for this many new events a month (0 = no limit).
ALTER TABLE billing_settings ADD COLUMN pro_face_events INT NOT NULL DEFAULT 3;
ALTER TABLE billing_settings ADD COLUMN studio_face_events INT NOT NULL DEFAULT 8;
