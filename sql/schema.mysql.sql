-- =========================================================================
-- ADC 牙科连锁管理系统 · MySQL 8 结构（生产环境用）
-- 与 schema.sqlite.sql 一一对应；连接信息在 .env 中配置（当前留空）。
-- =========================================================================

CREATE TABLE IF NOT EXISTS clinic (
  clinic_id       BIGINT AUTO_INCREMENT PRIMARY KEY,
  clinic_name     VARCHAR(60)  NOT NULL COMMENT '诊所名称(实现补充,用于展示)',
  postal_address  VARCHAR(150) NOT NULL COMMENT '邮政地址',
  supervisor_name VARCHAR(50)  NOT NULL COMMENT '主管姓名',
  phone           VARCHAR(20)  NOT NULL COMMENT '电话号码',
  email           VARCHAR(50)  DEFAULT NULL COMMENT '电子邮箱',
  area_m2         DOUBLE       DEFAULT NULL COMMENT '办公面积(平方米)',
  KEY idx_clinic_area (area_m2)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='诊所信息表 clinic';

CREATE TABLE IF NOT EXISTS patient (
  patient_id              BIGINT AUTO_INCREMENT PRIMARY KEY,
  name                    VARCHAR(50)  NOT NULL,
  date_of_birth           DATE         DEFAULT NULL,
  billing_address         VARCHAR(150) DEFAULT NULL,
  phone                   VARCHAR(20)  NOT NULL,
  email                   VARCHAR(50)  DEFAULT NULL,
  emergency_contact_name  VARCHAR(50)  NOT NULL,
  emergency_contact_phone VARCHAR(20)  NOT NULL,
  created_at              DATETIME     DEFAULT NULL,
  KEY idx_patient_phone (phone),
  KEY idx_patient_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='患者信息表 patient';

CREATE TABLE IF NOT EXISTS allergy (
  allergy_id   BIGINT AUTO_INCREMENT PRIMARY KEY,
  allergy_name VARCHAR(50) NOT NULL,
  UNIQUE KEY uk_allergy_name (allergy_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='过敏症表 allergy';

CREATE TABLE IF NOT EXISTS patient_allergy (
  patient_id BIGINT NOT NULL,
  allergy_id BIGINT NOT NULL,
  PRIMARY KEY (patient_id, allergy_id),
  CONSTRAINT fk_pa_patient FOREIGN KEY (patient_id) REFERENCES patient (patient_id) ON DELETE CASCADE,
  CONSTRAINT fk_pa_allergy FOREIGN KEY (allergy_id) REFERENCES allergy (allergy_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='患者过敏记录表 patient_allergy';

CREATE TABLE IF NOT EXISTS dentist (
  dentist_id    BIGINT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(50)  NOT NULL,
  date_of_birth DATE         DEFAULT NULL,
  home_address  VARCHAR(150) DEFAULT NULL,
  phone         VARCHAR(20)  NOT NULL,
  email         VARCHAR(50)  DEFAULT NULL,
  is_partner    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否合伙人(激励比例)',
  KEY idx_dentist_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='牙医信息表 dentist';

CREATE TABLE IF NOT EXISTS qualification (
  qualification_id   BIGINT AUTO_INCREMENT PRIMARY KEY,
  qualification_name VARCHAR(50) NOT NULL,
  UNIQUE KEY uk_qual_name (qualification_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='资格证书表 qualification';

CREATE TABLE IF NOT EXISTS dentist_qualification (
  dentist_id       BIGINT NOT NULL,
  qualification_id BIGINT NOT NULL,
  assigned_date    DATE   DEFAULT NULL,
  PRIMARY KEY (dentist_id, qualification_id),
  CONSTRAINT fk_dq_dentist FOREIGN KEY (dentist_id) REFERENCES dentist (dentist_id) ON DELETE CASCADE,
  CONSTRAINT fk_dq_qual FOREIGN KEY (qualification_id) REFERENCES qualification (qualification_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='牙医资格记录表 dentist_qualification';

CREATE TABLE IF NOT EXISTS visit (
  visit_id      BIGINT AUTO_INCREMENT PRIMARY KEY,
  patient_id    BIGINT      NOT NULL,
  dentist_id    BIGINT      NOT NULL,
  clinic_id     BIGINT      NOT NULL,
  visit_date    DATE        NOT NULL,
  visit_time    VARCHAR(10) NOT NULL,
  special_note  VARCHAR(200) DEFAULT NULL,
  attended      TINYINT(1)  NOT NULL DEFAULT 0 COMMENT '到诊标志',
  cancelled     TINYINT(1)  NOT NULL DEFAULT 0 COMMENT '取消标志(状态机实现补充)',
  cancel_reason VARCHAR(100) DEFAULT NULL,
  cancelled_at  DATETIME    DEFAULT NULL,
  created_at    DATETIME    DEFAULT NULL,
  KEY idx_visit_date (visit_date),
  KEY idx_visit_dentist (dentist_id, visit_date, visit_time),
  KEY idx_visit_patient (patient_id, visit_date),
  KEY idx_visit_clinic (clinic_id, visit_date),
  CONSTRAINT fk_visit_patient FOREIGN KEY (patient_id) REFERENCES patient (patient_id),
  CONSTRAINT fk_visit_dentist FOREIGN KEY (dentist_id) REFERENCES dentist (dentist_id),
  CONSTRAINT fk_visit_clinic FOREIGN KEY (clinic_id) REFERENCES clinic (clinic_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='就诊记录表 visit';

CREATE TABLE IF NOT EXISTS treatment (
  treatment_id        BIGINT AUTO_INCREMENT PRIMARY KEY,
  treatment_name      VARCHAR(50) NOT NULL,
  standard_unit_price DOUBLE      NOT NULL,
  UNIQUE KEY uk_treatment_name (treatment_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='治疗项目表 treatment';

CREATE TABLE IF NOT EXISTS visit_treatment (
  detail_id    BIGINT AUTO_INCREMENT PRIMARY KEY,
  visit_id     BIGINT NOT NULL,
  treatment_id BIGINT NOT NULL,
  units        INT    NOT NULL,
  unit_price   DOUBLE NOT NULL COMMENT '计价时点单价快照',
  subtotal     DOUBLE NOT NULL,
  KEY idx_detail_visit (visit_id),
  CONSTRAINT fk_vt_visit FOREIGN KEY (visit_id) REFERENCES visit (visit_id) ON DELETE CASCADE,
  CONSTRAINT fk_vt_treatment FOREIGN KEY (treatment_id) REFERENCES treatment (treatment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='就诊治疗明细表 visit_treatment';

CREATE TABLE IF NOT EXISTS invoice (
  invoice_id   BIGINT AUTO_INCREMENT PRIMARY KEY,
  visit_id     BIGINT NOT NULL,
  invoice_date DATE   NOT NULL,
  total_price  DOUBLE NOT NULL,
  status       VARCHAR(10) NOT NULL DEFAULT 'ISSUED' COMMENT 'ISSUED/VOID(状态机实现补充)',
  void_reason  VARCHAR(100) DEFAULT NULL,
  void_by      BIGINT DEFAULT NULL,
  void_at      DATETIME DEFAULT NULL,
  UNIQUE KEY uk_invoice_visit (visit_id),
  KEY idx_invoice_date (invoice_date),
  CONSTRAINT fk_invoice_visit FOREIGN KEY (visit_id) REFERENCES visit (visit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='结算单表 invoice';

CREATE TABLE IF NOT EXISTS performance (
  performance_id    BIGINT AUTO_INCREMENT PRIMARY KEY,
  dentist_id        BIGINT NOT NULL,
  quarter           VARCHAR(10) NOT NULL,
  revenue           DOUBLE NOT NULL,
  cost              DOUBLE NOT NULL,
  operating_expense DOUBLE NOT NULL,
  incentive         DOUBLE NOT NULL,
  closed_at         DATETIME DEFAULT NULL,
  UNIQUE KEY uk_perf_dentist_quarter (dentist_id, quarter),
  CONSTRAINT fk_perf_dentist FOREIGN KEY (dentist_id) REFERENCES dentist (dentist_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='业绩记录表 performance';

CREATE TABLE IF NOT EXISTS sys_user (
  user_id       BIGINT AUTO_INCREMENT PRIMARY KEY,
  account       VARCHAR(40) NOT NULL,
  password_hash VARCHAR(200) NOT NULL,
  display_name  VARCHAR(50) NOT NULL,
  role          VARCHAR(20) NOT NULL COMMENT 'reception/dentist/manager/admin/patient',
  clinic_id     BIGINT DEFAULT NULL,
  dentist_id    BIGINT DEFAULT NULL,
  patient_id    BIGINT DEFAULT NULL,
  phone         VARCHAR(20) DEFAULT NULL,
  active        TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uk_user_account (account)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统用户表(登录认证,实现补充)';
