-- Міграція БД D1 для комплектності досьє (1.5) та довідника судів/органів (2.4)

ALTER TABLE client_cases ADD COLUMN dossier_checklist_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS directory_orgs (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'Суд',
  name TEXT NOT NULL,
  short_name TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  edrpou TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  court_fee_info TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_directory_orgs_cat ON directory_orgs(category, district);
