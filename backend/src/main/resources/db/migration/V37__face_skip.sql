-- Photos with no face are not sent to the face engine (AWS bills every photo it scans, face or not).
-- face_skipped: done (face_indexed_at set) without a scan; a better check later can look at these again.
ALTER TABLE photos ADD COLUMN face_skipped BOOLEAN NOT NULL DEFAULT false;
-- How many photos the check kept away from the engine, per event and day (the Face search usage page).
ALTER TABLE face_usage ADD COLUMN photos_skipped INT NOT NULL DEFAULT 0;
