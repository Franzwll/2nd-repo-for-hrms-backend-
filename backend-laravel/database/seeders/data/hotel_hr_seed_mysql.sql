-- ============================================================================
-- Hotel & Restaurant HR1 - Seed Data (MySQL 8.0+)
-- Revision: matches schema rev 2.3 (42 tables)
-- Source: frontend/src/data/*.ts fixtures (hr, jobs, applicants, requisitions,
--         hires, ess, users, records, company) so the initial UI stays
--         recognizable during migration. See PRD Section 11.
-- Notes:
--   * Foreign keys are disabled at the start; inserts are still ordered so the
--     data is referentially consistent.
--   * All system users share the password hash for "Oxford@2026" (bcrypt,
--     cost 10). Regenerate with the application on first boot if desired.
--   * positions.filled_count / job_posts.filled_count / employees.onboarding_complete
--     are derived counters kept consistent with the seeded rows.
-- ============================================================================

-- Self-contained: run against the database created by the schema script.
USE `hotel_hr`;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS=0;

-- ---------------------------------------------------------------------------
-- Domain 1: Organization & Core HCM
-- ---------------------------------------------------------------------------

-- departments (ids 1-9)
INSERT INTO `departments` (`department_id`, `code`, `name`, `description`, `head_employee_id`, `budget`) VALUES
(1, 'DEP-FO', 'Front Office', 'Front Desk, Concierge, Reservations, Guest Services', NULL, 2800000.00),
(2, 'DEP-FB', 'Food & Beverage', 'Dining Room, Bar Operations, Room Service', NULL, 3500000.00),
(3, 'DEP-KC', 'Kitchen / Culinary', 'Main Hotel Kitchen, Banquet Catering, Pastry', NULL, 4200000.00),
(4, 'DEP-HK', 'Housekeeping', 'Guestroom Operations, Linen & Laundry, Public Areas', NULL, 2400000.00),
(5, 'DEP-HR', 'Administration / HR', 'Human Resources, Accounting, General Maintenance', NULL, 3100000.00),
(6, 'DEP-SEC', 'Security', 'Guest and property security, patrol operations', NULL, 900000.00),
(7, 'DEP-WEL', 'Wellness', 'Spa, gym, and wellness centre services', NULL, 700000.00),
(8, 'DEP-FIN', 'Finance', 'Accounting, payables, receivables, month-end close', NULL, 1100000.00),
(9, 'DEP-ENG', 'Engineering', 'Building maintenance, preventive maintenance, facilities', NULL, 1300000.00);

-- salary_grades (ids 1-7)
INSERT INTO `salary_grades` (`salary_grade_id`, `code`, `title`, `min_salary`, `max_salary`, `currency_code`, `level`, `notes`) VALUES
(1, 'SG-01', 'Entry Rank & File', 14000.00, 17000.00, 'PHP', 'Rank & File', 'Housekeeping attendants, utility crew'),
(2, 'SG-05', 'Standard Rank & File', 18000.00, 22000.00, 'PHP', 'Rank & File', 'Front desk receptionist, line cooks'),
(3, 'SG-08', 'Senior Rank & File', 22000.00, 26000.00, 'PHP', 'Rank & File', 'HR assistant, senior receptionist'),
(4, 'SG-10', 'Junior Supervisory', 26000.00, 32000.00, 'PHP', 'Supervisory', 'Floor supervisor, guest relations supervisor'),
(5, 'SG-12', 'Senior Supervisory', 32000.00, 40000.00, 'PHP', 'Supervisory', 'Pastry chef supervisor, assistant manager'),
(6, 'SG-15', 'Department Manager', 45000.00, 60000.00, 'PHP', 'Managerial', 'Front office manager, executive housekeeper'),
(7, 'SG-18', 'Executive Director', 65000.00, 90000.00, 'PHP', 'Executive', 'F&B Director, HR Manager, GM');

-- positions (ids 1-26)
INSERT INTO `positions` (`position_id`, `position_code`, `title`, `department_id`, `salary_grade_id`, `level`, `headcount`, `filled_count`) VALUES
(1, 'POS-001', 'Front Desk Receptionist', 1, 2, 'Rank & File', 8, 3),
(2, 'POS-002', 'Guest Relations Officer', 1, 4, 'Supervisory', 3, 2),
(3, 'POS-003', 'Restaurant Server', 2, 1, 'Rank & File', 12, 1),
(4, 'POS-004', 'Bartender', 2, 1, 'Rank & File', 4, 1),
(5, 'POS-005', 'Line Cook', 3, 2, 'Rank & File', 10, 1),
(6, 'POS-006', 'Pastry Chef', 3, 5, 'Supervisory', 2, 1),
(7, 'POS-007', 'Housekeeping Attendant', 4, 1, 'Rank & File', 18, 3),
(8, 'POS-008', 'HR Assistant', 5, 3, 'Rank & File', 3, 2),
(9, 'POS-009', 'General Manager', 5, 7, 'Executive', 1, 1),
(10, 'POS-010', 'Front Office Manager', 1, 6, 'Managerial', 1, 1),
(11, 'POS-011', 'F&B Director', 2, 7, 'Executive', 1, 1),
(12, 'POS-012', 'Executive Chef', 3, 7, 'Executive', 1, 1),
(13, 'POS-013', 'Executive Housekeeper', 4, 6, 'Managerial', 1, 1),
(14, 'POS-014', 'HR & Administration Manager', 5, 7, 'Managerial', 1, 1),
(15, 'POS-015', 'Floor Supervisor', 4, 4, 'Supervisory', 2, 1),
(16, 'POS-016', 'HR Officer', 5, 4, 'Supervisory', 2, 1),
(17, 'POS-017', 'Accounting Supervisor', 5, 4, 'Supervisory', 1, 1),
(18, 'POS-018', 'Security Officer', 6, 1, 'Rank & File', 6, 4),
(19, 'POS-019', 'Security Supervisor', 6, 4, 'Supervisory', 1, 1),
(20, 'POS-020', 'Spa Therapist', 7, 2, 'Rank & File', 4, 2),
(21, 'POS-021', 'Wellness / Gym Attendant', 7, 1, 'Rank & File', 2, 1),
(22, 'POS-022', 'Accounting Assistant', 8, 3, 'Rank & File', 2, 1),
(23, 'POS-023', 'Finance Officer', 8, 5, 'Supervisory', 1, 1),
(24, 'POS-024', 'Maintenance Technician', 9, 2, 'Rank & File', 5, 3),
(25, 'POS-025', 'Engineering Supervisor', 9, 4, 'Supervisory', 1, 1),
(26, 'POS-026', 'Electrician', 9, 2, 'Rank & File', 2, 1);

-- employees (ids 1-37; supervisors assigned via UPDATE after insert)
INSERT INTO `employees` (
  `employee_id`, `employee_code`, `first_name`, `middle_name`, `last_name`, `email`, `personal_email`,
  `phone`, `address`, `birth_date`, `gender`, `civil_status`, `nationality`,
  `sss_number`, `philhealth_number`, `pagibig_number`, `tin_number`,
  `position_id`, `department_id`, `employment_type`, `date_hired`, `supervisor_employee_id`,
  `status`, `onboarding_complete`, `salary_grade_id`, `employee_record_last_updated_at`, `salary_step`
) VALUES
(1,  'EMP-0001', 'Ana',        'M.',  'Ramos',        'ana.ramos@oxfordsuites.com.ph',           NULL, '0917 100 1001', 'Makati City',                 '1986-05-14', 'Female', 'Married',   'Filipino', NULL, NULL, NULL, NULL, 10, 1, 'Regular',      '2019-02-11', NULL, 'Active', 1, 6, '2026-01-10', 'Step 3'),
(2,  'EMP-0002', 'Gabriel',    'S.',  'Mendoza',      'gabriel.mendoza@oxfordsuites.com.ph',      NULL, '0917 100 1002', 'Makati City',                 '1979-11-02', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 11, 2, 'Regular',      '2018-06-04', NULL, 'Active', 1, 7, '2025-11-02', 'Step 4'),
(3,  'EMP-0003', 'Lourdes',    'B.',  'Bautista',     'lourdes.bautista@oxfordsuites.com.ph',     NULL, '0917 100 1003', 'Quezon City',                 '1971-03-27', 'Female', 'Married',   'Filipino', NULL, NULL, NULL, NULL, 13, 4, 'Regular',      '2017-11-20', NULL, 'Active', 1, 6, '2012-06-15', 'Step 3'),
(4,  'EMP-0004', 'Camille',    'T.',  'Ortega',       'camille.ortega@oxfordsuites.com.ph',       NULL, '0917 664 2219', 'Makati City',                 '2001-02-09', 'Female', 'Single',    'Filipino', NULL, NULL, NULL, NULL, 2,  1, 'Probationary', '2026-08-04', NULL, 'Active', 0, 4, '2026-01-14', 'Step 1'),
(5,  'EMP-0005', 'Kevin',      'D.',  'Dela Cruz',    'kevin.delacruz@oxfordsuites.com.ph',       NULL, '0921 774 9903', '14 Kalayaan Ave, Makati City', '1998-08-17', 'Male',   'Single',    'Filipino', '34-1234567-8', '12-345678901-2', '1234-5678-9012', '123-456-789', 5, 3, 'Probationary', '2026-04-15', NULL, 'Active', 0, 2, '2026-01-20', 'Step 2'),
(6,  'EMP-0006', 'Marjun',     'V.',  'Devera',       'marjun.devera@oxfordsuites.com.ph',        NULL, '0917 664 2219', 'Pasay City',                  '1999-12-03', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 3,  2, 'Regular',      '2025-09-16', NULL, 'Active', 1, 1, '2011-03-30', 'Step 1'),
(7,  'EMP-0007', 'Juan',       'C.',  'Dela Cruz',    'juan.delacruz@oxfordsuites.com.ph',        NULL, '0917 100 1007', 'Makati City',                 '1982-06-21', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 14, 5, 'Regular',      '2016-01-18', NULL, 'Active', 1, 7, '2024-08-08', 'Step 3'),
(8,  'EMP-0008', 'Rosa',       'P.',  'Aquino',       'rosa.aquino@oxfordsuites.com.ph',          NULL, '0917 100 1008', 'Taguig City',                 '1990-01-30', 'Female', 'Married',   'Filipino', NULL, NULL, NULL, NULL, 15, 4, 'Regular',      '2021-05-03', NULL, 'Active', 1, 4, '2025-05-19', 'Step 2'),
(9,  'EMP-0009', 'Ricardo',    'A.',  'Villanueva',   'ricardo.villanueva@oxfordsuites.com.ph',   NULL, '0917 100 1009', 'Makati City',                 '1975-09-12', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 9,  5, 'Regular',      '2015-03-02', NULL, 'Active', 1, 7, NULL, 'Step 5'),
(10, 'EMP-0010', 'Marco',      'D.',  'Santos',       'marco.santos@oxfordsuites.com.ph',         NULL, '0917 100 1010', 'Mandaluyong City',            '1980-04-25', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 12, 3, 'Regular',      '2017-07-10', NULL, 'Active', 1, 7, NULL, 'Step 4'),
(11, 'EMP-0011', 'Maria',      'L.',  'Lim',          'maria.lim@oxfordsuites.com.ph',            NULL, '0917 100 1011', 'Makati City',                 '1993-10-08', 'Female', 'Single',    'Filipino', NULL, NULL, NULL, NULL, 16, 5, 'Regular',      '2020-02-03', NULL, 'Active', 1, 4, NULL, 'Step 2'),
(12, 'EMP-0012', 'Paolo',      'R.',  'Cruz',         'paolo.cruz@oxfordsuites.com.ph',           NULL, '0917 100 1012', 'Pasig City',                  '1988-07-15', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 17, 5, 'Regular',      '2019-08-19', NULL, 'Active', 1, 4, NULL, 'Step 2'),
(13, 'EMP-0013', 'Bianca',     'S.',  'Soriano',      'bianca.soriano@oxfordsuites.com.ph',       NULL, '0912 345 6789', 'Manila',                     '2000-04-22', 'Female', 'Single',    'Filipino', NULL, NULL, NULL, NULL, 1,  1, 'Probationary', '2026-08-04', NULL, 'Active', 0, 2, NULL, 'Step 1'),
(14, 'EMP-0014', 'Jompaks',    'B.',  'Berdugo',      'jompaks.berdugo@oxfordsuites.com.ph',      NULL, '0933 552 1180', 'Parañaque City',              '1996-09-05', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 4,  2, 'Probationary', '2026-03-01', NULL, 'Active', 1, 1, NULL, 'Step 1'),
(15, 'EMP-0015', 'Angelo',     'T.',  'Torres',       'angelo.torres@oxfordsuites.com.ph',        NULL, '0917 220 5541', 'Makati City',                 '1999-03-18', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 1,  1, 'Probationary', '2026-05-11', NULL, 'Active', 0, 2, NULL, 'Step 1'),
(16, 'EMP-0016', 'Ligaya',     'S.',  'Santos',       'ligaya.santos@oxfordsuites.com.ph',        NULL, '0918 663 2201', 'Caloocan City',               '1987-12-11', 'Female', 'Married',   'Filipino', NULL, NULL, NULL, NULL, 7,  4, 'Probationary', '2026-02-20', NULL, 'Active', 0, 1, NULL, 'Step 1'),
(17, 'EMP-0017', 'Michael',    'R.',  'Reyes',        'michael.reyes@oxfordsuites.com.ph',        NULL, '0920 441 8873', 'Quezon City',                 '2002-01-27', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 8,  5, 'Probationary', '2026-06-01', NULL, 'Active', 0, 3, NULL, 'Step 1'),
(18, 'EMP-0018', 'Patricia',   'G.',  'Gomez',        'patricia.gomez@oxfordsuites.com.ph',       NULL, '0917 903 2245', 'Makati City',                 '1991-06-09', 'Female', 'Married',   'Filipino', NULL, NULL, NULL, NULL, 6,  3, 'Regular',      '2025-06-02', NULL, 'Active', 1, 5, NULL, 'Step 2'),
(19, 'EMP-0019', 'Ernesto',    'V.',  'Villar',       'ernesto.villar@oxfordsuites.com.ph',       NULL, '0921 556 7743', 'Manila',                      '1985-05-30', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 7,  4, 'Regular',      '2025-03-19', NULL, 'Active', 1, 1, NULL, 'Step 2'),
(20, 'EMP-0020', 'Grace',      'P.',  'Panganiban',   'grace.panganiban@oxfordsuites.com.ph',     NULL, '0917 332 8890', 'Makati City',                 '1997-02-14', 'Female', 'Single',    'Filipino', NULL, NULL, NULL, NULL, 2,  1, 'Regular',      '2025-11-10', NULL, 'Active', 0, 4, NULL, 'Step 1'),
(21, 'EMP-0021', 'Noel',       'F.',  'Fajardo',      'noel.fajardo@oxfordsuites.com.ph',         NULL, '0918 774 3320', 'Valenzuela City',             '1984-10-19', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 8,  5, 'Regular',      '2025-01-27', NULL, 'Active', 1, 3, NULL, 'Step 2'),
(22, 'EMP-0022', 'Miguel',      'T.',  'Torres',       'miguel.torres@oxfordsuites.com.ph',        NULL, '0917 442 1177', 'Makati City',                 '1998-11-25', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 1,  1, 'Probationary', '2026-05-04', NULL, 'Active', 0, 2, NULL, 'Step 1'),
(23, 'EMP-0023', 'Andrea',     'L.',  'Lim',          'andrea.lim@oxfordsuites.com.ph',           NULL, '0917 883 5566', 'Mandaluyong City',            '1999-08-02', 'Female', 'Single',    'Filipino', NULL, NULL, NULL, NULL, 7,  4, 'Probationary', '2026-03-06', NULL, 'Active', 0, 1, NULL, 'Step 1'),
(24, 'EMP-0024', 'Ramon',      'D.',  'Aquino',       'ramon.aquino@oxfordsuites.com.ph',         NULL, '0917 555 2401', 'Makati City',                 '1988-04-12', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 18, 6, 'Regular',      '2021-08-15', NULL, 'Active', 1, 1, NULL, 'Step 2'),
(25, 'EMP-0025', 'Jose',       'M.',  'Rizal',        'jose.rizal@oxfordsuites.com.ph',           NULL, '0917 555 2402', 'Pasay City',                  '1992-07-20', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 18, 6, 'Regular',      '2023-02-10', NULL, 'Active', 1, 1, NULL, 'Step 1'),
(26, 'EMP-0026', 'Mario',      'S.',  'Santos',       'mario.santos@oxfordsuites.com.ph',         NULL, '0917 555 2403', 'Taguig City',                 '1995-11-05', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 18, 6, 'Probationary', '2025-09-01', NULL, 'Active', 0, 1, NULL, 'Step 1'),
(27, 'EMP-0027', 'Dante',      'R.',  'Cruz',         'dante.cruz@oxfordsuites.com.ph',           NULL, '0917 555 2404', 'Makati City',                 '1980-01-30', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 19, 6, 'Regular',      '2019-05-20', NULL, 'Active', 1, 4, NULL, 'Step 3'),
(28, 'EMP-0028', 'Lorna',      'V.',  'Dizon',        'lorna.dizon@oxfordsuites.com.ph',          NULL, '0917 555 2405', 'Mandaluyong City',            '1994-03-17', 'Female', 'Single',    'Filipino', NULL, NULL, NULL, NULL, 20, 7, 'Regular',      '2022-06-12', NULL, 'Active', 1, 2, NULL, 'Step 2'),
(29, 'EMP-0029', 'Jenny',      'P.',  'Lim',          'jenny.lim@oxfordsuites.com.ph',            NULL, '0917 555 2406', 'Makati City',                 '1996-09-25', 'Female', 'Single',    'Filipino', NULL, NULL, NULL, NULL, 20, 7, 'Probationary', '2025-11-01', NULL, 'Active', 0, 2, NULL, 'Step 1'),
(30, 'EMP-0030', 'Carlos',     'J.',  'Mendoza',      'carlos.mendoza@oxfordsuites.com.ph',       NULL, '0917 555 2407', 'Pasig City',                  '1998-12-08', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 21, 7, 'Probationary', '2026-01-15', NULL, 'Active', 0, 1, NULL, 'Step 1'),
(31, 'EMP-0031', 'Rica',       'A.',  'Villanueva',   'rica.villanueva@oxfordsuites.com.ph',      NULL, '0917 555 2408', 'Makati City',                 '1993-05-11', 'Female', 'Married',   'Filipino', NULL, NULL, NULL, NULL, 22, 8, 'Regular',      '2021-03-08', NULL, 'Active', 1, 3, NULL, 'Step 2'),
(32, 'EMP-0032', 'Paola',      'G.',  'Reyes',        'paola.reyes@oxfordsuites.com.ph',          NULL, '0917 555 2409', 'Quezon City',                 '1989-08-19', 'Female', 'Married',   'Filipino', NULL, NULL, NULL, NULL, 23, 8, 'Regular',      '2018-10-01', NULL, 'Active', 1, 5, NULL, 'Step 3'),
(33, 'EMP-0033', 'Enrico',     'B.',  'Santos',       'enrico.santos@oxfordsuites.com.ph',        NULL, '0917 555 2410', 'Caloocan City',               '1987-06-22', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 24, 9, 'Regular',      '2020-04-17', NULL, 'Active', 1, 2, NULL, 'Step 2'),
(34, 'EMP-0034', 'Nardo',      'C.',  'Dela Cruz',    'nardo.delacruz@oxfordsuites.com.ph',       NULL, '0917 555 2411', 'Manila',                      '1991-02-14', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 24, 9, 'Regular',      '2022-09-05', NULL, 'Active', 1, 2, NULL, 'Step 1'),
(35, 'EMP-0035', 'Felipe',     'D.',  'Ramos',        'felipe.ramos@oxfordsuites.com.ph',         NULL, '0917 555 2412', 'Makati City',                 '1999-10-30', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 24, 9, 'Probationary', '2026-02-01', NULL, 'Active', 0, 2, NULL, 'Step 1'),
(36, 'EMP-0036', 'Victor',     'E.',  'Lim',          'victor.lim@oxfordsuites.com.ph',           NULL, '0917 555 2413', 'Pasay City',                  '1984-12-12', 'Male',   'Married',   'Filipino', NULL, NULL, NULL, NULL, 25, 9, 'Regular',      '2017-07-25', NULL, 'Active', 1, 4, NULL, 'Step 3'),
(37, 'EMP-0037', 'Andres',     'F.',  'Bonifacio',    'andres.bonifacio@oxfordsuites.com.ph',     NULL, '0917 555 2414', 'Marikina City',               '1990-05-05', 'Male',   'Single',    'Filipino', NULL, NULL, NULL, NULL, 26, 9, 'Regular',      '2021-12-10', NULL, 'Active', 1, 2, NULL, 'Step 2');

-- assign department heads (circular FK resolved after employee insert)
UPDATE `departments` SET `head_employee_id` = 1  WHERE `department_id` = 1; -- Ana Ramos / Front Office
UPDATE `departments` SET `head_employee_id` = 2  WHERE `department_id` = 2; -- Chef Gabriel Mendoza / F&B
UPDATE `departments` SET `head_employee_id` = 10 WHERE `department_id` = 3; -- Executive Chef Marco / Kitchen
UPDATE `departments` SET `head_employee_id` = 3  WHERE `department_id` = 4; -- Lourdes Bautista / Housekeeping
UPDATE `departments` SET `head_employee_id` = 7  WHERE `department_id` = 5; -- Juan Dela Cruz / Admin & HR
UPDATE `departments` SET `head_employee_id` = 27 WHERE `department_id` = 6; -- Dante Cruz / Security
UPDATE `departments` SET `head_employee_id` = 28 WHERE `department_id` = 7; -- Lorna Dizon / Wellness
UPDATE `departments` SET `head_employee_id` = 32 WHERE `department_id` = 8; -- Paola Reyes / Finance
UPDATE `departments` SET `head_employee_id` = 36 WHERE `department_id` = 9; -- Victor Lim / Engineering

-- assign supervisors
UPDATE `employees` SET `supervisor_employee_id` = 9  WHERE `employee_id` IN (1, 2, 3, 7);
UPDATE `employees` SET `supervisor_employee_id` = 10 WHERE `employee_id` IN (5, 18);
UPDATE `employees` SET `supervisor_employee_id` = 2  WHERE `employee_id` IN (6, 14);
UPDATE `employees` SET `supervisor_employee_id` = 3  WHERE `employee_id` IN (8, 16, 19);
UPDATE `employees` SET `supervisor_employee_id` = 7  WHERE `employee_id` IN (11, 12, 17, 21);
UPDATE `employees` SET `supervisor_employee_id` = 1  WHERE `employee_id` IN (4, 13, 15, 20, 22);
UPDATE `employees` SET `supervisor_employee_id` = 3  WHERE `employee_id` = 23;
UPDATE `employees` SET `supervisor_employee_id` = 27 WHERE `employee_id` IN (24, 25, 26);
UPDATE `employees` SET `supervisor_employee_id` = 28 WHERE `employee_id` IN (29, 30);
UPDATE `employees` SET `supervisor_employee_id` = 32 WHERE `employee_id` IN (31);
UPDATE `employees` SET `supervisor_employee_id` = 36 WHERE `employee_id` IN (33, 34, 35, 37);

-- employee_emergency_contacts (inlined into employees.emergency_contacts_json since Phase 3i)
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":1,"employee_id":5,"name":"Liza Santos","relationship":"Spouse","phone":"0918 222 4410","address":"14 Kalayaan Ave, Makati City","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 5;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":2,"employee_id":1,"name":"Daniel Ramos","relationship":"Spouse","phone":"0917 555 1212","address":"Makati City","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 1;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":3,"employee_id":4,"name":"Lorna Ortega","relationship":"Mother","phone":"0917 888 2323","address":"San Fernando, Pampanga","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 4;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":4,"employee_id":6,"name":"Fely Devera","relationship":"Mother","phone":"0917 777 3434","address":"Pasay City","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 6;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":5,"employee_id":8,"name":"Ramon Aquino","relationship":"Spouse","phone":"0917 666 4545","address":"Taguig City","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 8;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":6,"employee_id":13,"name":"Nelia Soriano","relationship":"Mother","phone":"0912 345 6789","address":"Manila","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 13;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":7,"employee_id":14,"name":"Bert Berdugo","relationship":"Father","phone":"0933 552 1180","address":"Parañaque City","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 14;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":8,"employee_id":15,"name":"Sonia Torres","relationship":"Mother","phone":"0917 220 5541","address":"Makati City","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 15;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":9,"employee_id":16,"name":"Mario Santos","relationship":"Spouse","phone":"0918 663 2201","address":"Caloocan City","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 16;
UPDATE `employees` SET `emergency_contacts_json` = '[{"emergency_contact_id":10,"employee_id":22,"name":"Teresa Torres","relationship":"Mother","phone":"0917 442 1177","address":"Makati City","is_primary":true,"created_at":"2026-10-18 17:06:13","updated_at":"2026-10-18 17:06:13"}]' WHERE `employee_id` = 22;

-- employee_position_history (initial employment event per employee)
INSERT INTO `employee_position_history` (`employee_id`, `effective_date`, `change_type`, `old_position_id`, `new_position_id`, `old_salary_grade_id`, `new_salary_grade_id`, `notes`) VALUES
(1,  '2019-02-11', 'Employment', NULL, 10, NULL, 6, 'Initial hiring as Front Office Manager'),
(2,  '2018-06-04', 'Employment', NULL, 11, NULL, 7, 'Initial hiring as F&B Director'),
(3,  '2017-11-20', 'Employment', NULL, 13, NULL, 6, 'Initial hiring as Executive Housekeeper'),
(4,  '2026-08-04', 'Employment', NULL, 2,  NULL, 4, 'Initial hiring as Guest Relations Officer'),
(5,  '2026-04-15', 'Employment', NULL, 5,  NULL, 2, 'Initial hiring as Line Cook'),
(6,  '2025-09-16', 'Employment', NULL, 3,  NULL, 1, 'Initial hiring as Restaurant Server'),
(7,  '2016-01-18', 'Employment', NULL, 14, NULL, 7, 'Initial hiring as HR & Administration Manager'),
(8,  '2021-05-03', 'Employment', NULL, 15, NULL, 4, 'Initial hiring as Floor Supervisor'),
(9,  '2015-03-02', 'Employment', NULL, 9,  NULL, 7, 'Initial hiring as General Manager'),
(10, '2017-07-10', 'Employment', NULL, 12, NULL, 7, 'Initial hiring as Executive Chef'),
(11, '2020-02-03', 'Employment', NULL, 16, NULL, 4, 'Initial hiring as HR Officer'),
(12, '2019-08-19', 'Employment', NULL, 17, NULL, 4, 'Initial hiring as Accounting Supervisor'),
(13, '2026-08-04', 'Employment', NULL, 1,  NULL, 2, 'Initial hiring as Front Desk Receptionist'),
(14, '2026-03-01', 'Employment', NULL, 4,  NULL, 1, 'Initial hiring as Bartender'),
(15, '2026-05-11', 'Employment', NULL, 1,  NULL, 2, 'Initial hiring as Front Desk Receptionist'),
(16, '2026-02-20', 'Employment', NULL, 7,  NULL, 1, 'Initial hiring as Housekeeping Attendant'),
(17, '2026-06-01', 'Employment', NULL, 8,  NULL, 3, 'Initial hiring as HR Assistant'),
(18, '2025-06-02', 'Employment', NULL, 6,  NULL, 5, 'Initial hiring as Pastry Chef'),
(19, '2025-03-19', 'Employment', NULL, 7,  NULL, 1, 'Initial hiring as Housekeeping Attendant'),
(20, '2025-11-10', 'Employment', NULL, 2,  NULL, 4, 'Initial hiring as Guest Relations Officer'),
(21, '2025-01-27', 'Employment', NULL, 8,  NULL, 3, 'Initial hiring as HR Assistant'),
(22, '2026-05-04', 'Employment', NULL, 1,  NULL, 2, 'Initial hiring as Front Desk Receptionist'),
(23, '2026-03-06', 'Employment', NULL, 7,  NULL, 1, 'Initial hiring as Housekeeping Attendant'),
(24, '2021-08-15', 'Employment', NULL, 18, NULL, 1, 'Initial hiring as Security Officer'),
(25, '2023-02-10', 'Employment', NULL, 18, NULL, 1, 'Initial hiring as Security Officer'),
(26, '2025-09-01', 'Employment', NULL, 18, NULL, 1, 'Initial hiring as Security Officer'),
(27, '2019-05-20', 'Employment', NULL, 19, NULL, 4, 'Initial hiring as Security Supervisor'),
(28, '2022-06-12', 'Employment', NULL, 20, NULL, 2, 'Initial hiring as Spa Therapist'),
(29, '2025-11-01', 'Employment', NULL, 20, NULL, 2, 'Initial hiring as Spa Therapist'),
(30, '2026-01-15', 'Employment', NULL, 21, NULL, 1, 'Initial hiring as Wellness / Gym Attendant'),
(31, '2021-03-08', 'Employment', NULL, 22, NULL, 3, 'Initial hiring as Accounting Assistant'),
(32, '2018-10-01', 'Employment', NULL, 23, NULL, 5, 'Initial hiring as Finance Officer'),
(33, '2020-04-17', 'Employment', NULL, 24, NULL, 2, 'Initial hiring as Maintenance Technician'),
(34, '2022-09-05', 'Employment', NULL, 24, NULL, 2, 'Initial hiring as Maintenance Technician'),
(35, '2026-02-01', 'Employment', NULL, 24, NULL, 2, 'Initial hiring as Maintenance Technician'),
(36, '2017-07-25', 'Employment', NULL, 25, NULL, 4, 'Initial hiring as Engineering Supervisor'),
(37, '2021-12-10', 'Employment', NULL, 26, NULL, 2, 'Initial hiring as Electrician');

-- employee_documents
INSERT INTO `employee_documents` (`employee_id`, `document_code`, `title`, `category`, `file_path`, `mime_type`, `file_size_bytes`, `document_status`, `document_date`, `expiry_date`, `last_updated_at`) VALUES
(5,  'DOC-001', 'BIR Form 2316 (2025)',        'Tax Document',   '/files/emp-0005/doc-001.pdf', 'application/pdf', 245760,  'Available', '2026-01-15', NULL,       '2026-01-15 00:00:00'),
(5,  'DOC-002', 'Certificate of Employment (COE)', 'Employment', '/files/emp-0005/doc-002.pdf', 'application/pdf', 184320,  'Released',  '2026-06-01', NULL,       '2026-06-01 00:00:00'),
(5,  'DOC-003', 'Medical Clearance Certificate', 'Onboarding',    '/files/emp-0005/doc-003.pdf', 'application/pdf', 1258291, 'Submitted', '2026-02-03', NULL,       '2026-02-03 00:00:00'),
(5,  'DOC-004', 'SSS Form E-1',                'Government ID',  '/files/emp-0005/doc-004.pdf', 'application/pdf', 317440,  'Submitted', '2026-02-02', NULL,       '2026-02-02 00:00:00'),
(5,  'DOC-005', 'NBI Clearance (2026)',        'Clearance',      NULL, NULL, NULL, 'Missing', NULL, '2026-08-15', NULL),
(4,  'DOC-101', 'Signed Employment Contract',  'Employment',     '/files/emp-0004/doc-101.pdf', 'application/pdf', 409600,  'Submitted', '2026-08-04', NULL,       '2026-08-04 00:00:00'),
(4,  'DOC-102', 'NBI / Police Clearance',      'Clearance',      '/files/emp-0004/doc-102.pdf', 'application/pdf', 204800,  'Submitted', '2026-07-20', '2027-07-20', '2026-08-04 00:00:00'),
(13, 'DOC-201', 'Signed Employment Contract',  'Employment',     '/files/emp-0013/doc-201.pdf', 'application/pdf', 405504,  'Submitted', '2026-08-04', NULL,       '2026-08-04 00:00:00'),
(1,  'DOC-301', 'Employment Contract (2019)',  'Employment',     '/files/emp-0001/doc-301.pdf', 'application/pdf', 450560,  'Archived',  '2019-02-11', NULL,       '2026-01-10 00:00:00'),
(3,  'DOC-302', 'Archived 201 File',           'Personnel File', '/files/emp-0003/doc-302.pdf', 'application/pdf', 2100000, 'Archived',  '2012-06-15', NULL,       '2012-06-15 00:00:00'),
(6,  'DOC-303', 'Archived 201 File',           'Personnel File', '/files/emp-0006/doc-303.pdf', 'application/pdf', 1950000, 'Archived',  '2011-03-30', NULL,       '2011-03-30 00:00:00');

-- ---------------------------------------------------------------------------
-- Domain 2: Recruitment
-- ---------------------------------------------------------------------------

-- job_posts (ids 1-10). position_id is required and references the Core HR
-- position; slug/title mirror positions.title (kept in sync by the app).
INSERT INTO `job_posts` (
  `job_post_id`, `slug`, `title`, `department_id`, `position_id`, `employment_type`, `schedule`,
  `salary_min`, `salary_max`, `vacancies`, `filled_count`, `posted_date`, `status`, `active`,
  `experience_level`, `education_level`, `summary`, `description`,
  `responsibilities_json`, `qualifications_json`, `skills_json`
) VALUES
(1, 'front-desk-receptionist', 'Front Desk Receptionist', 1, 1, 'Full-time', 'Shifting Schedule', 18000.00, 22000.00, 3, 1, '2026-05-22', 'Open', 1, '1-2 Years', 'Bachelor''s Degree',
 'Welcome guests, manage reservations, answer inquiries, and provide excellent customer service.',
 'We are looking for a friendly and professional Front Desk Receptionist to welcome guests, manage reservations, answer inquiries, and provide excellent customer service. The ideal candidate should have strong communication skills and be able to work in a fast-paced environment.',
 '["Welcome and assist hotel guests.","Process check-in and check-out procedures.","Manage room reservations.","Handle guest inquiries and complaints professionally.","Coordinate with housekeeping and other departments.","Answer phone calls and emails."]',
 '["Bachelor''s degree or College level in Hospitality Management or related field.","Excellent communication and interpersonal skills.","Basic computer skills.","Customer service experience is an advantage.","Willing to work shifts, weekends, and holidays."]',
  '["Customer Service","Communication","Hotel Operations","Problem Solving","Time Management"]'),
(2, 'line-cook', 'Line Cook', 3, 5, 'Full-time', 'Shifting Schedule', 16000.00, 20000.00, 4, 2, '2026-05-18', 'Open', 1, '1-2 Years', 'Vocational / TESDA',
 'Prepare and cook menu items to standard, maintain station cleanliness and food safety compliance.',
 'The Line Cook prepares and plates dishes according to Oxford Suites Makati recipes and standards, maintains a clean and organized station, and observes HACCP food-safety practices at all times.',
 '["Prepare mise en place before each service.","Cook and plate dishes to recipe standards.","Maintain sanitation and food-safety compliance.","Monitor inventory levels of station ingredients.","Support banquet and room-service volume peaks."]',
 '["TESDA NC II in Cookery or equivalent culinary training.","At least 1 year in a hotel or full-service restaurant kitchen.","Valid food handler''s certificate.","Able to work under pressure during peak service."]',
  '["Food Safety","HACCP","Knife Skills","Plating","Teamwork"]'),
(3, 'housekeeping-attendant', 'Housekeeping Attendant', 4, 7, 'Full-time', 'Shifting Schedule', 14000.00, 17000.00, 5, 3, '2026-05-10', 'Open', 1, 'No Experience', 'High School Graduate',
 'Maintain guestroom cleanliness, linen turnover, and public-area presentation to brand standards.',
 'Housekeeping Attendants keep guestrooms and public areas immaculate, restock amenities, and report maintenance issues. Full training is provided for applicants with no prior hotel experience.',
 '["Clean and prepare assigned guestrooms daily.","Replenish linens, towels, and amenities.","Report maintenance and lost-and-found items.","Maintain housekeeping cart and supplies."]',
 '["High School Graduate.","Physically fit and detail-oriented.","Willing to work shifts including weekends and holidays."]',
  '["Attention to Detail","Time Management","Room Turnover","Safety"]'),
(4, 'restaurant-server', 'Restaurant Server', 2, 3, 'Full-time', 'Shifting Schedule', 15000.00, 18000.00, 4, 1, '2026-05-20', 'Open', 1, 'No Experience', 'High School Graduate',
 'Deliver warm, accurate table service across the dining room and banquet operations.',
 'Restaurant Servers take orders, serve food and beverages, and ensure every guest leaves with a memorable dining experience at our all-day dining outlet.',
 '["Greet and seat guests warmly.","Take and relay orders accurately to the kitchen.","Serve food and beverages following service sequence.","Handle billing and guest feedback."]',
 '["High School Graduate; hospitality training an advantage.","Good communication skills in English and Filipino.","Pleasant personality and grooming."]',
  '["Guest Service","Upselling","POS Systems","Communication"]'),
(5, 'bartender', 'Bartender', 2, 4, 'Part-time', 'Night Shift', 16000.00, 19000.00, 2, 0, '2026-05-15', 'Open', 1, '3-5 Years', 'Vocational / TESDA',
 'Craft classic and signature cocktails for the lobby lounge and rooftop bar.',
 'The Bartender prepares beverages to recipe, manages bar inventory, and creates a lively yet refined guest experience at the lounge.',
 '["Prepare cocktails and beverages to standard.","Maintain bar cleanliness and inventory.","Engage guests and recommend pairings.","Observe responsible alcohol service."]',
 '["TESDA Bartending NC II or equivalent.","At least 3 years bar experience in hotels or restaurants.","Knowledge of classic and modern mixology."]',
  '["Mixology","Inventory Control","Guest Engagement","Cash Handling"]'),
(6, 'hr-assistant', 'HR Assistant', 5, 8, 'Full-time', 'Day Shift', 20000.00, 25000.00, 1, 0, '2026-05-08', 'Open', 0, '1-2 Years', 'Bachelor''s Degree',
 'Support recruitment, employee records, and HR document processing.',
 'The HR Assistant supports end-to-end recruitment coordination, 201-file maintenance, and employee request processing for the property.',
 '["Coordinate interview schedules with department heads.","Maintain complete and accurate 201 files.","Process COE and employment verification requests.","Assist in new-hire onboarding documentation."]',
 '["Bachelor''s degree in Psychology, HR, or related field.","At least 1 year HR experience.","Strong organizational and documentation skills."]',
  '["Recruitment","Documentation","MS Office","Confidentiality"]'),
(7, 'security-officer', 'Security Officer', 6, 18, 'Full-time', 'Shifting Schedule', 16000.00, 19000.00, 2, 0, '2026-05-25', 'Open', 1, '1-2 Years', 'High School Graduate',
 'Guard guest floors, lobby posts, and CCTV monitoring on rotating shifts.',
 'Security Officers keep guests, staff, and property safe through roving patrols, access control, and incident reporting across the hotel premises.',
 '["Conduct roving patrols of guest floors and back-of-house.","Enforce access control at lobby and service entrances.","Respond to incidents and prepare blotter reports.","Coordinate with Engineering on safety hazards."]',
 '["High School Graduate; security license (SOSIA) required.","At least 1 year hotel or commercial security experience.","Physically fit and willing to work shifting schedules."]',
  '["Access Control","Patrol","Incident Reporting","CCTV"]'),
(8, 'spa-therapist', 'Spa Therapist', 7, 20, 'Full-time', 'Shifting Schedule', 18000.00, 23000.00, 2, 0, '2026-05-26', 'Open', 1, '1-2 Years', 'Vocational / TESDA',
 'Deliver signature massages and wellness treatments to hotel and walk-in guests.',
 'Spa Therapists perform Filipino hilot, Swedish, and aromatherapy treatments while upselling wellness packages at the Oxford Suites spa.',
 '["Perform massage and body treatments to standard protocols.","Prepare treatment rooms and sterilize tools.","Recommend wellness packages to guests.","Maintain guest treatment records."]',
 '["TESDA NC II in Massage Therapy or equivalent.","At least 1 year spa experience; hotel spa an advantage.","Warm guest-handling skills."]',
  '["Hilot","Swedish Massage","Guest Care","Upselling"]'),
(9, 'accounting-assistant', 'Accounting Assistant', 8, 22, 'Full-time', 'Day Shift', 19000.00, 24000.00, 1, 0, '2026-05-27', 'Open', 1, '1-2 Years', 'Bachelor''s Degree',
 'Handle payables, receivables encoding, and month-end supporting schedules.',
 'The Accounting Assistant supports the Finance Officer with AP/AR encoding, receipt audits from Front Office and F&B outlets, and BIR-ready documentation.',
 '["Encode supplier invoices and outlet remittances.","Reconcile daily revenue reports from Front Office and F&B.","Prepare BIR supporting schedules.","Assist in month-end close."]',
 '["Bachelor''s degree in Accountancy or related field.","At least 1 year accounting experience.","Proficient in MS Excel."]',
  '["Bookkeeping","Reconciliation","MS Excel","Attention to Detail"]'),
(10, 'maintenance-technician', 'Maintenance Technician', 9, 24, 'Full-time', 'Shifting Schedule', 17000.00, 21000.00, 2, 0, '2026-05-28', 'Open', 1, '1-2 Years', 'Vocational / TESDA',
 'Perform preventive maintenance on guestrooms, kitchen equipment, and facilities.',
 'Maintenance Technicians respond to housekeeping and front-office work orders, repair plumbing, HVAC, and electrical faults across the property.',
 '["Respond to guestroom and public-area work orders.","Perform preventive maintenance on HVAC and kitchen equipment.","Troubleshoot minor plumbing and electrical faults.","Log completed work in the facilities tracker."]',
 '["TESDA NC II in Electrical, Refrigeration, or equivalent.","At least 1 year hotel or building maintenance experience.","Willing to be on-call for emergencies."]',
  '["HVAC","Plumbing","Electrical","Preventive Maintenance"]');

-- job_post_platforms (inlined into job_posts.platforms_json)
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 1, "job_post_id": 1, "platform": "Website", "published_at": "2026-10-26 16:10:14", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 2, "job_post_id": 1, "platform": "Facebook", "published_at": "2026-05-22 08:15:00", "status": "unpublished", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 3, "job_post_id": 1, "platform": "Indeed", "published_at": "2026-05-22 09:00:00", "status": "unpublished", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 1;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 4, "job_post_id": 2, "platform": "Website", "published_at": "2026-10-21 07:19:52", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 5, "job_post_id": 2, "platform": "Indeed", "published_at": "2026-05-18 09:30:00", "status": "unpublished", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 2;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 6, "job_post_id": 3, "platform": "Website", "published_at": "2026-05-10 08:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 7, "job_post_id": 3, "platform": "Facebook", "published_at": "2026-05-10 08:20:00", "status": "published", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 3;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 8, "job_post_id": 4, "platform": "Website", "published_at": "2026-05-20 08:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 9, "job_post_id": 4, "platform": "Facebook", "published_at": "2026-05-20 08:30:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 10, "job_post_id": 4, "platform": "Instagram", "published_at": "2026-05-20 09:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 4;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 11, "job_post_id": 5, "platform": "Website", "published_at": "2026-05-15 08:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 12, "job_post_id": 5, "platform": "Instagram", "published_at": "2026-05-15 08:45:00", "status": "published", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 5;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 13, "job_post_id": 6, "platform": "Website", "published_at": "2026-05-08 08:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 14, "job_post_id": 6, "platform": "Indeed", "published_at": "2026-05-08 09:15:00", "status": "published", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 6;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 15, "job_post_id": 7, "platform": "Website", "published_at": "2026-05-25 08:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 16, "job_post_id": 7, "platform": "Facebook", "published_at": "2026-05-25 08:20:00", "status": "published", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 7;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 17, "job_post_id": 8, "platform": "Website", "published_at": "2026-05-26 08:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 18, "job_post_id": 8, "platform": "Facebook", "published_at": "2026-05-26 08:30:00", "status": "published", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 8;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 19, "job_post_id": 9, "platform": "Website", "published_at": "2026-05-27 08:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 20, "job_post_id": 9, "platform": "Indeed", "published_at": "2026-05-27 09:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 9;
UPDATE `job_posts` SET `platforms_json` = '[{"job_post_platform_id": 21, "job_post_id": 10, "platform": "Website", "published_at": "2026-05-28 08:00:00", "status": "published", "created_at": "2026-10-18 17:06:13"}, {"job_post_platform_id": 22, "job_post_id": 10, "platform": "Indeed", "published_at": "2026-05-28 09:15:00", "status": "published", "created_at": "2026-10-18 17:06:13"}]' WHERE `job_post_id` = 10;

-- applicants (ids 1-10)
INSERT INTO `applicants` (`applicant_id`, `applicant_code`, `job_post_id`, `name`, `email`, `phone`, `applied_at`, `fit_score`, `status`, `stage`, `source`, `resume_file_path`, `summary`, `flags_json`) VALUES
(1,  'APP-1032', 1, 'Camille Ortega',     'camille.ortega@email.com',     '0917 664 2219', '2026-07-22 15:47:00', 93.00, 'fit',        'Hired',              'Referral',     '/uploads/resumes/camille_ortega_resume.pdf', 'Referred by Front Office Manager; completed practical assessment with 94%.', '[]'),
(2,  'APP-1033', 6, 'Juan De La Cruz',    'juan.delacruz@email.com',      '0912 345 6789', '2026-07-23 09:31:00', 76.00, 'fit',        'Interview Scheduled', 'Indeed',       '/uploads/resumes/juan_delacruz_resume.pdf',   'Agency recruitment coordinator transitioning to in-house HR.', '[]'),
(3,  'APP-1034', 3, 'Mark Reyes',         'mark.reyes@email.com',         '0908 441 2277', '2026-07-24 11:05:00', 69.00, 'other-role', 'Screened',           'Walk-in',      '/uploads/resumes/mark_reyes_resume.pdf',      'Building maintenance background; endorse to Facilities vacancy.', '["Stronger match: Facilities Maintenance (81%)"]'),
(4,  'APP-1035', 5, 'Jompaks Berdugo',    'jompaks.berdugo@email.com',    '0933 552 1180', '2026-07-24 14:22:00', 84.00, 'fit',        'Assessed',           'Facebook',     '/uploads/resumes/jompaks_berdugo_resume.pdf',  'Rooftop bar experience with strong signature-cocktail portfolio.', '[]'),
(5,  'APP-1036', 2, 'Kevin Dela Cruz',    'kevin.delacruz@email.com',     '0921 774 9903', '2026-07-24 16:48:00', 91.00, 'fit',        'Offer',              'Online Portal', '/uploads/resumes/kevin_delacruz_resume.pdf',   'Certified cook with four years hot-kitchen experience across two hotel outlets.', '[]'),
(6,  'APP-1037', 2, 'Elena Torres',       'elena.torres@email.com',       '0918 220 3341', '2026-07-25 19:02:00', 22.00, 'not-fit',    'Rejected',           'Online Portal', '/uploads/resumes/elena_torres_resume.pdf',     'Clerical background with no hospitality or culinary entities detected.', '["No culinary certification","No kitchen experience detected"]'),
(7,  'APP-1038', 3, 'Princess Mabangis',  'princess.mabangis@email',      '0912 345',      '2026-07-25 20:10:00', 58.00, 'credential', 'Screened',           'Walk-in',      '/uploads/resumes/princess_mabangis_resume.pdf', 'Relevant housekeeping experience but contact details failed NER validation.', '["Malformed email address","Incomplete phone number","Job position typo on application form"]'),
(8,  'APP-1039', 1, 'Kanor Ornak',        'kanor.ornak@email.com',        '0905 118 7742', '2026-07-25 21:12:00', 74.00, 'other-role', 'Screened',           'Indeed',       '/uploads/resumes/kanor_ornak_resume.pdf',      'Retail and cafe service background; better aligned to F&B service roles.', '["Stronger match: Restaurant Server (86%)"]'),
(9,  'APP-1040', 4, 'Marjun Devera',      'marjun.devera@email.com',      '0917 664 2219', '2026-07-25 22:40:00', 88.00, 'fit',        'Screened',           'Referral',     '/uploads/resumes/marjun_devera_resume.pdf',    'Strong dining-room service background with banquet exposure.', '[]'),
(10, 'APP-1041', 1, 'Bianca Soriano',     'bianca.soriano@email.com',     '0912 345 6789', '2026-07-25 23:15:00', 96.00, 'fit',        'Interview Scheduled', 'Online Portal', '/uploads/resumes/bianca_soriano_resume.pdf',   'Three years front office experience at a 4-star property, PMS proficient, complete credentials.', '[]');

-- applicant_screenings (consolidated screening entities and scores inlined)
INSERT INTO `applicant_screenings` (`screening_id`, `applicant_id`, `job_post_id`, `processing_status`, `screening_result`, `match_score`, `resume_match_score`, `score_breakdown_json`, `entities_json`, `processed_at`) VALUES
(1,  1,  1, 'PROCESSED', 'fit',        93.00, 93.00, '{"skills":{"weight":0.4,"earned":37,"max":40},"experience":{"weight":0.3,"earned":28,"max":30},"education":{"weight":0.2,"earned":19,"max":20},"certifications":{"weight":0.1,"earned":9,"max":10}}',  '[{"label":"SKILL","value":"Guest Relations"},{"label":"CERT","value":"TESDA Front Office NC II"},{"label":"EDU","value":"BS Tourism"}]',                                                                                                                 '2026-07-22 15:47:00'),
(2,  2,  6, 'PROCESSED', 'fit',        76.00, 76.00, '{"skills":{"weight":0.4,"earned":28,"max":40},"experience":{"weight":0.3,"earned":23,"max":30},"education":{"weight":0.2,"earned":18,"max":20},"certifications":{"weight":0.1,"earned":7,"max":10}}',  '[{"label":"SKILL","value":"Recruitment"},{"label":"EDU","value":"BS Psychology"},{"label":"ORG","value":"Metro Staffing"}]',                                                                                                                          '2026-07-23 09:31:00'),
(3,  3,  3, 'PROCESSED', 'other-role', 69.00, 69.00, '{"skills":{"weight":0.4,"earned":24,"max":40},"experience":{"weight":0.3,"earned":21,"max":30},"education":{"weight":0.2,"earned":14,"max":20},"certifications":{"weight":0.1,"earned":10,"max":10}}', '[{"label":"SKILL","value":"Maintenance"},{"label":"SKILL","value":"Laundry Operations"}]',                                                                                                                        '2026-07-24 11:05:00'),
(4,  4,  5, 'PROCESSED', 'fit',        84.00, 84.00, '{"skills":{"weight":0.4,"earned":32,"max":40},"experience":{"weight":0.3,"earned":25,"max":30},"education":{"weight":0.2,"earned":17,"max":20},"certifications":{"weight":0.1,"earned":10,"max":10}}', '[{"label":"SKILL","value":"Mixology"},{"label":"CERT","value":"TESDA Bartending NC II"},{"label":"ORG","value":"Sky Lounge BGC"}]',                                                                                     '2026-07-24 14:22:00'),
(5,  5,  2, 'PROCESSED', 'fit',        91.00, 91.00, '{"skills":{"weight":0.4,"earned":36,"max":40},"experience":{"weight":0.3,"earned":27,"max":30},"education":{"weight":0.2,"earned":18,"max":20},"certifications":{"weight":0.1,"earned":10,"max":10}}', '[{"label":"SKILL","value":"Hot Kitchen"},{"label":"CERT","value":"TESDA Cookery NC II"},{"label":"CERT","value":"Food Handler"},{"label":"ORG","value":"Seaside Grill"}]',                                      '2026-07-24 16:48:00'),
(6,  6,  2, 'PROCESSED', 'not-fit',    22.00, 22.00, '{"skills":{"weight":0.4,"earned":8,"max":40},"experience":{"weight":0.3,"earned":6,"max":30},"education":{"weight":0.2,"earned":6,"max":20},"certifications":{"weight":0.1,"earned":2,"max":10}}',     '[{"label":"SKILL","value":"Data Entry"},{"label":"EDU","value":"BS Accountancy"}]',                                                                                                                                     '2026-07-25 19:02:00'),
(7,  7,  3, 'PROCESSED', 'credential', 58.00, 58.00, '{"skills":{"weight":0.4,"earned":24,"max":40},"experience":{"weight":0.3,"earned":18,"max":30},"education":{"weight":0.2,"earned":10,"max":20},"certifications":{"weight":0.1,"earned":6,"max":10}}',  '[{"label":"SKILL","value":"Room Turnover"},{"label":"ORG","value":"Sunrise Inn"}]',                                                                                                                                    '2026-07-25 20:10:00'),
(8,  8,  4, 'PROCESSED', 'other-role', 74.00, 74.00, '{"skills":{"weight":0.4,"earned":26,"max":40},"experience":{"weight":0.3,"earned":22,"max":30},"education":{"weight":0.2,"earned":16,"max":20},"certifications":{"weight":0.1,"earned":10,"max":10}}', '[{"label":"SKILL","value":"Cash Handling"},{"label":"SKILL","value":"Inventory"},{"label":"ORG","value":"Cafe Verde"},{"label":"EDU","value":"College Level"}]',                                                     '2026-07-25 21:12:00'),
(9,  9,  4, 'PROCESSED', 'fit',        88.00, 88.00, '{"skills":{"weight":0.4,"earned":34,"max":40},"experience":{"weight":0.3,"earned":26,"max":30},"education":{"weight":0.2,"earned":18,"max":20},"certifications":{"weight":0.1,"earned":10,"max":10}}', '[{"label":"SKILL","value":"Table Service"},{"label":"SKILL","value":"POS Systems"},{"label":"ORG","value":"Bistro Manila"},{"label":"EDU","value":"HRM Vocational"}]',                                               '2026-07-25 22:40:00'),
(10, 10, 1, 'PROCESSED', 'fit',        96.00, 96.00, '{"skills":{"weight":0.4,"earned":38,"max":40},"experience":{"weight":0.3,"earned":28,"max":30},"education":{"weight":0.2,"earned":20,"max":20},"certifications":{"weight":0.1,"earned":10,"max":10}}', '[{"label":"SKILL","value":"Guest Relations"},{"label":"SKILL","value":"Opera PMS"},{"label":"ORG","value":"Grand Horizon Hotel"},{"label":"EDU","value":"BS Hospitality Management"},{"label":"CERT","value":"TESDA Front Office NC II"}]', '2026-07-25 23:15:00');

-- facilities (restored table)
INSERT IGNORE INTO `facilities` (`facility_id`, `name`, `type`, `location`, `capacity`, `icon`, `description`, `is_active`) VALUES
(1, 'Room 1', 'On-site', 'Oxford Suites Makati, HR Office, 3rd Floor', 1, 'room', 'Primary on-site interview room with guest-facing setup.', 1),
(2, 'Room 2', 'On-site', 'Oxford Suites Makati, HR Office, 3rd Floor', 1, 'room', 'Secondary on-site interview room for panel interviews.', 1),
(3, 'Room 3', 'On-site', 'Oxford Suites Makati, HR Office, 3rd Floor', 2, 'room', 'Practical demonstration room for hands-on assessments.', 1),
(4, 'Online Interview', 'Virtual', 'meet.oxfordsuites.ph/interview-room', 5, 'online', 'Virtual interview room hosted on the company meeting platform.', 1);

-- interviews
INSERT INTO `interviews` (`interview_id`, `interview_code`, `applicant_id`, `scheduled_date`, `scheduled_time`, `mode`, `interviewer_employee_id`, `interviewer_name`, `status`) VALUES
(1, 'INT-201', 10, '2026-07-28', '09:00:00', 'On-site',  1, 'Ana Ramos',            'Scheduled'),
(2, 'INT-202', 2,  '2026-07-28', '13:30:00', 'Virtual',  7, 'Juan Dela Cruz',       'Scheduled'),
(3, 'INT-203', 4,  '2026-07-29', '16:00:00', 'On-site',  2, 'Chef Gabriel Mendoza', 'Scheduled'),
(4, 'INT-204', 5,  '2026-07-30', '10:00:00', 'On-site',  2, 'Chef Gabriel Mendoza', 'Completed'),
(5, 'INT-205', 9,  '2026-07-31', '14:00:00', 'On-site',  1, 'Ana Ramos',            'Scheduled');

-- applicant_evaluations (interview_assessment)
INSERT INTO `applicant_evaluations` (`evaluation_id`, `eval_type`, `original_id`, `applicant_id`, `assessor_user_id`, `evaluation_date`, `scores_json`, `total_score`, `outcome`, `remarks`) VALUES
(1, 'interview_assessment', 1, 1, 2, '2026-07-23', '{"Guest Service Orientation":19,"Communication Skills":18,"Technical / Practical Skill":20,"Grooming & Professionalism":18,"Availability & Flexibility":19}', 94.00, 'Recommended', 'Practical front desk simulation passed with 94%. Advanced to job offer.'),
(2, 'interview_assessment', 2, 5, 2, '2026-07-26', '{"Guest Service Orientation":16,"Communication Skills":17,"Technical / Practical Skill":18,"Grooming & Professionalism":16,"Availability & Flexibility":15}', 82.00, 'Recommended', 'Cook test assessment passed; solid knife skills and station timing.'),
(3, 'interview_assessment', 3, 4, 2, '2026-07-27', '{"Guest Service Orientation":17,"Communication Skills":18,"Technical / Practical Skill":19,"Grooming & Professionalism":17,"Availability & Flexibility":17}', 88.00, 'Recommended', 'Mixology practical assessment passed with 88%.');

-- ---------------------------------------------------------------------------
-- Domain 3: Hiring & Onboarding
-- ---------------------------------------------------------------------------

-- requisitions (position_id NULL where the position is not yet in the master;
-- position_title is the snapshot)
INSERT INTO `requisitions` (`requisition_id`, `requisition_code`, `position_id`, `position_title`, `department_id`, `requested_by_user_id`, `requested_count`, `urgency`, `justification`, `status`, `requested_at`, `converted_job_post_id`) VALUES
(1,  'REQ-1001', 1,  'Front Desk Receptionist',   1, NULL, 2, 'High',   'Two front desk associates are due to transition to the Guest Relations team next month, and occupancy is trending up for the coming peak season. Backfilling now avoids a coverage gap on the AM/PM shift rotation.', 'Pending',   '2024-05-02', 1),
(2,  'REQ-1002', 7,  'Housekeeping Attendant',    4, NULL, 3, 'Urgent', 'Room turnover times have slipped past the 30-minute SLA due to persistent understaffing. Three additional attendants are needed to restore standard turnaround ahead of the group bookings arriving this quarter.', 'Pending',   '2024-05-05', 3),
(3,  'REQ-1003', 5,  'Line Cook',                 3, NULL, 1, 'Normal', 'The kitchen brigade is short one station cook following a resignation. A replacement hire keeps the current menu rotation and banquet commitments fully staffed.', 'Pending',   '2024-05-08', 2),
(4,  'REQ-1004', 4,  'Bartender',                 2, NULL, 1, 'Normal', 'The lobby bar needs weekend coverage now that the extended happy-hour promotion has launched.', 'Pending',   '2024-05-11', 5),
(5,  'REQ-1005', NULL, 'Security Officer',        6, NULL, 2, 'High',   'Perimeter patrol shifts are currently single-manned; two additional officers restore the standard two-person rotation.', 'Done',      '2024-04-20', NULL),
(6,  'REQ-1006', NULL, 'Spa Therapist',           7, NULL, 1, 'Low',    'Guest demand for spa bookings has grown following the new wellness package launch.', 'Pending',   '2024-05-14', NULL),
(7,  'REQ-1007', NULL, 'Reservations Agent',      1, NULL, 2, 'Normal', 'Call volume has outpaced current agent capacity during the booking surge.', 'Converted', '2024-03-30', NULL),
(8,  'REQ-1008', NULL, 'Sous Chef',               3, NULL, 1, 'Urgent', 'Kitchen leadership gap after recent promotion; needs immediate backfill.', 'Pending',   '2024-05-16', NULL),
(9,  'REQ-1009', 15, 'Housekeeping Supervisor',   4, NULL, 1, 'High',   'Additional shift supervisor required to oversee the expanded night cleaning crew.', 'Done',      '2024-04-05', NULL),
(10, 'REQ-1010', NULL, 'Accounting Clerk',        8, NULL, 1, 'Normal', 'Month-end close workload has increased with the new property management system rollout.', 'Pending',   '2024-05-18', NULL),
(11, 'REQ-1011', NULL, 'Maintenance Technician',  9, NULL, 2, 'High',   'Preventive maintenance backlog requires two more technicians to stay on schedule.', 'Pending',   '2024-05-19', NULL),
(12, 'REQ-1012', 2,  'Guest Relations Officer',   1, NULL, 1, 'Normal', 'VIP guest volume has increased, requiring dedicated relations coverage.', 'Converted', '2024-03-12', NULL);

-- new_hires
INSERT INTO `new_hires` (`new_hire_id`, `new_hire_code`, `applicant_id`, `employee_id`, `name`, `email`, `phone`, `position_id`, `department_id`, `stage`, `start_date`) VALUES
(1,  'NH-01', 1,  4,  'Camille Ortega',     'camille.ortega@email.com',      '0917 664 2219', 2, 1, 'Pre-onboarding', '2026-08-04'),
(2,  'NH-02', 10, 13, 'Bianca Soriano',     'bianca.soriano@email.com',      '0912 345 6789', 1, 1, 'Pre-onboarding', '2026-08-04'),
(3,  'NH-03', 5,  5,  'Kevin Dela Cruz',    'kevin.delacruz@email.com',      '0921 774 9903', 5, 3, 'Probationary',   '2026-04-15'),
(4,  'NH-04', 4,  14, 'Jompaks Berdugo',    'jompaks.berdugo@email.com',     '0933 552 1180', 4, 2, 'Probationary',   '2026-03-01'),
(5,  'NH-05', 9,  6,  'Marjun Devera',      'marjun.devera@email.com',       '0917 664 2219', 3, 2, 'Regular',        '2025-09-16'),
(6,  'NH-06', NULL, 15, 'Angelo Torres',    'angelo.torres@email.com',       '0917 220 5541', 1, 1, 'Probationary',   '2026-05-11'),
(7,  'NH-07', NULL, 16, 'Ligaya Santos',    'ligaya.santos@email.com',       '0918 663 2201', 7, 4, 'Probationary',   '2026-02-20'),
(8,  'NH-08', NULL, 17, 'Michael Reyes',    'michael.reyes@email.com',       '0920 441 8873', 8, 5, 'Probationary',   '2026-06-01'),
(9,  'NH-09', NULL, 18, 'Patricia Gomez',   'patricia.gomez@email.com',      '0917 903 2245', 6, 3, 'Regular',        '2025-06-02'),
(10, 'NH-10', NULL, 19, 'Ernesto Villar',   'ernesto.villar@email.com',      '0921 556 7743', 7, 4, 'Regular',        '2025-03-19'),
(11, 'NH-11', NULL, 20, 'Grace Panganiban', 'grace.panganiban@email.com',    '0917 332 8890', 2, 1, 'Regular',        '2025-11-10'),
(12, 'NH-12', NULL, 21, 'Noel Fajardo',     'noel.fajardo@email.com',        '0918 774 3320', 8, 5, 'Regular',        '2025-01-27');

-- onboarding_checklist_templates (ids 1-3; items inlined since Phase 4a)
INSERT INTO `onboarding_checklist_templates` (`template_id`, `template_code`, `title`, `phase`, `position_scope_json`, `status`, `items_json`) VALUES
(1, 'TPL-001', 'Pre-Employment Requirements', 'Pre-onboarding', '["all"]', 'Active', '[{"template_item_id":1,"template_id":1,"item_text":"Signed employment contract","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":1,"created_at":"2026-10-18 17:06:13"},{"template_item_id":2,"template_id":1,"item_text":"NBI / Police clearance","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":2,"created_at":"2026-10-18 17:06:13"},{"template_item_id":3,"template_id":1,"item_text":"Pre-employment medical exam","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":3,"created_at":"2026-10-18 17:06:13"},{"template_item_id":4,"template_id":1,"item_text":"SSS / PhilHealth / Pag-IBIG / TIN","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":4,"created_at":"2026-10-18 17:06:13"},{"template_item_id":5,"template_id":1,"item_text":"Birth certificate (PSA)","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":5,"created_at":"2026-10-18 17:06:13"},{"template_item_id":6,"template_id":1,"item_text":"Company orientation attended","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":6,"created_at":"2026-10-18 17:06:13"},{"template_item_id":7,"template_id":1,"item_text":"Uniform & ID issued","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":7,"created_at":"2026-10-18 17:06:13"},{"template_item_id":8,"template_id":1,"item_text":"Department on-the-job training","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":8,"created_at":"2026-10-18 17:06:13"}]'),
(2, 'TPL-002', 'Standard Probationary Checklist', 'Probationary', '["all"]', 'Active', '[{"template_item_id":9,"template_id":2,"item_text":"Department orientation completed","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":1,"created_at":"2026-10-18 17:06:13"},{"template_item_id":10,"template_id":2,"item_text":"Job description acknowledged","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":2,"created_at":"2026-10-18 17:06:13"},{"template_item_id":11,"template_id":2,"item_text":"1st month performance evaluation","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":3,"created_at":"2026-10-18 17:06:13"},{"template_item_id":12,"template_id":2,"item_text":"3rd month performance evaluation","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":4,"created_at":"2026-10-18 17:06:13"},{"template_item_id":13,"template_id":2,"item_text":"5th month performance evaluation","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":5,"created_at":"2026-10-18 17:06:13"},{"template_item_id":14,"template_id":2,"item_text":"Training hours completed","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":6,"created_at":"2026-10-18 17:06:13"}]'),
(3, 'TPL-003', 'Regularization Checklist', 'Regular', '["all"]', 'Active', '[{"template_item_id":15,"template_id":3,"item_text":"Regularization contract signed","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":1,"created_at":"2026-10-18 17:06:13"},{"template_item_id":16,"template_id":3,"item_text":"HMO enrollment submitted","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":2,"created_at":"2026-10-18 17:06:13"},{"template_item_id":17,"template_id":3,"item_text":"Leave credits activated","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":3,"created_at":"2026-10-18 17:06:13"},{"template_item_id":18,"template_id":3,"item_text":"Performance goals set","instructions":null,"requires_upload":false,"upload_placeholder":null,"sort_order":4,"created_at":"2026-10-18 17:06:13"}]');

-- employee_onboarding_items (per-employee snapshots + done flags from fixture)
INSERT INTO `employee_onboarding_items` (`employee_id`, `new_hire_id`, `template_item_id`, `item_text`, `done`, `completed_at`, `completed_by_user_id`) VALUES
(4,  1, 1,  'Signed employment contract',             1, '2026-08-01 10:00:00', 2),
(4,  1, 2,  'NBI / Police clearance',                1, '2026-08-01 10:05:00', 2),
(4,  1, 3,  'Pre-employment medical exam',           0, NULL, NULL),
(4,  1, 4,  'SSS / PhilHealth / Pag-IBIG / TIN',     0, NULL, NULL),
(4,  1, 5,  'Birth certificate (PSA)',               0, NULL, NULL),
(4,  1, 6,  'Company orientation attended',          0, NULL, NULL),
(4,  1, 7,  'Uniform & ID issued',                   0, NULL, NULL),
(4,  1, 8,  'Department on-the-job training',        0, NULL, NULL),
(13, 2, 1,  'Signed employment contract',             1, '2026-08-01 10:10:00', 2),
(13, 2, 2,  'NBI / Police clearance',                1, '2026-08-01 10:12:00', 2),
(13, 2, 3,  'Pre-employment medical exam',           1, '2026-08-02 09:00:00', 2),
(13, 2, 4,  'SSS / PhilHealth / Pag-IBIG / TIN',     1, '2026-08-02 09:30:00', 2),
(13, 2, 5,  'Birth certificate (PSA)',               1, '2026-08-02 10:00:00', 2),
(13, 2, 6,  'Company orientation attended',          0, NULL, NULL),
(13, 2, 7,  'Uniform & ID issued',                   0, NULL, NULL),
(13, 2, 8,  'Department on-the-job training',        0, NULL, NULL),
(5,  3, 1,  'Signed employment contract',             1, '2026-04-13 10:00:00', 2),
(5,  3, 2,  'NBI / Police clearance',                1, '2026-04-13 10:10:00', 2),
(5,  3, 3,  'Pre-employment medical exam',           1, '2026-04-14 09:00:00', 2),
(5,  3, 4,  'SSS / PhilHealth / Pag-IBIG / TIN',     1, '2026-04-14 09:20:00', 2),
(5,  3, 5,  'Birth certificate (PSA)',               1, '2026-04-14 09:40:00', 2),
(5,  3, 6,  'Company orientation attended',          1, '2026-04-15 08:00:00', 2),
(5,  3, 7,  'Uniform & ID issued',                   1, '2026-04-15 08:30:00', 2),
(5,  3, 8,  'Department on-the-job training',        0, NULL, NULL),
(14, 4, 1,  'Signed employment contract',             1, '2026-02-26 10:00:00', 2),
(14, 4, 2,  'NBI / Police clearance',                1, '2026-02-26 10:10:00', 2),
(14, 4, 3,  'Pre-employment medical exam',           1, '2026-02-27 09:00:00', 2),
(14, 4, 4,  'SSS / PhilHealth / Pag-IBIG / TIN',     1, '2026-02-27 09:30:00', 2),
(14, 4, 5,  'Birth certificate (PSA)',               1, '2026-02-27 10:00:00', 2),
(14, 4, 6,  'Company orientation attended',          1, '2026-02-28 08:00:00', 2),
(14, 4, 7,  'Uniform & ID issued',                   1, '2026-02-28 08:30:00', 2),
(14, 4, 8,  'Department on-the-job training',        1, '2026-02-28 16:00:00', 2),
(6,  5, 1,  'Signed employment contract',             1, '2025-09-12 10:00:00', 2),
(6,  5, 2,  'NBI / Police clearance',                1, '2025-09-12 10:10:00', 2),
(6,  5, 3,  'Pre-employment medical exam',           1, '2025-09-13 09:00:00', 2),
(6,  5, 4,  'SSS / PhilHealth / Pag-IBIG / TIN',     1, '2025-09-13 09:30:00', 2),
(6,  5, 5,  'Birth certificate (PSA)',               1, '2025-09-13 10:00:00', 2),
(6,  5, 6,  'Company orientation attended',          1, '2025-09-15 08:00:00', 2),
(6,  5, 7,  'Uniform & ID issued',                   1, '2025-09-15 08:30:00', 2),
(6,  5, NULL, 'Regularization evaluation passed',    1, '2026-03-15 14:00:00', 2),
(15, 6, 9,  'Department orientation completed',       1, '2026-05-11 08:00:00', 2),
(15, 6, 10, 'Job description acknowledged',          1, '2026-05-11 08:20:00', 2),
(15, 6, 11, '1st month performance evaluation',      1, '2026-06-10 09:00:00', 2),
(15, 6, 12, '3rd month performance evaluation',      0, NULL, NULL),
(15, 6, 13, '5th month performance evaluation',      0, NULL, NULL),
(15, 6, 14, 'Training hours completed',              0, NULL, NULL),
(16, 7, 9,  'Department orientation completed',       1, '2026-02-20 08:00:00', 2),
(16, 7, 10, 'Job description acknowledged',          1, '2026-02-20 08:20:00', 2),
(16, 7, 11, '1st month performance evaluation',      1, '2026-03-20 09:00:00', 2),
(16, 7, 12, '3rd month performance evaluation',      1, '2026-05-20 09:00:00', 2),
(16, 7, 13, '5th month performance evaluation',      0, NULL, NULL),
(16, 7, 14, 'Training hours completed',              0, NULL, NULL),
(17, 8, 9,  'Department orientation completed',       1, '2026-06-01 08:00:00', 2),
(17, 8, 10, 'Job description acknowledged',          0, NULL, NULL),
(17, 8, 11, '1st month performance evaluation',      0, NULL, NULL),
(17, 8, 12, '3rd month performance evaluation',      0, NULL, NULL),
(17, 8, 13, '5th month performance evaluation',      0, NULL, NULL),
(17, 8, 14, 'Training hours completed',              0, NULL, NULL),
(18, 9, 15, 'Regularization contract signed',        1, '2025-05-30 10:00:00', 2),
(18, 9, 16, 'HMO enrollment submitted',             1, '2025-05-30 10:30:00', 2),
(18, 9, 17, 'Leave credits activated',              1, '2025-06-02 09:00:00', 2),
(18, 9, 18, 'Performance goals set',                 1, '2025-06-02 09:30:00', 2),
(19, 10, 15, 'Regularization contract signed',       1, '2025-03-14 10:00:00', 2),
(19, 10, 16, 'HMO enrollment submitted',            1, '2025-03-14 10:30:00', 2),
(19, 10, 17, 'Leave credits activated',             1, '2025-03-17 09:00:00', 2),
(19, 10, 18, 'Performance goals set',                1, '2025-03-17 09:30:00', 2),
(20, 11, 15, 'Regularization contract signed',       1, '2025-11-07 10:00:00', 2),
(20, 11, 16, 'HMO enrollment submitted',            1, '2025-11-07 10:30:00', 2),
(20, 11, 17, 'Leave credits activated',             1, '2025-11-10 09:00:00', 2),
(20, 11, 18, 'Performance goals set',                0, NULL, NULL),
(21, 12, 15, 'Regularization contract signed',       1, '2025-01-23 10:00:00', 2),
(21, 12, 16, 'HMO enrollment submitted',            1, '2025-01-23 10:30:00', 2),
(21, 12, 17, 'Leave credits activated',             1, '2025-01-27 09:00:00', 2),
(21, 12, 18, 'Performance goals set',                1, '2025-01-27 09:30:00', 2);

-- checklist_requests (from Performance workflow)
INSERT INTO `checklist_requests` (`checklist_request_id`, `request_code`, `employee_id`, `template_id`, `phase`, `items_json`, `status`, `requested_by_user_id`, `requested_at`) VALUES
(1, 'CR-001', 22, 2, 'Probationary', '["Guest-handling scenario evaluation","PMS (Opera) proficiency check","Supervisor sign-off: guest complaints handling","Supervisor sign-off: reservations process"]', 'Pending', 2, '2026-08-04'),
(2, 'CR-002', 23, 2, 'Probationary', '["Room-turnover timing check (30-minute SLA)","Chemical-handling and safety procedure","Linen and amenities restocking check","Supervisor sign-off"]', 'Pending', 2, '2026-08-06');

-- ---------------------------------------------------------------------------
-- Domain 4: Employee Self-Service
-- ---------------------------------------------------------------------------

-- ess_categories (ids 1-11; 10-11 mirror the ESS-CAREER/ESS-SCHED rows that
-- migration 2026_11_04_000001 adds to an existing database)
INSERT IGNORE INTO `ess_categories` (`ess_category_id`, `code`, `name`, `description`, `is_open`, `sort_order`) VALUES
(1, 'ESS-LEAVE',  'Leave',          'Vacation, sick, emergency and other leave filings.', 1, 1),
(2, 'ESS-ATT',    'Attendance',     'Time in/out corrections, overtime and shift changes.', 1, 2),
(3, 'ESS-PAY',    'Payroll',        'Payslips, payroll inquiries and salary certificates.', 1, 3),
(4, 'ESS-PAYUPD', 'Payroll Update', 'Bank account, payment method and deduction updates.', 1, 4),
(5, 'ESS-LOAN',   'Loan',           'Company loans, salary loans and cash advances.', 1, 5),
(6, 'ESS-REIMB',  'Reimbursement',  'Transportation, travel and other expense claims.', 1, 6),
(7, 'ESS-HRDOC',  'HR Document',    'Certificates, service records and employment verification.', 1, 7),
(8, 'ESS-PINFO',  'Personal Info',  'Address, contact, civil status and government ID updates.', 1, 8),
(9, 'ESS-ACCT',   'Account',        'Password resets and ESS account access issues.', 1, 9),
(10, 'ESS-CAREER', 'Career & Position', 'Promotions, lateral transfers, reclassification, and salary grade reviews.', 1, 10),
(11, 'ESS-SCHED',  'Shift Schedule',    'Shift swap requests, roster adjustments, and schedule preferences.', 1, 11);

-- ess_requests
INSERT INTO `ess_requests` (`ess_request_id`, `request_code`, `employee_id`, `category_id`, `request_type`, `filed_at`, `date_from`, `date_to`, `status`, `assigned_to_user_id`, `details`, `review_note`, `returned_count`, `attachment_path`) VALUES
(1, 'REQ-4410', 5,  1, 'Sick Leave',                '2026-07-25 09:00:00', '2026-07-27', '2026-07-27', 'Pending',     2, '1 day sick leave with medical certificate attached.', NULL, 0, '/uploads/ess/req-4410-medical.pdf'),
(2, 'REQ-4409', 6,  7, 'Certificate of Employment', '2026-07-24 10:00:00', NULL, NULL, 'Under Review', 7, 'COE for bank loan application, needs salary details.', NULL, 0, NULL),
(3, 'REQ-4408', 8,  2, 'Attendance Correction',     '2026-07-24 11:00:00', NULL, NULL, 'For Release',   2,             'Missing time-out on 2026-07-22, verified with floor logbook.', 'Verified against floor logbook entry.',             0, NULL),
(4, 'REQ-4407', 4,  3, 'Payslip Request',           '2026-07-23 14:00:00', NULL, NULL, 'Completed',    8, 'Payslip copies for June 2026 cut-offs.', 'Copies released via HR portal.', 0, NULL),
(5, 'REQ-4406', 5,  6, 'Transportation',            '2026-07-21 09:00:00', NULL, NULL, 'Rejected',     8, 'Missing official receipt for claimed amount.', 'Official receipt not provided.', 1, NULL),
(6, 'REQ-4405', 1,  5, 'Company Loan',              '2026-07-20 13:00:00', NULL, NULL, 'Under Review', 8, 'PHP 50,000 company loan payable in 12 months.', NULL, 0, '/uploads/ess/req-4405-loan-agreement.pdf'),
(7, 'REQ-4404', 8,  8, 'Contact Number Update',     '2026-07-19 09:00:00', NULL, NULL, 'Completed',    7, 'Updated mobile number and emergency contact.', 'Record updated in 201 file.', 0, NULL);

-- leave_balances (year 2026)
INSERT INTO `leave_balances` (`employee_id`, `leave_type`, `period_year`, `total_days`, `used_days`) VALUES
(5,  'Vacation Leave',  2026, 15.00, 4.00),
(5,  'Sick Leave',      2026, 15.00, 3.00),
(5,  'Emergency Leave', 2026, 5.00,  1.00),
(5,  'Solo Parent Leave', 2026, 7.00, 0.00),
(1,  'Vacation Leave',  2026, 15.00, 8.00),
(1,  'Sick Leave',      2026, 15.00, 5.00),
(1,  'Emergency Leave', 2026, 5.00,  2.00),
(6,  'Vacation Leave',  2026, 15.00, 6.00),
(6,  'Sick Leave',      2026, 15.00, 2.00),
(8,  'Vacation Leave',  2026, 15.00, 9.00),
(8,  'Sick Leave',      2026, 15.00, 4.00);

-- attendance_records (Kevin Dela Cruz, employee_id 5)
INSERT INTO `attendance_records` (`employee_id`, `work_date`, `time_in`, `time_out`, `break_in`, `break_out`, `hours_worked`, `late_minutes`, `undertime_minutes`, `overtime_hours`, `remark`, `status`) VALUES
(5, '2026-07-21', '2026-07-21 07:50:00', '2026-07-21 16:30:00', '2026-07-21 12:00:00', '2026-07-21 12:58:00', 8.10, 0, 0, 0.00, 'Present',     'Completed'),
(5, '2026-07-22', NULL,                   NULL,                   NULL,                    NULL,                   0.00,  0, 0, 0.00, 'Sick Leave',  NULL),
(5, '2026-07-23', '2026-07-23 07:55:00', '2026-07-23 18:40:00', '2026-07-23 12:00:00', '2026-07-23 12:55:00', 10.20, 0, 0, 2.00, 'Overtime 2h', 'Completed'),
(5, '2026-07-24', '2026-07-24 08:07:00', '2026-07-24 17:10:00', '2026-07-24 12:05:00', '2026-07-24 12:58:00', 8.50,  7, 0, 0.00, 'Late 7 mins', 'Completed'),
(5, '2026-07-25', '2026-07-25 07:48:00', '2026-07-25 16:32:00', '2026-07-25 12:00:00', '2026-07-25 12:58:00', 8.20,  0, 0, 0.00, 'Present',     'Completed'),
(6, '2026-07-24', '2026-07-24 09:58:00', '2026-07-24 18:02:00', '2026-07-24 12:00:00', '2026-07-24 12:45:00', 8.10,  0, 0, 0.00, 'Present',     'Completed'),
(6, '2026-07-25', '2026-07-25 09:55:00', '2026-07-25 18:05:00', '2026-07-25 12:02:00', '2026-07-25 12:50:00', 8.20,  0, 0, 0.00, 'Present',     'Completed');

-- work_schedules (inlined into employees.schedule_json since Phase 5d)
UPDATE `employees` SET `schedule_json` = '[{"work_schedule_id":1,"employee_id":5,"day_of_week":0,"shift_name":"AM Shift","start_time":"07:00:00","end_time":"16:00:00","location":"Main Kitchen","is_rest_day":false,"effective_from":"2026-07-01","effective_to":null},{"work_schedule_id":2,"employee_id":5,"day_of_week":1,"shift_name":"AM Shift","start_time":"07:00:00","end_time":"16:00:00","location":"Main Kitchen","is_rest_day":false,"effective_from":"2026-07-01","effective_to":null},{"work_schedule_id":3,"employee_id":5,"day_of_week":2,"shift_name":"Mid Shift","start_time":"11:00:00","end_time":"20:00:00","location":"Banquet","is_rest_day":false,"effective_from":"2026-07-01","effective_to":null},{"work_schedule_id":4,"employee_id":5,"day_of_week":3,"shift_name":"Mid Shift","start_time":"11:00:00","end_time":"20:00:00","location":"Banquet","is_rest_day":false,"effective_from":"2026-07-01","effective_to":null},{"work_schedule_id":5,"employee_id":5,"day_of_week":4,"shift_name":"PM Shift","start_time":"14:00:00","end_time":"23:00:00","location":"Main Kitchen","is_rest_day":false,"effective_from":"2026-07-01","effective_to":null},{"work_schedule_id":6,"employee_id":5,"day_of_week":5,"shift_name":null,"start_time":null,"end_time":null,"location":null,"is_rest_day":true,"effective_from":"2026-07-01","effective_to":null},{"work_schedule_id":7,"employee_id":5,"day_of_week":6,"shift_name":null,"start_time":null,"end_time":null,"location":null,"is_rest_day":true,"effective_from":"2026-07-01","effective_to":null}]' WHERE `employee_id` = 5;

-- ---------------------------------------------------------------------------
-- Domain 5: Payroll & Benefits
-- ---------------------------------------------------------------------------

-- payroll_periods (restored table)
INSERT IGNORE INTO `payroll_periods` (`payroll_period_id`, `period_code`, `period_name`, `period_start`, `period_end`, `payout_date`, `status`) VALUES
(1, '2026-06-A', 'June 1–15, 2026',  '2026-06-01', '2026-06-15', '2026-06-20', 'Closed'),
(2, '2026-06-B', 'June 16–30, 2026', '2026-06-16', '2026-06-30', '2026-07-05', 'Closed'),
(3, '2026-07-A', 'July 1–15, 2026',  '2026-07-01', '2026-07-15', '2026-07-20', 'Closed'),
(4, '2026-07-B', 'July 16–31, 2026', '2026-07-16', '2026-07-31', '2026-08-05', 'Open');

-- payroll_records (inlined items_json)
INSERT INTO `payroll_records` (`payroll_record_id`, `employee_id`, `payroll_period_id`, `pay_period_start`, `pay_period_end`, `payout_date`, `gross_pay`, `net_pay`, `items_json`, `status`) VALUES
(1, 5, 1, '2026-06-01', '2026-06-15', '2026-06-20', 10600.00, 8975.00, '[{"item_type": "Earning", "label": "Basic Pay", "amount": 8000.0}, {"item_type": "Earning", "label": "Overtime Pay", "amount": 950.0}, {"item_type": "Earning", "label": "Night Differential", "amount": 400.0}, {"item_type": "Earning", "label": "Meal Allowance", "amount": 750.0}, {"item_type": "Earning", "label": "Service Charge", "amount": 500.0}, {"item_type": "Deduction", "label": "SSS", "amount": 450.0}, {"item_type": "Deduction", "label": "PhilHealth", "amount": 275.0}, {"item_type": "Deduction", "label": "Pag-IBIG", "amount": 100.0}, {"item_type": "Deduction", "label": "Withholding Tax", "amount": 575.0}, {"item_type": "Deduction", "label": "Company Loan", "amount": 225.0}]', 'Released'),
(2, 5, 2, '2026-06-16', '2026-06-30', '2026-07-05', 10650.00, 9040.00, '[{"item_type": "Earning", "label": "Basic Pay", "amount": 8000.0}, {"item_type": "Earning", "label": "Overtime Pay", "amount": 1000.0}, {"item_type": "Earning", "label": "Night Differential", "amount": 400.0}, {"item_type": "Earning", "label": "Meal Allowance", "amount": 750.0}, {"item_type": "Earning", "label": "Service Charge", "amount": 500.0}, {"item_type": "Deduction", "label": "SSS", "amount": 450.0}, {"item_type": "Deduction", "label": "PhilHealth", "amount": 275.0}, {"item_type": "Deduction", "label": "Pag-IBIG", "amount": 100.0}, {"item_type": "Deduction", "label": "Withholding Tax", "amount": 560.0}, {"item_type": "Deduction", "label": "Company Loan", "amount": 225.0}]', 'Released'),
(3, 5, 3, '2026-07-01', '2026-07-15', '2026-07-20', 10750.00, 9120.00, '[{"item_type": "Earning", "label": "Basic Pay", "amount": 8000.0}, {"item_type": "Earning", "label": "Overtime Pay", "amount": 1050.0}, {"item_type": "Earning", "label": "Night Differential", "amount": 450.0}, {"item_type": "Earning", "label": "Meal Allowance", "amount": 750.0}, {"item_type": "Earning", "label": "Service Charge", "amount": 500.0}, {"item_type": "Deduction", "label": "SSS", "amount": 450.0}, {"item_type": "Deduction", "label": "PhilHealth", "amount": 275.0}, {"item_type": "Deduction", "label": "Pag-IBIG", "amount": 100.0}, {"item_type": "Deduction", "label": "Withholding Tax", "amount": 580.0}, {"item_type": "Deduction", "label": "Company Loan", "amount": 225.0}]', 'Released'),
(4, 5, 4, '2026-07-16', '2026-07-31', '2026-08-05', 21500.00, 18240.00, '[{"item_type": "Earning", "label": "Basic Pay", "amount": 16000.0}, {"item_type": "Earning", "label": "Overtime Pay", "amount": 2100.0}, {"item_type": "Earning", "label": "Night Differential", "amount": 900.0}, {"item_type": "Earning", "label": "Meal Allowance", "amount": 1500.0}, {"item_type": "Earning", "label": "Service Charge", "amount": 1000.0}, {"item_type": "Deduction", "label": "SSS", "amount": 900.0}, {"item_type": "Deduction", "label": "PhilHealth", "amount": 550.0}, {"item_type": "Deduction", "label": "Pag-IBIG", "amount": 200.0}, {"item_type": "Deduction", "label": "Withholding Tax", "amount": 1160.0}, {"item_type": "Deduction", "label": "Company Loan", "amount": 450.0}]', 'Draft'),
(5, 6, 3, '2026-07-01', '2026-07-15', '2026-07-20', 17400.00, 15120.00, '[{"item_type": "Earning", "label": "Basic Pay", "amount": 14000.0}, {"item_type": "Earning", "label": "Service Charge", "amount": 1800.0}, {"item_type": "Earning", "label": "Meal Allowance", "amount": 1600.0}, {"item_type": "Deduction", "label": "SSS", "amount": 700.0}, {"item_type": "Deduction", "label": "PhilHealth", "amount": 400.0}, {"item_type": "Deduction", "label": "Pag-IBIG", "amount": 200.0}, {"item_type": "Deduction", "label": "Withholding Tax", "amount": 980.0}]', 'Released'),
(6, 1, 3, '2026-07-01', '2026-07-15', '2026-07-20', 48000.00, 41300.00, '[{"item_type": "Earning", "label": "Basic Pay", "amount": 42000.0}, {"item_type": "Earning", "label": "Service Charge", "amount": 4000.0}, {"item_type": "Earning", "label": "Meal Allowance", "amount": 2000.0}, {"item_type": "Deduction", "label": "SSS", "amount": 1125.0}, {"item_type": "Deduction", "label": "PhilHealth", "amount": 750.0}, {"item_type": "Deduction", "label": "Pag-IBIG", "amount": 300.0}, {"item_type": "Deduction", "label": "Withholding Tax", "amount": 4525.0}]', 'Finalized'),
(7, 8, 3, '2026-07-01', '2026-07-15', '2026-07-20', 26000.00, 22800.00, '[{"item_type": "Earning", "label": "Basic Pay", "amount": 23500.0}, {"item_type": "Earning", "label": "Service Charge", "amount": 1800.0}, {"item_type": "Earning", "label": "Meal Allowance", "amount": 700.0}, {"item_type": "Deduction", "label": "SSS", "amount": 800.0}, {"item_type": "Deduction", "label": "PhilHealth", "amount": 450.0}, {"item_type": "Deduction", "label": "Pag-IBIG", "amount": 200.0}, {"item_type": "Deduction", "label": "Withholding Tax", "amount": 1750.0}]', 'Released');

-- employee_benefits (inlined into employees.benefits_json since Phase 5f)
UPDATE `employees` SET `benefits_json` = '[{"employee_benefit_id":1,"employee_id":5,"benefit_name":"SSS","reference_value":"34-1234567-8","note":"Active contributions","effective_date":"2026-04-15","end_date":null,"status":"Active"},{"employee_benefit_id":2,"employee_id":5,"benefit_name":"PhilHealth","reference_value":"12-345678901-2","note":"Active","effective_date":"2026-04-15","end_date":null,"status":"Active"},{"employee_benefit_id":3,"employee_id":5,"benefit_name":"Pag-IBIG","reference_value":"1234-5678-9012","note":"Active + MP2","effective_date":"2026-04-15","end_date":null,"status":"Active"},{"employee_benefit_id":4,"employee_id":5,"benefit_name":"BIR Tax Status","reference_value":"S — Single","note":"TIN 123-456-789","effective_date":"2026-04-15","end_date":null,"status":"Active"},{"employee_benefit_id":5,"employee_id":5,"benefit_name":"HMO","reference_value":"iCare Platinum","note":"Effective after regularization","effective_date":"2026-08-15","end_date":null,"status":"Inactive"},{"employee_benefit_id":6,"employee_id":5,"benefit_name":"Insurance","reference_value":"Group Life","note":"PHP 500,000 coverage","effective_date":"2026-04-15","end_date":null,"status":"Active"}]' WHERE `employee_id` = 5;
UPDATE `employees` SET `benefits_json` = '[{"employee_benefit_id":7,"employee_id":1,"benefit_name":"SSS","reference_value":"34-2233445-6","note":"Active contributions","effective_date":"2019-02-11","end_date":null,"status":"Active"},{"employee_benefit_id":8,"employee_id":1,"benefit_name":"HMO","reference_value":"iCare Gold","note":"Executive plan","effective_date":"2019-03-01","end_date":null,"status":"Active"}]' WHERE `employee_id` = 1;
UPDATE `employees` SET `benefits_json` = '[{"employee_benefit_id":9,"employee_id":6,"benefit_name":"SSS","reference_value":"34-5566778-9","note":"Active contributions","effective_date":"2025-09-16","end_date":null,"status":"Active"},{"employee_benefit_id":10,"employee_id":6,"benefit_name":"HMO","reference_value":"iCare Silver","note":"Effective after regularization","effective_date":"2026-03-15","end_date":null,"status":"Active"}]' WHERE `employee_id` = 6;
UPDATE `employees` SET `benefits_json` = '[{"employee_benefit_id":11,"employee_id":8,"benefit_name":"SSS","reference_value":"34-7788990-1","note":"Active contributions","effective_date":"2021-05-03","end_date":null,"status":"Active"},{"employee_benefit_id":12,"employee_id":8,"benefit_name":"Insurance","reference_value":"Group Life","note":"PHP 300,000 coverage","effective_date":"2021-05-03","end_date":null,"status":"Active"}]' WHERE `employee_id` = 8;

-- ---------------------------------------------------------------------------
-- Domain 6: Learning & Performance
-- ---------------------------------------------------------------------------

-- learning_courses
INSERT INTO `learning_courses` (`course_id`, `course_code`, `title`, `category`, `description`) VALUES
(1, 'LMS-101', 'Food Safety & Sanitation Level 2', 'Culinary & Safety', 'HACCP-based food safety and sanitation practices for kitchen staff.'),
(2, 'LMS-102', 'Customer Excellence in Hospitality', 'Service Quality', 'Service standards and guest-excellence behaviors across guest-facing roles.'),
(3, 'LMS-103', 'Fire Safety & Emergency Response', 'Compliance', 'Fire prevention, evacuation procedures, and emergency response drills.');

-- employee_learning
INSERT INTO `employee_learning` (`employee_id`, `course_id`, `status`, `score`, `assigned_date`, `completed_date`) VALUES
(5, 1, 'Completed',   95.00, '2026-05-10', '2026-07-10'),
(5, 2, 'Completed',   88.00, '2026-05-10', '2026-06-24'),
(5, 3, 'In Progress', NULL,  '2026-07-15', NULL),
(6, 2, 'Completed',   90.00, '2026-04-01', '2026-06-30');

-- performance_reviews
INSERT INTO `performance_reviews` (`employee_id`, `review_period`, `review_date`, `competency_level`, `overall_rating`, `salary_grade_id`, `salary_step`, `evaluator_user_id`, `comments`) VALUES
(5, 'Q2 2026', '2026-07-15', 'Proficient', 3.50, 2, 'Step 2', 3, 'Meets expectations; consistent food safety compliance and station discipline.'),
(6, 'Q2 2026', '2026-07-15', 'Proficient', 4.00, 1, 'Step 1', 2, 'Strong banquet service support; recommended for promotion track.'),
(1, 'Q2 2026', '2026-07-15', 'Expert',     4.50, 6, 'Step 3', 2, 'Highest guest satisfaction score this quarter among department heads.');

-- hr3_recommendations
INSERT INTO `hr3_recommendations` (`recommendation_id`, `employee_id`, `recommendation_type`, `evaluation_score`, `evaluator_user_id`, `date_submitted`, `status`, `suggested_position_id`, `suggested_salary_grade_id`, `current_employment_type`, `comments`) VALUES
(1, 4, 'Regularization', 94.80, 3, '2026-08-01', 'Pending HR Action', 2,  4, 'Probationary', 'Exceeded guest satisfaction metrics during 6-month evaluation window. Highly recommended for full regularization.'),
(2, 5, 'Regularization', 91.20, NULL, '2026-07-28', 'Pending HR Action', 5,  2, 'Probationary', 'Punctual, excellent culinary prep speed and kitchen hygiene compliance. Recommended for regularization.'),
(3, 6, 'Promotion',      96.50, NULL, '2026-08-03', 'Pending HR Action', NULL, 4, 'Regular', 'Demonstrated strong leadership during banquet events. Passed succession planning assessment with distinction.');

-- ---------------------------------------------------------------------------
-- Domain 7: Access Control, Audit & System
-- ---------------------------------------------------------------------------

-- system_roles (ids 1-3)
INSERT INTO `system_roles` (`role_id`, `role_name`, `description`, `is_super_admin`, `is_protected`) VALUES
(1, 'Super Admin', 'Full system access across all modules and settings', 1, 1),
(2, 'Admin', 'HR admin: recruitment, onboarding, employee records, ESS approval', 0, 0),
(3, 'Employee', 'Self-service portal access for employees', 0, 0);

-- role_permissions (30 rows = 3 roles x 10 modules, from users.ts defaultMatrix)
INSERT INTO `role_permissions` (`role_id`, `module_name`, `permission_level`) VALUES
(1, 'Dashboard', 'Full'), (1, 'Applicant Management', 'Full'), (1, 'Recruitment Management', 'Full'), (1, 'New Hire Onboarding', 'Full'), (1, 'Core HCM', 'Full'), (1, 'Employee Records', 'Full'), (1, 'ESS Management', 'Full'), (1, 'User Management', 'Full'), (1, 'Audit Logs', 'Full'), (1, 'Settings', 'Full'),
(2, 'Dashboard', 'View'), (2, 'Applicant Management', 'Edit'), (2, 'Recruitment Management', 'Edit'), (2, 'New Hire Onboarding', 'Edit'), (2, 'Core HCM', 'View'), (2, 'Employee Records', 'Edit'), (2, 'ESS Management', 'Approve / Reject Only'), (2, 'User Management', 'None'), (2, 'Audit Logs', 'None'), (2, 'Settings', 'View'),
(3, 'Dashboard', 'View'), (3, 'Applicant Management', 'None'), (3, 'Recruitment Management', 'None'), (3, 'New Hire Onboarding', 'View'), (3, 'Core HCM', 'None'), (3, 'Employee Records', 'None'), (3, 'ESS Management', 'View'), (3, 'User Management', 'None'), (3, 'Audit Logs', 'None'), (3, 'Settings', 'View');

-- system_users (password hash = bcrypt("Oxford@2026"))
INSERT INTO `system_users` (`system_user_id`, `username`, `email`, `password_hash`, `full_name`, `department_name`, `employee_id`, `role_id`, `status`, `last_login_at`, `last_login_ip`) VALUES
(1, 'bullseur',  'bullseur@oxfordsuites.com.ph',          '$2b$10$Oji0t1I10YUhX3drMn6WnuvNPzEdTSF4/XFIbIqIsEK2cFv2kOas6', 'Bullseur Santiago',    'Administration / HR', NULL,     1, 'Active',    '2026-07-26 08:12:00', '192.168.10.4'),
(2, 'jdelacruz', 'juan.delacruz@oxfordsuites.com.ph',     '$2b$10$Oji0t1I10YUhX3drMn6WnuvNPzEdTSF4/XFIbIqIsEK2cFv2kOas6', 'Juan Dela Cruz',       'Administration / HR', 7,       2, 'Active',    '2026-07-26 07:58:00', '192.168.10.22'),
(3, 'aramos',    'ana.ramos@oxfordsuites.com.ph',         '$2b$10$Oji0t1I10YUhX3drMn6WnuvNPzEdTSF4/XFIbIqIsEK2cFv2kOas6', 'Ana Ramos',            'Front Office',        1,       2, 'Active',    '2026-07-25 21:04:00', '192.168.10.31'),
(4, 'kdelacruz', 'kevin.delacruz@oxfordsuites.com.ph',    '$2b$10$Oji0t1I10YUhX3drMn6WnuvNPzEdTSF4/XFIbIqIsEK2cFv2kOas6', 'Kevin Dela Cruz',      'Kitchen / Culinary',   5,       3, 'Active',    '2026-07-25 14:40:00', '10.0.4.88'),
(5, 'mdevera',   'marjun.devera@oxfordsuites.com.ph',     '$2b$10$Oji0t1I10YUhX3drMn6WnuvNPzEdTSF4/XFIbIqIsEK2cFv2kOas6', 'Marjun Devera',        'Food & Beverage',     6,       3, 'Suspended', '2026-07-20 19:11:00', '10.0.4.101'),
(6, 'raquino',   'rosa.aquino@oxfordsuites.com.ph',       '$2b$10$Oji0t1I10YUhX3drMn6WnuvNPzEdTSF4/XFIbIqIsEK2cFv2kOas6', 'Rosa Aquino',          'Housekeeping',        8,       3, 'Active',    '2026-07-26 06:03:00', '10.0.4.57'),
(7, 'mlim',      'maria.lim@oxfordsuites.com.ph',         '$2b$10$Oji0t1I10YUhX3drMn6WnuvNPzEdTSF4/XFIbIqIsEK2cFv2kOas6', 'Maria Lim',            'Administration / HR', 11,      2, 'Active',    '2026-07-26 07:45:00', '192.168.10.18'),
(8, 'pcruz',     'paolo.cruz@oxfordsuites.com.ph',        '$2b$10$Oji0t1I10YUhX3drMn6WnuvNPzEdTSF4/XFIbIqIsEK2cFv2kOas6', 'Paolo Cruz',           'Administration / HR', 12,      2, 'Active',    '2026-07-25 17:30:00', '192.168.10.12');

-- notifications
INSERT INTO `notifications` (`system_user_id`, `type`, `title`, `body`, `module_name`, `target_type`, `target_id`, `is_read`, `read_at`) VALUES
(2, 'ess_request',  'New ESS request pending',      'Sick leave request REQ-4410 filed by Kevin Dela Cruz awaits review.',    'ESS Management', 'ess_request', 'REQ-4410', 0, NULL),
(2, 'hr3',          'HR3 recommendation pending',   'Regularization recommendation for Camille Ortega is pending HR action.', 'Core HCM',       'hr3_recommendation', 'HR3-REC-01', 0, NULL),
(2, 'checklist',    'Checklist request raised',     'Miguel Torres probationary checklist requested (CR-001).',                'New Hire Onboarding', 'checklist_request', 'CR-001', 0, NULL),
(2, 'checklist',    'Checklist request raised',     'Andrea Lim probationary checklist requested (CR-002).',                   'New Hire Onboarding', 'checklist_request', 'CR-002', 0, NULL),
(3, 'ess_request',  'Interview reminder',           'Interview with Bianca Soriano scheduled for 2026-07-28, 09:00 AM.',       'Applicant Management', 'interview', 'INT-201', 0, NULL),
(3, 'hr3',          'HR3 recommendation submitted', 'Regularization recommendation for Camille Ortega submitted for review.',   'Core HCM',       'hr3_recommendation', 'HR3-REC-01', 1, '2026-08-02 09:00:00'),
(1, 'audit',        'Critical audit event',         'Permission matrix was modified for role Admin.',                            'User Management', 'audit_log', 'LOG-9001', 0, NULL),
(7, 'ess_request',  'COE request assigned',         'Certificate of Employment request REQ-4409 assigned to you.',              'ESS Management', 'ess_request', 'REQ-4409', 0, NULL),
(8, 'ess_request',  'Loan application under review','Company loan application REQ-4405 assigned to you.',                       'ESS Management', 'ess_request', 'REQ-4405', 0, NULL);

-- login activity (stored in audit_logs: module_name = 'Auth', action = 'Login')
INSERT INTO `audit_logs` (`system_user_id`, `occurred_at`, `action`, `module_name`, `target_type`, `target_id`, `details`, `severity`, `ip_address`, `device_info`, `user_agent`, `status`) VALUES
(4, '2026-07-31 08:12:00', 'Login', 'Auth', 'user', '4', NULL, 'Info', '10.0.4.88',  'Chrome · Windows',      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'success'),
(4, '2026-07-30 18:45:00', 'Login', 'Auth', 'user', '4', NULL, 'Info', '10.0.4.88',  'Mobile App · Android',  'OxfordSuitesHR/1.0 (Android 14)',                                'success'),
(4, '2026-07-25 09:30:00', 'Login', 'Auth', 'user', '4', NULL, 'Info', '10.0.4.88',  'Edge · Windows',        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/126.0',           'success'),
(1, '2026-07-26 08:12:00', 'Login', 'Auth', 'user', '1', NULL, 'Info', '192.168.10.4', 'Chrome · Windows',    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0',        'success'),
(2, '2026-07-26 07:58:00', 'Login', 'Auth', 'user', '2', NULL, 'Info', '192.168.10.22', 'Edge · Windows',     'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/126.0',           'success'),
(5, '2026-07-25 20:41:00', 'Login', 'Auth', 'user', '5', NULL, 'Info', '10.0.4.101', 'Chrome · Android',       'Mozilla/5.0 (Linux; Android 13; Chrome/126.0)',                 'failed'),
(5, '2026-07-25 20:40:00', 'Login', 'Auth', 'user', '5', NULL, 'Info', '10.0.4.101', 'Chrome · Android',       'Mozilla/5.0 (Linux; Android 13; Chrome/126.0)',                 'failed'),
(5, '2026-07-20 19:11:00', 'Login', 'Auth', 'user', '5', NULL, 'Info', '10.0.4.101', 'Chrome · Android',       'Mozilla/5.0 (Linux; Android 13; Chrome/126.0)',                 'success');

-- audit_logs (system-user activity log + applicant-management audit trail)
INSERT INTO `audit_logs` (`system_user_id`, `actor_role`, `actor_department`, `occurred_at`, `action`, `module_name`, `target_type`, `target_id`, `details`, `severity`, `ip_address`, `device_info`) VALUES
(1, 'Super Admin', 'Administration / HR', '2026-07-26 08:14:00', 'Updated permission matrix for role Admin', 'User Management', 'role', 'Admin', 'Set ESS Management to Approve / Reject Only.', 'Critical', '192.168.10.4', 'Chrome on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-26 08:02:00', 'Approved leave request LR-2231', 'ESS Management', 'ess_request', 'LR-2231', 'Sick leave approved for 1 day.', 'Info', '192.168.10.22', 'Edge on Windows'),
(3, 'Admin', 'Front Office', '2026-07-25 23:20:00', 'Scheduled interview for APP-1041', 'Applicant Management', 'applicant', 'APP-1041', 'On-site interview booked for 2026-07-28, 09:00 AM.', 'Info', '192.168.10.31', 'Safari on macOS'),
(NULL, 'System', 'System', '2026-07-25 22:58:00', 'Resume screening batch completed (14 resumes, NER model v2.3)', 'Applicant Management', 'system', 'batch', 'NER screening pipeline finished.', 'Info', '127.0.0.1', 'Server process'),
(5, 'Employee', 'Food & Beverage', '2026-07-25 20:41:00', 'Failed login attempt (3rd) — account suspended', 'Authentication', 'user', 'USR-005', 'Account auto-suspended after repeated failures.', 'Warning', '10.0.4.101', 'Chrome on Android'),
(1, 'Super Admin', 'Administration / HR', '2026-07-25 17:09:00', 'Deleted job position POS-011 (Seasonal Banquet Server)', 'Core HCM', 'position', 'POS-011', 'Position removed from master.', 'Critical', '192.168.10.4', 'Chrome on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-25 11:22:00', 'Published job post ''Line Cook'' to Indeed and Facebook', 'Recruitment Management', 'job_post', 'line-cook', 'Publishing platforms updated.', 'Info', '192.168.10.22', 'Edge on Windows'),
(1, 'Super Admin', 'Administration / HR', '2026-07-25 09:15:00', 'Modified password policy to require strong credentials', 'User Management', 'setting', 'password_policy', 'Policy requires 8+ chars, uppercase, number, symbol.', 'Warning', '192.168.10.4', 'Chrome on Windows'),
(3, 'Admin', 'Front Office', '2026-07-24 16:45:00', 'Created new employee record for Camille Ortega', 'Core HCM', 'employee', 'EMP-0004', 'Probationary Guest Relations Officer record created.', 'Info', '192.168.10.31', 'Safari on macOS'),
(2, 'Admin', 'Administration / HR', '2026-07-24 14:10:00', 'Exported monthly HR headcount report to PDF', 'Employee Records', 'report', 'headcount', 'Monthly report exported.', 'Info', '192.168.10.22', 'Edge on Windows'),
(4, 'Employee', 'Kitchen / Culinary', '2026-07-24 10:05:00', 'Submitted shift swap request with Marco Santos', 'ESS Management', 'ess_request', 'SHIFT-SWAP-001', 'Shift swap between kitchen crew.', 'Info', '10.0.4.88', 'Chrome on Android'),
(1, 'Super Admin', 'Administration / HR', '2026-07-23 18:30:00', 'Revoked active session for user mdevera', 'User Management', 'user', 'USR-005', 'All sessions terminated.', 'Critical', '192.168.10.4', 'Chrome on Windows'),
(3, 'Admin', 'Housekeeping', '2026-07-23 15:12:00', 'Updated room attendant onboarding checklist', 'New Hire Onboarding', 'template', 'TPL-002', 'Checklist items adjusted.', 'Info', '192.168.10.31', 'Safari on macOS'),
(2, 'Admin', 'Administration / HR', '2026-07-23 11:00:00', 'Approved overtime request for Front Office team', 'ESS Management', 'ess_request', 'OT-FO-001', 'Overtime for peak season approved.', 'Info', '192.168.10.22', 'Edge on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-20 09:12:00', 'Applicant Added', 'Screening', 'applicant', 'APP-1032', 'Added via document screening — camille_resume.pdf, scored 93%.', 'Info', '192.168.10.22', 'Edge on Windows'),
(3, 'Admin', 'Front Office', '2026-07-21 10:40:00', 'Interview Booked', 'Interview Scheduling', 'applicant', 'APP-1032', 'On-site interview booked for 2026-07-22, 09:00 AM.', 'Info', '192.168.10.31', 'Safari on macOS'),
(3, 'Admin', 'Front Office', '2026-07-22 09:05:00', 'Interview Completed', 'Interview Scheduling', 'applicant', 'APP-1032', 'Interview marked complete, strong guest-facing presence noted.', 'Info', '192.168.10.31', 'Safari on macOS'),
(2, 'Admin', 'Administration / HR', '2026-07-23 14:15:00', 'Assessment Started', 'Assessment', 'applicant', 'APP-1032', 'Practical front desk simulation started.', 'Info', '192.168.10.22', 'Edge on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-23 15:40:00', 'Assessment Accepted', 'Assessment', 'applicant', 'APP-1032', 'Assessment score 94% — advanced to job offer.', 'Info', '192.168.10.22', 'Edge on Windows'),
(NULL, 'F&B Director', 'Food & Beverage', '2026-07-24 11:00:00', 'Interview Booked', 'Interview Scheduling', 'applicant', 'APP-1035', 'On-site interview booked for 2026-07-29, 04:00 PM.', 'Info', '192.168.10.2', 'Chrome on Windows'),
(NULL, 'F&B Director', 'Food & Beverage', '2026-07-24 13:20:00', 'Interview Booked', 'Interview Scheduling', 'applicant', 'APP-1036', 'On-site interview booked for 2026-07-30, 10:00 AM.', 'Info', '192.168.10.2', 'Chrome on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-24 17:05:00', 'Status Change', 'Screening', 'applicant', 'APP-1034', 'Stage moved to Screened after resume re-check.', 'Info', '192.168.10.22', 'Edge on Windows'),
(NULL, 'Executive Housekeeper', 'Housekeeping', '2026-07-24 17:30:00', 'Applicant Transferred', 'Screening', 'applicant', 'APP-1034', 'Flagged as stronger match for Facilities Maintenance.', 'Info', '192.168.10.3', 'Chrome on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-25 08:50:00', 'Applicant Rejected', 'Screening', 'applicant', 'APP-1037', 'No culinary certification or kitchen experience detected.', 'Info', '192.168.10.22', 'Edge on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-25 09:35:00', 'Applicant Added', 'Screening', 'applicant', 'APP-1038', 'Added via image (OCR) screening — walk-in resume scan.', 'Info', '192.168.10.22', 'Edge on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-25 10:15:00', 'Applicant Added', 'Screening', 'applicant', 'APP-1039', 'Added via document screening from Indeed source.', 'Info', '192.168.10.22', 'Edge on Windows'),
(3, 'Admin', 'Front Office', '2026-07-25 11:02:00', 'Applicant Transferred', 'Screening', 'applicant', 'APP-1039', 'Suggested stronger match: Restaurant Server (86%).', 'Info', '192.168.10.31', 'Safari on macOS'),
(2, 'Admin', 'Administration / HR', '2026-07-25 13:48:00', 'Applicant Added', 'Screening', 'applicant', 'APP-1040', 'Added via document screening — referral source.', 'Info', '192.168.10.22', 'Edge on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-25 16:30:00', 'Applicant Added', 'Screening', 'applicant', 'APP-1041', 'Added via document screening — online portal, scored 96%.', 'Info', '192.168.10.22', 'Edge on Windows'),
(3, 'Admin', 'Front Office', '2026-07-26 09:00:00', 'Interview Booked', 'Interview Scheduling', 'applicant', 'APP-1041', 'On-site interview booked for 2026-07-28, 09:00 AM.', 'Info', '192.168.10.31', 'Safari on macOS'),
(2, 'Admin', 'Administration / HR', '2026-07-26 09:20:00', 'Interview Booked', 'Interview Scheduling', 'applicant', 'APP-1033', 'Virtual interview booked for 2026-07-28, 01:30 PM.', 'Info', '192.168.10.22', 'Edge on Windows'),
(NULL, 'F&B Director', 'Food & Beverage', '2026-07-26 10:10:00', 'Interview Completed', 'Interview Scheduling', 'applicant', 'APP-1036', 'Cook test completed, solid knife skills and station timing.', 'Info', '192.168.10.2', 'Chrome on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-26 10:45:00', 'Assessment Started', 'Assessment', 'applicant', 'APP-1036', 'Practical cook test assessment started.', 'Info', '192.168.10.22', 'Edge on Windows'),
(2, 'Admin', 'Administration / HR', '2026-07-26 11:30:00', 'Assessment Accepted', 'Assessment', 'applicant', 'APP-1036', 'Assessment score 82% — advanced to job offer.', 'Info', '192.168.10.22', 'Edge on Windows'),
(NULL, 'F&B Director', 'Food & Beverage', '2026-07-27 14:00:00', 'Assessment Started', 'Assessment', 'applicant', 'APP-1035', 'Mixology practical assessment started.', 'Info', '192.168.10.2', 'Chrome on Windows'),
(NULL, 'F&B Director', 'Food & Beverage', '2026-07-27 15:10:00', 'Assessment Accepted', 'Assessment', 'applicant', 'APP-1035', 'Assessment score 88% — advanced to job offer.', 'Info', '192.168.10.2', 'Chrome on Windows'),
(3, 'Admin', 'Front Office', '2026-07-28 09:05:00', 'Interview Completed', 'Interview Scheduling', 'applicant', 'APP-1041', 'Front office simulation completed successfully.', 'Info', '192.168.10.31', 'Safari on macOS'),
(2, 'Admin', 'Administration / HR', '2026-07-28 13:45:00', 'Interview No-Show', 'Interview Scheduling', 'applicant', 'APP-1033', 'Candidate did not join the virtual meeting room.', 'Warning', '192.168.10.22', 'Edge on Windows'),
(NULL, 'F&B Director', 'Food & Beverage', '2026-07-29 16:30:00', 'Interview Cancelled', 'Interview Scheduling', 'applicant', 'APP-1035', 'Follow-up panel interview cancelled — role already filled.', 'Info', '192.168.10.2', 'Chrome on Windows');


-- social_recognitions
INSERT INTO `social_recognitions` (`recognition_id`, `sender_employee_id`, `recipient_employee_id`, `sender_name`, `recipient_name`, `sender_role`, `recipient_role`, `core_value`, `message`, `clap_count`, `heart_count`, `star_count`, `fire_count`, `created_at`, `updated_at`) VALUES
(1, NULL, 5, 'Chef Marco Rossi', 'Kevin Dela Cruz', 'Executive Chef · F&B', 'Line Cook · Kitchen / Culinary', 'Teamwork & Malasakit', 'Stepped up during the 200-guest executive banquet dinner rush and ensured flawless plating and zero delays!', 14, 8, 6, 5, '2026-08-21 09:30:00', '2026-08-21 09:30:00'),
(2, 3, 2, 'Paolo Cruz', 'Maria Santos', 'Payroll & HR Specialist · Administration / HR', 'Guest Relations Officer · Front Office', 'Guest Delight', 'Received a glowing 5-star TripAdvisor review from our corporate VIP praising your warmth, attentiveness, and swift check-in!', 19, 12, 10, 4, '2026-08-20 14:15:00', '2026-08-20 14:15:00'),
(3, 5, NULL, 'Kevin Dela Cruz', 'Chef Marco Rossi', 'Line Cook · Kitchen / Culinary', 'Executive Chef · F&B', 'Going the Extra Mile', 'Thank you for mentoring the team through the new seasonal tasting menu prep and always looking out for kitchen crew welfare!', 11, 7, 5, 2, '2026-08-19 17:00:00', '2026-08-19 17:00:00'),
(4, NULL, 7, 'Elena Torres', 'Ricardo Gomez', 'Housekeeping Supervisor · Housekeeping', 'Housekeeping Attendant · Housekeeping', 'Operational Excellence', 'Maintained a 100% spotless inspection pass rate across all 30 deluxe executive suites on Floor 8 with zero guest callbacks.', 9, 5, 8, 3, '2026-08-18 11:20:00', '2026-08-18 11:20:00');


-- reactions_json updates (Phase 3e)
UPDATE `social_recognitions` SET `reactions_json` = '{"1": ["clap", "star"]}' WHERE `recognition_id` = 1;
UPDATE `social_recognitions` SET `reactions_json` = '{"1": ["heart"]}' WHERE `recognition_id` = 2;
UPDATE `social_recognitions` SET `reactions_json` = '{"1": ["fire"]}' WHERE `recognition_id` = 4;

-- recognition_reactions (inlined into social_recognitions.reactions_json via migration)

-- announcements
INSERT INTO `announcements` (`published_date`, `title`, `body`, `audience`, `created_by_user_id`, `status`) VALUES
('2026-05-24', 'Job Fair: Hotel & Restaurant Careers Day', 'Walk-in interviews for Front Office, F&B, and Kitchen roles at the Grand Ballroom.', 'All', 1, 'published'),
('2026-05-18', 'TESDA Certification Sponsorship', 'Oxford Suites now sponsors NC II certification for qualified regular employees.', 'All', 1, 'published'),
('2026-05-02', 'Service Excellence Awards 2026', 'Congratulations to Front Office for the highest guest satisfaction score this quarter.', 'All', 1, 'published');

-- system_settings
INSERT INTO `system_settings` (`setting_key`, `setting_value`, `updated_by_user_id`) VALUES
('company.name', '{"value": "Oxford Suites Makati"}', 1),
('company.timezone', '{"value": "Asia/Manila"}', 1),
('password_policy', '{"minLength": 8, "requireUppercase": true, "requireLowercase": true, "requireNumber": true, "requireSymbol": true, "twoFactor": true, "sessionTimeout": "30 minutes", "maxLoginAttempts": "3 attempts"}', 1),
('default_password', '{"password": "Oxford@2026"}', 1),
('recruitment.screening.enabled', '{"value": true}', 1),
('ess.default_processing_role', '{"value": "Admin"}', 1);

-- interview facilities (Phase 4b inlined the facilities table into this key).
-- IGNORE keeps the rows written by the consolidation migration on migrate:fresh.
INSERT IGNORE INTO `system_settings` (`setting_key`, `setting_value`, `updated_by_user_id`) VALUES
('interview.facilities', '[{"facility_id":1,"name":"Room 1","type":"On-site","location":"Oxford Suites Makati, HR Office, 3rd Floor","capacity":1,"icon":"room","description":"Primary on-site interview room with guest-facing setup.","is_active":true,"created_at":"2026-10-18 17:06:12","updated_at":"2026-10-18 17:06:12"},{"facility_id":2,"name":"Room 2","type":"On-site","location":"Oxford Suites Makati, HR Office, 3rd Floor","capacity":1,"icon":"room","description":"Secondary on-site interview room for panel interviews.","is_active":true,"created_at":"2026-10-18 17:06:12","updated_at":"2026-10-18 17:06:12"},{"facility_id":3,"name":"Room 3","type":"On-site","location":"Oxford Suites Makati, HR Office, 3rd Floor","capacity":2,"icon":"room","description":"Practical demonstration room for hands-on assessments.","is_active":true,"created_at":"2026-10-18 17:06:12","updated_at":"2026-10-18 17:06:12"},{"facility_id":4,"name":"Online Interview","type":"Virtual","location":"meet.oxfordsuites.ph/interview-room","capacity":5,"icon":"online","description":"Virtual interview room hosted on the company meeting platform.","is_active":true,"created_at":"2026-10-18 17:06:12","updated_at":"2026-10-18 17:06:12"}]', 1);

-- Backfill round for interview_assessment rows inserted by pre-migration seed data
UPDATE `applicant_evaluations` SET `round` = 'Initial' WHERE `eval_type` = 'interview_assessment' AND `round` IS NULL;

SET FOREIGN_KEY_CHECKS=1;
