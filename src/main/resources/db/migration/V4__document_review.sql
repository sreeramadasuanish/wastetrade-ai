CREATE TABLE ai_document_jobs (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    request_id uuid NOT NULL,
    target varchar(16) NOT NULL CHECK (target IN ('LISTING','REQUIREMENT')),
    file_digest varchar(64) NOT NULL,
    pages integer NOT NULL,
    provider_ref varchar(160),
    state varchar(16) NOT NULL CHECK (state IN ('SUBMITTING','PROCESSING','READY','FAILED','REVIEW','ABANDONED')),
    row_count integer,
    result_digest varchar(64),
    version bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    UNIQUE (user_id,business_id,request_id)
);
CREATE INDEX ai_document_expiry ON ai_document_jobs(expires_at);
-- A receipt intentionally survives ordinary draft deletion until job expiry.
CREATE TABLE ai_document_receipts (
    job_id uuid NOT NULL REFERENCES ai_document_jobs(id) ON DELETE CASCADE,
    row_key integer NOT NULL CHECK(row_key > 0),
    confirmation_id uuid NOT NULL,
    draft_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(job_id,row_key)
);
