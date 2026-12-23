-- Performance migration: index last_import_id for fast KIAS import finalization and stats
CREATE INDEX IF NOT EXISTS idx_kias_import_id ON kias_records(last_import_id);
