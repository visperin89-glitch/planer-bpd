-- Міграція БД D1 для справ БВПД: вид правничої послуги, призначення (Працівник/Адвокат), ПІБ адвоката
ALTER TABLE client_cases ADD COLUMN service_type TEXT NOT NULL DEFAULT '';
ALTER TABLE client_cases ADD COLUMN assigned_type TEXT NOT NULL DEFAULT 'Працівник';
ALTER TABLE client_cases ADD COLUMN lawyer_name TEXT NOT NULL DEFAULT '';
ALTER TABLE client_cases ADD COLUMN auth_lawyer_name TEXT NOT NULL DEFAULT '';
