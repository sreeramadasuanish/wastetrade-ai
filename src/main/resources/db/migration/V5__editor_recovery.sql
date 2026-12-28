-- A single private work slot per editor. A consumed version is a content-free
-- receipt so retries can resolve a committed save without resubmitting it.
CREATE TABLE editor_recovery (
    version uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('listing','requirement')),
    slot text NOT NULL,
    baseline text NOT NULL,
    content jsonb,
    result_id uuid,
    fingerprint text,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
    CHECK ((content IS NULL) = (result_id IS NOT NULL))
);
CREATE UNIQUE INDEX editor_recovery_slot ON editor_recovery(user_id,business_id,kind,slot) WHERE result_id IS NULL;
CREATE INDEX editor_recovery_expiry ON editor_recovery(expires_at);
