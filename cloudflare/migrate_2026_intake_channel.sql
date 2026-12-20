-- Міграція для способу прийняття звернення БВПД (Прийнято у бюро / КЕП / Пошта)
-- Виконується ідемпотентно через перевірку PRAGMA table_info перед ALTER TABLE на live D1.

ALTER TABLE client_cases ADD COLUMN intake_channel TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_client_cases_intake_channel ON client_cases(intake_channel, created_at DESC);
