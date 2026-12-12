-- Міграція для додаткових полів клієнта (rnokpp_status) та справи (law_category, law_subcategory)
-- Виконується ідемпотентно через перевірку PRAGMA table_info перед ALTER TABLE на live D1.

ALTER TABLE clients ADD COLUMN rnokpp_status TEXT NOT NULL DEFAULT '';
ALTER TABLE client_cases ADD COLUMN law_category TEXT NOT NULL DEFAULT '';
ALTER TABLE client_cases ADD COLUMN law_subcategory TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_client_cases_law_category ON client_cases(law_category, created_at DESC);
