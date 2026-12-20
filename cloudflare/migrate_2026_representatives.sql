-- Міграція для підтримки представників (законний представник / за довіреністю) у справах клієнтів
-- Виконується ідемпотентно через перевірку PRAGMA table_info перед ALTER TABLE на live D1.

ALTER TABLE client_cases ADD COLUMN representative_client_id TEXT NOT NULL DEFAULT '';
ALTER TABLE client_cases ADD COLUMN representative_type TEXT NOT NULL DEFAULT '';
ALTER TABLE client_cases ADD COLUMN representative_name TEXT NOT NULL DEFAULT '';
ALTER TABLE client_cases ADD COLUMN representative_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE client_cases ADD COLUMN representative_basis TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_client_cases_rep_client_id ON client_cases(representative_client_id);
