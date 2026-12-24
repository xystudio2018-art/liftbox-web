-- Cloudflare D1 Schema for Elevator Unified Portal (elevator/)
-- Execute with: npx wrangler d1 execute elevator-db --remote --file=./schema.sql
-- 说明：合并原「线束选型系统」(harness-db) 的品牌/线束/连接器/访问记录/管理员/用户进度表，
--       作为统一总后台（项目-客户-设备-报告 + 访问记录 + 用户进度 + 管理员账号）的唯一数据源。

/* ===== 管理员与登录会话 ===== */
CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',            -- 'superadmin' | 'admin'
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_user ON admin_sessions(user_id);
CREATE TABLE IF NOT EXISTS login_failures (
  ip TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

/* ===== 站点配置公开数据（品牌 / 线束 / 连接器） ===== */
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS brands (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  common_harnesses TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS harnesses (
  id INTEGER PRIMARY KEY,
  part_no TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,
  key_code TEXT NOT NULL,
  colors TEXT NOT NULL DEFAULT '[]',
  map_json TEXT NOT NULL DEFAULT '{}',
  signal_pins TEXT NOT NULL DEFAULT '[]',
  led_pins TEXT NOT NULL DEFAULT '[]',
  wire_set TEXT NOT NULL DEFAULT '[]',
  pin_roles TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',
  pdf TEXT NOT NULL DEFAULT '',
  schematic TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS connectors (
  key TEXT PRIMARY KEY,
  code TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  pitch TEXT NOT NULL DEFAULT '',
  pins INTEGER NOT NULL DEFAULT 4,
  type TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  series TEXT NOT NULL DEFAULT '',
  desc TEXT NOT NULL DEFAULT '',
  photo TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT ''
);

/* ===== 前台客户免密账号（邮箱/手机号） ===== */
CREATE TABLE IF NOT EXISTS user_accounts (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL,
  draft_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_token ON user_accounts(token_hash);

/* ===== 项目 / 选型报告 / 设备绑定 / 部署进度 ===== */
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_account TEXT NOT NULL,
  name TEXT NOT NULL,
  site TEXT DEFAULT '',
  address TEXT DEFAULT '',
  elevator_brand TEXT DEFAULT '',
  floor_count INTEGER DEFAULT 0,
  car_top_power TEXT DEFAULT 'unknown',
  car_top_power_note TEXT DEFAULT '',
  contact_name TEXT DEFAULT '',
  contact_phone TEXT DEFAULT '',
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'survey_pending',
  survey_json TEXT,
  report_ids_json TEXT DEFAULT '[]',
  device_json TEXT,
  deployment_json TEXT,
  deploy_logs_json TEXT DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_account, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  user_account TEXT DEFAULT '',
  project_id TEXT,
  brand TEXT DEFAULT '',
  connector_key TEXT DEFAULT '',
  connector_name TEXT DEFAULT '',
  pin_colors_json TEXT DEFAULT '[]',
  matched_harness_json TEXT DEFAULT '[]',
  selected_harness TEXT,
  custom_pinout_json TEXT,
  photos_json TEXT DEFAULT '[]',
  contact_json TEXT DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(user_account, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_project ON reports(project_id);

/* ===== 上传资源（owner_id='__admin__' 为公开的后台素材：连接器图/3D模型/图纸） ===== */
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  owner_identifier TEXT NOT NULL,
  mime TEXT NOT NULL,
  name TEXT DEFAULT '',
  data_b64 TEXT NOT NULL,
  size INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_uploads_owner ON uploads(owner_id);

/* ===== 页面访问记录 ===== */
CREATE TABLE IF NOT EXISTS visit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '',
  referer TEXT NOT NULL DEFAULT '',
  ua TEXT NOT NULL DEFAULT '',
  is_mobile INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_visit_logs_ip_path ON visit_logs(ip, path, id DESC);
CREATE INDEX IF NOT EXISTS idx_visit_logs_created ON visit_logs(created_at DESC);

/* ===== 工厂检测记录（/ble/factory 引导式测试，每次检测一条；同设备保留历次尝试） ===== */
CREATE TABLE IF NOT EXISTS factory_tests (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,                     -- 梯控 SN / 模组 UUID
  ble_name TEXT NOT NULL DEFAULT '',
  imei TEXT NOT NULL DEFAULT '',
  iccid TEXT NOT NULL DEFAULT '',
  fw_version TEXT NOT NULL DEFAULT '',
  operator_id TEXT NOT NULL DEFAULT '',
  operator_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'in_progress',  -- in_progress | passed | failed
  steps_json TEXT NOT NULL DEFAULT '{}',       -- {deviceInfo, floors, doorOpen, doorClose, pressure, provision, network}
  pressure_json TEXT NOT NULL DEFAULT '{}',
  network_json TEXT NOT NULL DEFAULT '{}',
  provision_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_factory_tests_device ON factory_tests(device_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_factory_tests_status ON factory_tests(status);
CREATE INDEX IF NOT EXISTS idx_factory_tests_started ON factory_tests(started_at DESC);

/* ===== 工厂发货记录（测试通过的梯控发货至「线束完成」项目，记录机器人 SN） ===== */
CREATE TABLE IF NOT EXISTS factory_shipments (
  id TEXT PRIMARY KEY,
  test_id TEXT NOT NULL DEFAULT '',
  device_id TEXT NOT NULL UNIQUE,              -- 一台梯控只能发货一次
  ble_name TEXT NOT NULL DEFAULT '',
  imei TEXT NOT NULL DEFAULT '',
  iccid TEXT NOT NULL DEFAULT '',
  fw_version TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL DEFAULT '',
  user_account TEXT NOT NULL DEFAULT '',
  project_address TEXT NOT NULL DEFAULT '',
  robot_sn TEXT NOT NULL DEFAULT '',
  shipped_by_id TEXT NOT NULL DEFAULT '',
  shipped_by_name TEXT NOT NULL DEFAULT '',
  shipped_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_factory_shipments_shipped ON factory_shipments(shipped_at DESC);

/* ===== 工厂退货 / 返厂记录（保留历次发货快照、项目解绑明细与处理人，设备可重新作为待测机） ===== */
CREATE TABLE IF NOT EXISTS factory_returns (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL DEFAULT '',
  device_id TEXT NOT NULL,
  ble_name TEXT NOT NULL DEFAULT '',
  imei TEXT NOT NULL DEFAULT '',
  iccid TEXT NOT NULL DEFAULT '',
  fw_version TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL DEFAULT '',
  project_name TEXT NOT NULL DEFAULT '',
  user_account TEXT NOT NULL DEFAULT '',
  project_address TEXT NOT NULL DEFAULT '',
  robot_sn TEXT NOT NULL DEFAULT '',
  shipped_by_id TEXT NOT NULL DEFAULT '',
  shipped_by_name TEXT NOT NULL DEFAULT '',
  shipped_at TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  returned_by_id TEXT NOT NULL DEFAULT '',
  returned_by_name TEXT NOT NULL DEFAULT '',
  returned_at TEXT NOT NULL,
  unbound_projects_json TEXT NOT NULL DEFAULT '[]',
  new_test_id TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'factory_ble'
);
CREATE INDEX IF NOT EXISTS idx_factory_returns_device ON factory_returns(device_id, returned_at DESC);
CREATE INDEX IF NOT EXISTS idx_factory_returns_at ON factory_returns(returned_at DESC);
CREATE INDEX IF NOT EXISTS idx_factory_shipments_project ON factory_shipments(project_id);
CREATE INDEX IF NOT EXISTS idx_factory_shipments_shipped ON factory_shipments(shipped_at DESC);

CREATE TABLE IF NOT EXISTS kv_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
