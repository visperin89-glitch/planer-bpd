-- Cloudflare D1 Schema for Робочий планер Одеського відділу БПД

CREATE TABLE IF NOT EXISTS bureaus (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  mail_address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  shelter_address TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  inactive_from_date TEXT NOT NULL DEFAULT '',
  inactive_to_date TEXT NOT NULL DEFAULT '',
  inactive_time_from TEXT NOT NULL DEFAULT '',
  inactive_time_to TEXT NOT NULL DEFAULT '',
  inactive_reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT '',
  short_position TEXT NOT NULL DEFAULT '',
  bureau_id TEXT NOT NULL DEFAULT 'DEPT',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'USER',
  telegram_chat_id TEXT NOT NULL DEFAULT '',
  pin_code TEXT NOT NULL DEFAULT '1111',
  is_active INTEGER NOT NULL DEFAULT 1,
  acting_head_mode TEXT NOT NULL DEFAULT '',
  acting_head_from TEXT NOT NULL DEFAULT '',
  acting_head_to TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT '',
  author_id TEXT NOT NULL DEFAULT '',
  bureau_id TEXT NOT NULL DEFAULT '',
  assignee_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'Звичайний',
  deadline TEXT NOT NULL DEFAULT '',
  deadline_time TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Нове',
  report_text TEXT NOT NULL DEFAULT '',
  closed_at TEXT NOT NULL DEFAULT '',
  overdue_notified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS directives (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT '',
  initiator TEXT NOT NULL DEFAULT '',
  askod_ref TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  bureau_id TEXT NOT NULL DEFAULT '',
  assignee_id TEXT NOT NULL DEFAULT '',
  intermediate_date TEXT NOT NULL DEFAULT '',
  deadline TEXT NOT NULL DEFAULT '',
  deadline_time TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Нове',
  result_text TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  ticket_number TEXT NOT NULL DEFAULT '',
  bureau_id TEXT NOT NULL,
  staff_id TEXT NOT NULL DEFAULT '',
  visit_date TEXT NOT NULL,
  visit_time TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 30,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL DEFAULT '',
  internal_note TEXT NOT NULL DEFAULT '',
  is_repeat INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Записаний',
  created_by TEXT NOT NULL DEFAULT '',
  reminded_30m INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS availability (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'На робочому місці',
  note TEXT NOT NULL DEFAULT '',
  time_from TEXT NOT NULL DEFAULT '',
  time_to TEXT NOT NULL DEFAULT '',
  UNIQUE(staff_id, date)
);

CREATE TABLE IF NOT EXISTS recurring_templates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  frequency TEXT NOT NULL DEFAULT 'monthly',
  day_trigger TEXT NOT NULL DEFAULT '1',
  target_bureau_ids TEXT NOT NULL DEFAULT 'ALL',
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(visit_date, bureau_id);
CREATE INDEX IF NOT EXISTS idx_tasks_deadline ON tasks(deadline, status);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee_status ON tasks(assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_directives_deadline_status ON directives(deadline, status);
CREATE INDEX IF NOT EXISTS idx_directives_assignee_status ON directives(assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_availability_date_staff ON availability(date, staff_id);
CREATE INDEX IF NOT EXISTS idx_staff_email_lower ON staff(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_staff_tg ON staff(telegram_chat_id);
CREATE INDEX IF NOT EXISTS idx_staff_bureau_active ON staff(bureau_id, is_active);

CREATE TABLE IF NOT EXISTS nakaz10_cases (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL DEFAULT '',
  bureau_id TEXT NOT NULL DEFAULT '',
  client_pib TEXT NOT NULL DEFAULT '',
  kias_number TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nakaz10_staff ON nakaz10_cases(staff_id, updated_at);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  passport_info TEXT NOT NULL DEFAULT '',
  rnokpp TEXT NOT NULL DEFAULT '',
  rnokpp_status TEXT NOT NULL DEFAULT '',
  birth_date TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  bureau_id TEXT NOT NULL DEFAULT '',
  staff_id TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  full_name_lower TEXT NOT NULL DEFAULT '',
  sort_name TEXT NOT NULL DEFAULT '',
  phone_digits TEXT NOT NULL DEFAULT '',
  phone_tail9 TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(full_name);
CREATE INDEX IF NOT EXISTS idx_clients_sort ON clients(sort_name, id);
CREATE INDEX IF NOT EXISTS idx_clients_full_name_lower ON clients(full_name_lower);
CREATE INDEX IF NOT EXISTS idx_clients_phone_digits ON clients(phone_digits);
CREATE INDEX IF NOT EXISTS idx_clients_phone_tail9 ON clients(phone_tail9);
CREATE INDEX IF NOT EXISTS idx_clients_rnokpp ON clients(rnokpp);
CREATE INDEX IF NOT EXISTS idx_clients_category ON clients(category);
CREATE INDEX IF NOT EXISTS idx_clients_bureau ON clients(bureau_id, staff_id);
CREATE INDEX IF NOT EXISTS idx_clients_created_by ON clients(created_by);
CREATE INDEX IF NOT EXISTS idx_clients_updated ON clients(updated_at DESC);

CREATE TABLE IF NOT EXISTS client_cases (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  kias_number TEXT NOT NULL DEFAULT '',
  service_type TEXT NOT NULL DEFAULT '',
  law_category TEXT NOT NULL DEFAULT '',
  law_subcategory TEXT NOT NULL DEFAULT '',
  case_title TEXT NOT NULL DEFAULT '',
  assigned_type TEXT NOT NULL DEFAULT 'Працівник',
  bureau_id TEXT NOT NULL DEFAULT '',
  staff_id TEXT NOT NULL DEFAULT '',
  lawyer_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Активна',
  grant_order_num TEXT NOT NULL DEFAULT '',
  grant_order_date TEXT NOT NULL DEFAULT '',
  auth_order_num TEXT NOT NULL DEFAULT '',
  auth_order_date TEXT NOT NULL DEFAULT '',
  auth_bureau_id TEXT NOT NULL DEFAULT '',
  auth_staff_id TEXT NOT NULL DEFAULT '',
  auth_lawyer_name TEXT NOT NULL DEFAULT '',
  replace_order_num TEXT NOT NULL DEFAULT '',
  replace_order_date TEXT NOT NULL DEFAULT '',
  terminate_order_num TEXT NOT NULL DEFAULT '',
  terminate_order_date TEXT NOT NULL DEFAULT '',
  extra_orders_json TEXT NOT NULL DEFAULT '[]',
  dossier_checklist_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  case_year TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT '',
  representative_client_id TEXT NOT NULL DEFAULT '',
  representative_type TEXT NOT NULL DEFAULT '',
  representative_name TEXT NOT NULL DEFAULT '',
  representative_phone TEXT NOT NULL DEFAULT '',
  representative_basis TEXT NOT NULL DEFAULT '',
  intake_channel TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_client_cases_client ON client_cases(client_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_client_cases_kias ON client_cases(kias_number);
CREATE INDEX IF NOT EXISTS idx_client_cases_updated ON client_cases(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_created ON client_cases(created_at DESC, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_year_created ON client_cases(case_year, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_status_created ON client_cases(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_status_auth ON client_cases(status, auth_order_num, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_bureau_status ON client_cases(bureau_id, status);
CREATE INDEX IF NOT EXISTS idx_client_cases_assigned_created ON client_cases(assigned_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_staff ON client_cases(staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_auth_staff ON client_cases(auth_staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_created_by ON client_cases(created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_law_category ON client_cases(law_category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_cases_rep_client_id ON client_cases(representative_client_id);
CREATE INDEX IF NOT EXISTS idx_client_cases_intake_channel ON client_cases(intake_channel, created_at DESC);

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

-- Isolated KIAS BI analytics & quality control tables
CREATE TABLE IF NOT EXISTS kias_imports (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL DEFAULT '',
  uploaded_by_name TEXT NOT NULL DEFAULT '',
  uploaded_at TEXT NOT NULL DEFAULT '',
  import_mode TEXT NOT NULL DEFAULT 'upsert',
  filters_json TEXT NOT NULL DEFAULT '{}',
  total_rows INTEGER NOT NULL DEFAULT 0,
  inserted_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  fixed_issues_count INTEGER NOT NULL DEFAULT 0,
  period_from TEXT NOT NULL DEFAULT '',
  period_to TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS kias_records (
  registration_number TEXT PRIMARY KEY,
  registered_at TEXT NOT NULL DEFAULT '',
  record_year TEXT NOT NULL DEFAULT '',
  record_month TEXT NOT NULL DEFAULT '',
  management TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  bureau TEXT NOT NULL DEFAULT '',
  jurist_name TEXT NOT NULL DEFAULT '',
  jurist_name_lower TEXT NOT NULL DEFAULT '',
  client_characteristics TEXT NOT NULL DEFAULT '',
  client_full_name TEXT NOT NULL DEFAULT '',
  client_full_name_lower TEXT NOT NULL DEFAULT '',
  question_category TEXT NOT NULL DEFAULT '',
  question_summary TEXT NOT NULL DEFAULT '',
  preliminary_review_type TEXT NOT NULL DEFAULT '',
  aid_type TEXT NOT NULL DEFAULT '',
  case_state TEXT NOT NULL DEFAULT '',
  prev_case_state TEXT NOT NULL DEFAULT '',
  state_changed_at TEXT NOT NULL DEFAULT '',
  written_file_url TEXT NOT NULL DEFAULT '',
  consultation_unit TEXT NOT NULL DEFAULT '',
  kias_case_id TEXT NOT NULL DEFAULT '',
  kias_url TEXT NOT NULL DEFAULT '',
  quality_flags TEXT NOT NULL DEFAULT '',
  quality_severity TEXT NOT NULL DEFAULT 'ok',
  issues_count INTEGER NOT NULL DEFAULT 0,
  review_status TEXT NOT NULL DEFAULT '',
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT '',
  last_import_id TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_kias_date ON kias_records(registered_at DESC, registration_number DESC);
CREATE INDEX IF NOT EXISTS idx_kias_year_month ON kias_records(record_year, record_month);
CREATE INDEX IF NOT EXISTS idx_kias_jurist ON kias_records(jurist_name_lower, registered_at DESC);
CREATE INDEX IF NOT EXISTS idx_kias_bureau_aid ON kias_records(bureau, aid_type, record_year);
CREATE INDEX IF NOT EXISTS idx_kias_state ON kias_records(case_state, registered_at DESC);
CREATE INDEX IF NOT EXISTS idx_kias_severity ON kias_records(quality_severity, jurist_name_lower, registered_at DESC);
CREATE INDEX IF NOT EXISTS idx_kias_review ON kias_records(review_status, jurist_name_lower);
CREATE INDEX IF NOT EXISTS idx_kias_dup ON kias_records(registered_at, client_full_name_lower, aid_type, question_category);
CREATE INDEX IF NOT EXISTS idx_kias_import_id ON kias_records(last_import_id);
