-- =========================================================================
-- ADC 牙科连锁管理系统 · SQLite 结构（本地开发 / 演示用）
-- 12 张业务表严格对应设计文档表 3-1 ~ 3-12；
-- 另加 sys_user（登录认证）与 visit/invoice 的状态跟踪列（状态机所需，
-- 见 README「与设计文档的对应关系」说明）。
-- =========================================================================

CREATE TABLE IF NOT EXISTS clinic (
  clinic_id       INTEGER PRIMARY KEY AUTOINCREMENT,
  clinic_name     TEXT    NOT NULL,
  postal_address  TEXT    NOT NULL,
  supervisor_name TEXT    NOT NULL,
  phone           TEXT    NOT NULL,
  email           TEXT,
  area_m2         REAL
);

CREATE TABLE IF NOT EXISTS patient (
  patient_id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name                   TEXT NOT NULL,
  date_of_birth          TEXT,
  billing_address        TEXT,
  phone                  TEXT NOT NULL,
  email                  TEXT,
  emergency_contact_name  TEXT NOT NULL,
  emergency_contact_phone TEXT NOT NULL,
  created_at             TEXT
);

CREATE TABLE IF NOT EXISTS allergy (
  allergy_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  allergy_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patient_allergy (
  patient_id INTEGER NOT NULL REFERENCES patient(patient_id) ON DELETE CASCADE,
  allergy_id INTEGER NOT NULL REFERENCES allergy(allergy_id) ON DELETE CASCADE,
  PRIMARY KEY (patient_id, allergy_id)
);

CREATE TABLE IF NOT EXISTS dentist (
  dentist_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  date_of_birth TEXT,
  home_address  TEXT,
  phone         TEXT NOT NULL,
  email         TEXT,
  is_partner    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS qualification (
  qualification_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  qualification_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dentist_qualification (
  dentist_id       INTEGER NOT NULL REFERENCES dentist(dentist_id) ON DELETE CASCADE,
  qualification_id INTEGER NOT NULL REFERENCES qualification(qualification_id) ON DELETE CASCADE,
  assigned_date    TEXT,
  PRIMARY KEY (dentist_id, qualification_id)
);

CREATE TABLE IF NOT EXISTS visit (
  visit_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id   INTEGER NOT NULL REFERENCES patient(patient_id),
  dentist_id   INTEGER NOT NULL REFERENCES dentist(dentist_id),
  clinic_id    INTEGER NOT NULL REFERENCES clinic(clinic_id),
  visit_date   TEXT NOT NULL,
  visit_time   TEXT NOT NULL,
  special_note TEXT,
  attended     INTEGER NOT NULL DEFAULT 0,
  cancelled    INTEGER NOT NULL DEFAULT 0,
  cancel_reason TEXT,
  cancelled_at TEXT,
  created_at   TEXT
);

CREATE TABLE IF NOT EXISTS treatment (
  treatment_id        INTEGER PRIMARY KEY AUTOINCREMENT,
  treatment_name      TEXT NOT NULL,
  standard_unit_price REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS visit_treatment (
  detail_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id     INTEGER NOT NULL REFERENCES visit(visit_id) ON DELETE CASCADE,
  treatment_id INTEGER NOT NULL REFERENCES treatment(treatment_id),
  units        INTEGER NOT NULL,
  unit_price   REAL NOT NULL,
  subtotal     REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS invoice (
  invoice_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id     INTEGER NOT NULL UNIQUE REFERENCES visit(visit_id),
  invoice_date TEXT NOT NULL,
  total_price  REAL NOT NULL,
  status       TEXT NOT NULL DEFAULT 'ISSUED',
  void_reason  TEXT,
  void_by      INTEGER,
  void_at      TEXT
);

CREATE TABLE IF NOT EXISTS performance (
  performance_id  INTEGER PRIMARY KEY AUTOINCREMENT,
  dentist_id      INTEGER NOT NULL REFERENCES dentist(dentist_id),
  quarter         TEXT NOT NULL,
  revenue         REAL NOT NULL,
  cost            REAL NOT NULL,
  operating_expense REAL NOT NULL,
  incentive       REAL NOT NULL,
  closed_at       TEXT,
  UNIQUE (dentist_id, quarter)
);

CREATE TABLE IF NOT EXISTS sys_user (
  user_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  account      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role         TEXT NOT NULL,
  clinic_id    INTEGER,
  dentist_id   INTEGER,
  patient_id   INTEGER,
  phone        TEXT,
  active       INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_visit_date ON visit (visit_date);
CREATE INDEX IF NOT EXISTS idx_visit_dentist ON visit (dentist_id, visit_date);
CREATE INDEX IF NOT EXISTS idx_visit_patient ON visit (patient_id, visit_date);
CREATE INDEX IF NOT EXISTS idx_visit_clinic ON visit (clinic_id, visit_date);
CREATE INDEX IF NOT EXISTS idx_detail_visit ON visit_treatment (visit_id);
CREATE INDEX IF NOT EXISTS idx_invoice_visit ON invoice (visit_id);
CREATE INDEX IF NOT EXISTS idx_perf_quarter ON performance (quarter);
