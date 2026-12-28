CREATE TABLE analysis_policy (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  daily_microusd INTEGER NOT NULL CHECK (daily_microusd >= 0),
  monthly_microusd INTEGER NOT NULL CHECK (monthly_microusd >= 0),
  max_running INTEGER NOT NULL CHECK (max_running >= 0)
) STRICT;
INSERT INTO analysis_policy VALUES (1, 0, 0, 0, 0);

CREATE TABLE analysis_jobs (
  id TEXT PRIMARY KEY,
  certificate TEXT NOT NULL,
  engagement TEXT NOT NULL CHECK (engagement IN ('general-discovery', 'credit-risk-review')),
  material_hash TEXT NOT NULL,
  version_json TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  state TEXT NOT NULL DEFAULT 'approved'
    CHECK (state IN ('approved', 'stale', 'running', 'validated', 'abstained', 'failed', 'uncertain')),
  claim_token TEXT UNIQUE,
  lease_until INTEGER,
  reserved_at TEXT,
  reserved_microusd INTEGER NOT NULL DEFAULT 0 CHECK (reserved_microusd >= 0),
  settled_microusd INTEGER CHECK (settled_microusd >= 0),
  outcome TEXT,
  telemetry_json TEXT,
  finished_at TEXT,
  reconciled_by TEXT,
  reconciled_at TEXT,
  reconciliation_note TEXT
) STRICT;
CREATE INDEX analysis_jobs_reserved_at ON analysis_jobs (reserved_at);
CREATE INDEX analysis_jobs_running ON analysis_jobs (lease_until) WHERE state = 'running';

CREATE TABLE analysis_snapshots (
  job_id TEXT PRIMARY KEY REFERENCES analysis_jobs (id),
  snapshot_id TEXT NOT NULL,
  reporting_date TEXT,
  wire_json TEXT NOT NULL,
  evidence_json TEXT NOT NULL
) STRICT;

CREATE TABLE analysis_artifacts (
  job_id TEXT PRIMARY KEY REFERENCES analysis_snapshots (job_id),
  generated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  output_json TEXT NOT NULL
) STRICT;

CREATE TABLE analysis_publication_decisions (
  job_id TEXT NOT NULL REFERENCES analysis_artifacts (job_id),
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'revoked')),
  release_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  decided_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (job_id, decision)
) STRICT;
