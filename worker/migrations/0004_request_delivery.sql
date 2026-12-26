-- AI-6: when a phone started to apply a fulfilled request. Until it confirms, no other phone of the user gets the
-- same one; after a while it is offered again, in case that phone died on the way (worker/src/deliver.ts).
ALTER TABLE ai_request ADD COLUMN claimed_at INTEGER NOT NULL DEFAULT 0;
