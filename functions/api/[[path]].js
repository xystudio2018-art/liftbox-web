/* Cloudflare Pages Functions + D1 API Router for elevator/
 * 同源部署，免密邮箱/手机号登录（qy_user_token HttpOnly Cookie），支持项目/调研/选型/设备绑定/部署追踪。
 */

const USER_COOKIE = 'qy_user_token';
const USER_COOKIE_TTL_SEC = 180 * 24 * 60 * 60; // 180 天
const SESSION_COOKIE = 'qy_admin_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAIL = 5;
const PBKDF2_ITERS = 100000;

function hexBytes(buf) {
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function unhexStr(str) {
  const bytes = new Uint8Array(str.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(str.substr(i * 2, 2), 16);
  return bytes;
}
function timingSafeEq(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function hashAdminPass(password, saltHex) {
  const saltBytes = saltHex ? unhexStr(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: PBKDF2_ITERS, hash: 'SHA-256' }, key, 256);
  return { salt: hexBytes(saltBytes), hash: hexBytes(bits) };
}
async function verifyAdminPass(password, user) {
  if (!user || !user.salt || !user.password_hash) return false;
  try {
    const { hash } = await hashAdminPass(password, user.salt);
    return timingSafeEq(hash, user.password_hash);
  } catch { return false; }
}
function safeAdminUser(u) {
  return {
    id: u.id, username: u.username, displayName: u.display_name || u.username,
    role: u.role || 'admin', createdAt: u.created_at || null, lastLoginAt: u.last_login_at || null
  };
}
function buildNamedCookie(request, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (isHttps(request)) parts.push('Secure');
  return parts.join('; ');
}
async function getAdminFromReq(request, db) {
  const raw = parseCookies(request)[SESSION_COOKIE];
  if (!raw) return null;
  const th = await sha256Hex(raw);
  const row = await db.prepare(
    'SELECT u.* FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(th, Date.now()).first();
  return row || null;
}
function rowToBrand(b) {
  return { id: b.id, name: b.name, enabled: b.enabled !== 0, commonHarnesses: parseJSON(b.common_harnesses, []), note: b.note || '' };
}
function rowToHarness(h) {
  return {
    id: h.id, partNo: h.part_no || '', code: h.code, key: h.key_code,
    colors: parseJSON(h.colors, []), map: parseJSON(h.map_json, {}),
    signalPins: parseJSON(h.signal_pins, []), ledPins: parseJSON(h.led_pins, []),
    wireSet: parseJSON(h.wire_set, []), pinRoles: parseJSON(h.pin_roles, []),
    note: h.note || '', pdf: h.pdf || '', schematic: h.schematic || ''
  };
}
function rowToConnector(c) {
  return {
    key: c.key, code: c.code || c.key, name: c.name || '', pitch: c.pitch || '',
    pins: c.pins || 4, type: c.type || '', brand: c.brand || '', series: c.series || '',
    desc: c.desc || '', photo: c.photo || '', model: c.model || '',
    sortOrder: c.sort_order || 0, updatedAt: c.updated_at || ''
  };
}

const PROJECT_STATUSES = [
  'survey_pending', 'survey_done', 'harness_pending', 'harness_done',
  'shipped', 'ble_bound', 'deploying', 'completed', 'swapping', 'cancelled'
];

function statusRank(s) {
  const i = PROJECT_STATUSES.indexOf(s);
  return i >= 0 ? i : -1;
}

function uid(prefix) {
  const rnd = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(rnd).map(b => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}

/* 设备绑定/换绑统一以 15 位 IMEI 为唯一输入，BLE 名称 = 固定前缀 + IMEI 后 4 位 */
const IMEI_LENGTH = 15;
const BLE_NAME_PREFIX = 'ELEVATOR_CONFIG_';
function normalizeImei(raw) {
  return String(raw == null ? '' : raw).trim().replace(/[\s-]/g, '');
}
function isValidImei(imei) {
  return new RegExp('^\\d{' + IMEI_LENGTH + '}$').test(String(imei || ''));
}
function deriveBleName(imei) {
  return BLE_NAME_PREFIX + String(imei).slice(-4);
}
function parseBindImei(body) {
  const imei = normalizeImei(body && (body.imei || body.deviceId));
  if (!isValidImei(imei)) {
    return {
      error: `请输入 ${IMEI_LENGTH} 位纯数字 IMEI（绑定/换绑只需输入 IMEI，无需填写 BLE 名称）`,
      code: 'INVALID_IMEI',
      expectedLength: IMEI_LENGTH
    };
  }
  return { imei, deviceId: imei, bleName: deriveBleName(imei) };
}

async function sha256Hex(raw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(raw)));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function randomTokenHex() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

function parseJSON(str, fallback) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

function parseCookies(request) {
  const hdr = request.headers.get('Cookie') || '';
  const out = {};
  hdr.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  });
  return out;
}

function normalizeIdentifier(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) return s.toLowerCase();
  const digits = s.replace(/[^\d+]/g, '');
  const pure = digits.replace(/\+/g, '');
  if (pure.length >= 6 && pure.length <= 16) return digits;
  return null;
}

function isHttps(request) {
  try { return new URL(request.url).protocol === 'https:'; } catch { return false; }
}

function buildUserCookie(request, token, maxAgeSec) {
  const parts = [
    `${USER_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`
  ];
  if (isHttps(request)) parts.push('Secure');
  return parts.join('; ');
}

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders
    }
  });
}

async function readBody(request) {
  try { return await request.json(); } catch { return {}; }
}

function rowToProject(row) {
  if (!row) return null;
  return {
    id: row.id,
    userAccount: row.user_account,
    name: row.name,
    site: row.site || '',
    address: row.address || '',
    elevatorBrand: row.elevator_brand || '',
    floorCount: Number(row.floor_count) || 0,
    carTopPower: row.car_top_power || 'unknown',
    carTopPowerNote: row.car_top_power_note || '',
    contactName: row.contact_name || '',
    contactPhone: row.contact_phone || '',
    note: row.note || '',
    status: row.status || 'survey_pending',
    survey: parseJSON(row.survey_json, null),
    reportIds: parseJSON(row.report_ids_json, []),
    device: parseJSON(row.device_json, null),
    deployment: parseJSON(row.deployment_json, {
      floorTop: Number(row.floor_count) || 0,
      configuredFloors: 0,
      totalTags: 0,
      dupConflicts: 0,
      floors: [],
      callTest: { ok: [], fail: [], skip: [], updatedAt: null },
      updatedAt: null
    }),
    deployLogs: parseJSON(row.deploy_logs_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function rowToReport(row) {
  if (!row) return null;
  return {
    id: row.id,
    createdAt: row.created_at,
    userAccount: row.user_account || '',
    projectId: row.project_id || null,
    brand: row.brand || '',
    connectorKey: row.connector_key || '',
    connectorName: row.connector_name || '',
    pinColors: parseJSON(row.pin_colors_json, []),
    matchedHarness: parseJSON(row.matched_harness_json, []),
    selectedHarness: row.selected_harness || null,
    customPinout: parseJSON(row.custom_pinout_json, null),
    photos: parseJSON(row.photos_json, []),
    contact: parseJSON(row.contact_json, {}),
    status: row.status || 'new'
  };
}

async function getUserFromReq(request, db) {
  const cookies = parseCookies(request);
  const raw = cookies[USER_COOKIE];
  if (!raw) return null;
  const th = await sha256Hex(raw);
  const row = await db.prepare('SELECT * FROM user_accounts WHERE token_hash = ? LIMIT 1').bind(th).first();
  return row || null;
}

async function getUserHistory(db, identifier) {
  const res = await db.prepare('SELECT * FROM reports WHERE user_account = ? ORDER BY created_at DESC LIMIT 100').bind(identifier).all();
  return (res.results || []).map(rowToReport);
}

/* ===== 工厂检测 / 发货 ===== */
const FACTORY_REQUIRED_STEPS = ['deviceInfo', 'floors', 'doorOpen', 'doorClose', 'pressure', 'provision', 'network'];
const FACTORY_STEP_LABELS = {
  deviceInfo: '设备信息', floors: '楼层灯光', doorOpen: '开门测试', doorClose: '关门测试',
  pressure: '气压检测', provision: '配网', network: '网络诊断'
};
const PROJECT_STATUS_LABELS = {
  survey_pending: '待调研', survey_done: '已调研', harness_pending: '待选型', harness_done: '线束完成',
  shipped: '已发货', ble_bound: '已绑设备', deploying: '部署中', completed: '已完成',
  swapping: '换机中', cancelled: '撤销'
};

function rowToFactoryTest(r) {
  if (!r) return null;
  return {
    id: r.id,
    deviceId: r.device_id,
    bleName: r.ble_name || '',
    imei: r.imei || '',
    iccid: r.iccid || '',
    fwVersion: r.fw_version || '',
    operatorId: r.operator_id || '',
    operatorName: r.operator_name || '',
    status: r.status || 'in_progress',
    steps: parseJSON(r.steps_json, {}) || {},
    pressure: parseJSON(r.pressure_json, {}) || {},
    network: parseJSON(r.network_json, {}) || {},
    provision: parseJSON(r.provision_json, {}) || {},
    notes: r.notes || '',
    startedAt: r.started_at,
    updatedAt: r.updated_at,
    finishedAt: r.finished_at || null
  };
}

function rowToShipment(r) {
  if (!r) return null;
  return {
    id: r.id,
    testId: r.test_id || '',
    deviceId: r.device_id,
    bleName: r.ble_name || '',
    imei: r.imei || '',
    iccid: r.iccid || '',
    fwVersion: r.fw_version || '',
    projectId: r.project_id,
    projectName: r.project_name || '',
    userAccount: r.user_account || '',
    projectAddress: r.project_address || '',
    robotSn: r.robot_sn || '',
    shippedById: r.shipped_by_id || '',
    shippedByName: r.shipped_by_name || '',
    shippedAt: r.shipped_at
  };
}

function rowToReturn(r) {
  if (!r) return null;
  return {
    id: r.id,
    shipmentId: r.shipment_id || '',
    deviceId: r.device_id,
    bleName: r.ble_name || '',
    imei: r.imei || '',
    iccid: r.iccid || '',
    fwVersion: r.fw_version || '',
    projectId: r.project_id || '',
    projectName: r.project_name || '',
    userAccount: r.user_account || '',
    projectAddress: r.project_address || '',
    robotSn: r.robot_sn || '',
    shippedById: r.shipped_by_id || '',
    shippedByName: r.shipped_by_name || '',
    shippedAt: r.shipped_at || '',
    reason: r.reason || '',
    note: r.note || '',
    returnedById: r.returned_by_id || '',
    returnedByName: r.returned_by_name || '',
    returnedAt: r.returned_at,
    unboundProjects: parseJSON(r.unbound_projects_json, []) || [],
    newTestId: r.new_test_id || '',
    source: r.source || 'factory_ble'
  };
}

function factoryStepsPassed(steps) {
  return FACTORY_REQUIRED_STEPS.every(k => !!(steps && steps[k] && steps[k].status === 'passed'));
}

function deviceIdentityKeys(...objs) {
  const keys = new Set();
  objs.forEach(o => {
    if (!o || typeof o !== 'object') return;
    [o.deviceId, o.device_id, o.imei, o.bleName, o.ble_name].filter(Boolean).forEach(k => keys.add(String(k)));
  });
  return Array.from(keys);
}

function projectMatchesDevice(project, keys) {
  const d = parseJSON(project.device_json, null);
  if (!d) return false;
  return deviceIdentityKeys(d).some(k => keys.includes(k));
}

function buildDeviceTimeline(tests, shipments, returns, unboundEvents) {
  const events = [];
  (tests || []).forEach(t => {
    const label = t.status === 'passed' ? '检测通过（合格待发）' : (t.status === 'failed' ? '测试失败' : '新建/继续检测');
    let detail = '操作员 ' + (t.operator_name || '—');
    if (t.finished_at) detail += ' · 完成于 ' + t.finished_at;
    events.push({ at: t.started_at, type: 'test', status: t.status, title: '工厂检测 · ' + label, detail, refId: t.id });
  });
  (shipments || []).forEach(s => {
    events.push({
      at: s.shippedAt || s.shipped_at, type: 'shipment', status: s.status || 'active',
      title: '工厂发货 → ' + (s.projectName || s.project_name || '—'),
      detail: '机器人SN ' + (s.robotSn || s.robot_sn || '未填') + ' · 发货人 ' + (s.shippedByName || s.shipped_by_name || '—') +
        (s.status === 'returned' ? ' · 已退货返厂' : ''),
      refId: s.id || s.shipmentId
    });
  });
  (returns || []).forEach(r => {
    events.push({
      at: r.returnedAt || r.returned_at, type: 'return', status: 'returned',
      title: '退货 / 返厂受理' + (r.reason ? '（' + r.reason + '）' : ''),
      detail: '原发货项目 ' + (r.projectName || r.project_name || '—') + ' · 处理人 ' + (r.returnedByName || r.returned_by_name || '—') +
        (r.note ? ' · 备注：' + r.note : ''),
      refId: r.id
    });
  });
  (unboundEvents || []).forEach(u => {
    events.push({
      at: u.at, type: 'unbind', status: 'unbound',
      title: '项目自动解绑 · ' + (u.projectName || '—'),
      detail: '状态 ' + (u.previousStatus || '—') + ' → ' + (u.nextStatus || '—') + ' · 清除设备绑定',
      refId: u.projectId
    });
  });
  events.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  return events;
}

async function buildFactoryOverview(db) {
  const [testsRes, shipsRes, returnsRes, projRes] = await Promise.all([
    db.prepare('SELECT * FROM factory_tests ORDER BY started_at DESC, updated_at DESC LIMIT 3000').all(),
    db.prepare('SELECT * FROM factory_shipments ORDER BY shipped_at DESC LIMIT 2000').all(),
    db.prepare('SELECT * FROM factory_returns ORDER BY returned_at DESC LIMIT 2000').all(),
    db.prepare('SELECT * FROM projects ORDER BY updated_at DESC LIMIT 2000').all()
  ]);
  const tests = testsRes.results || [];
  const shipments = shipsRes.results || [];
  const returns = returnsRes.results || [];
  const projects = projRes.results || [];

  const shipByDevice = {};
  shipments.forEach(s => { shipByDevice[s.device_id] = s; });
  const returnByDevice = {};
  returns.forEach(r => {
    if (!returnByDevice[r.device_id]) returnByDevice[r.device_id] = { count: 0, lastAt: r.returned_at };
    returnByDevice[r.device_id].count++;
    if (String(r.returned_at || '') > String(returnByDevice[r.device_id].lastAt || '')) {
      returnByDevice[r.device_id].lastAt = r.returned_at;
    }
  });
  const countByDevice = {};
  const latestByDevice = new Map();
  tests.forEach(t => {
    countByDevice[t.device_id] = (countByDevice[t.device_id] || 0) + 1;
    if (!latestByDevice.has(t.device_id)) latestByDevice.set(t.device_id, t);
  });
  returns.forEach(r => {
    if (!latestByDevice.has(r.device_id)) {
      countByDevice[r.device_id] = 0;
      latestByDevice.set(r.device_id, null);
    }
  });

  const deviceBindings = {};
  projects.forEach(p => {
    const d = parseJSON(p.device_json, null);
    if (!d) return;
    deviceIdentityKeys(d).forEach(k => {
      if (!deviceBindings[k]) deviceBindings[k] = p;
    });
  });
  const projectById = new Map(projects.map(p => [p.id, p]));

  const devices = [];
  latestByDevice.forEach((t, deviceId) => {
    const sh = shipByDevice[deviceId] || null;
    const ret = returnByDevice[deviceId] || { count: 0, lastAt: null };
    const bindProj = deviceBindings[deviceId] || (t && t.ble_name && deviceBindings[t.ble_name]) || null;
    const proj = (sh && projectById.get(sh.project_id)) || bindProj || null;
    const warehouseStatus = sh ? 'shipped' : ((t && t.status) || 'in_progress');
    devices.push({
      deviceId,
      bleName: (t && t.ble_name) || (sh && sh.ble_name) || '',
      imei: (t && t.imei) || (sh && sh.imei) || '',
      iccid: (t && t.iccid) || (sh && sh.iccid) || '',
      fwVersion: (t && t.fw_version) || (sh && sh.fw_version) || '',
      latestStatus: (t && t.status) || 'in_progress',
      warehouseStatus,
      returnCount: ret.count,
      lastReturnAt: ret.lastAt,
      isReturned: ret.count > 0,
      testCount: countByDevice[deviceId] || 0,
      historyCount: (countByDevice[deviceId] || 0) + ret.count + (sh ? 1 : 0),
      latestTestId: t ? t.id : '',
      latestStartedAt: t ? t.started_at : null,
      latestUpdatedAt: t ? t.updated_at : ret.lastAt,
      latestFinishedAt: t ? (t.finished_at || null) : null,
      operatorName: t ? (t.operator_name || '') : '',
      shipment: sh ? rowToShipment(sh) : null,
      projectId: proj ? proj.id : null,
      projectName: proj ? proj.name : '',
      projectStatus: proj ? proj.status : '',
      projectAddress: proj ? (proj.address || '') : '',
      userAccount: proj ? proj.user_account : '',
      robotSn: sh ? (sh.robot_sn || '') : ''
    });
  });
  devices.sort((a, b) => String(b.latestUpdatedAt || '').localeCompare(String(a.latestUpdatedAt || '')));

  const summary = { total: devices.length, passed: 0, failed: 0, inProgress: 0, shipped: 0, passedUnshipped: 0, returned: 0, returnTotal: returns.length };
  devices.forEach(d => {
    if (d.isReturned) summary.returned++;
    if (d.warehouseStatus === 'shipped') summary.shipped++;
    else if (d.warehouseStatus === 'passed') { summary.passed++; summary.passedUnshipped++; }
    else if (d.warehouseStatus === 'failed') summary.failed++;
    else summary.inProgress++;
  });

  const eligibleProjects = projects.filter(p => p.status === 'harness_done').map(p => ({
    id: p.id, name: p.name, userAccount: p.user_account || '', address: p.address || '', site: p.site || '',
    elevatorBrand: p.elevator_brand || '', floorCount: Number(p.floor_count) || 0,
    contactName: p.contact_name || '', contactPhone: p.contact_phone || '', updatedAt: p.updated_at
  }));
  return { summary, devices, eligibleProjects };
}

export async function onRequest(context) {
  const { request, env } = context;
  const db = env.DB;
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method;

  if (!db) {
    return jsonResp({ error: 'D1 database binding "DB" is not configured' }, 500);
  }

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  /* ===== 用户免密登录 / 草稿 / 历史 ===== */
  if (pathname === '/api/user/me' && method === 'GET') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ identified: false, account: null, draft: null, history: [] });
    return jsonResp({
      identified: true,
      account: { identifier: acc.identifier, createdAt: acc.created_at, updatedAt: acc.updated_at },
      draft: parseJSON(acc.draft_json, null),
      history: await getUserHistory(db, acc.identifier)
    });
  }

  if (pathname === '/api/user/identify' && method === 'POST') {
    const body = await readBody(request);
    const idn = normalizeIdentifier(body.identifier);
    if (!idn) return jsonResp({ error: '请输入有效的邮箱地址或电话号码' }, 400);
    const rawToken = randomTokenHex();
    const tokenHash = await sha256Hex(rawToken);
    const now = new Date().toISOString();

    let acc = await db.prepare('SELECT * FROM user_accounts WHERE identifier = ? LIMIT 1').bind(idn).first();
    if (!acc) {
      const id = uid('ua');
      await db.prepare(
        'INSERT INTO user_accounts (id, identifier, token_hash, draft_json, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)'
      ).bind(id, idn, tokenHash, now, now).run();
      acc = { id, identifier: idn, token_hash: tokenHash, draft_json: null, created_at: now, updated_at: now };
    } else {
      await db.prepare('UPDATE user_accounts SET token_hash = ?, updated_at = ? WHERE id = ?').bind(tokenHash, now, acc.id).run();
      acc.updated_at = now;
    }

    return jsonResp({
      ok: true,
      account: { identifier: acc.identifier, createdAt: acc.created_at, updatedAt: acc.updated_at },
      draft: parseJSON(acc.draft_json, null),
      history: await getUserHistory(db, acc.identifier)
    }, 200, { 'Set-Cookie': buildUserCookie(request, rawToken, USER_COOKIE_TTL_SEC) });
  }

  if (pathname === '/api/user/logout' && method === 'POST') {
    return jsonResp({ ok: true }, 200, { 'Set-Cookie': buildUserCookie(request, '', 0) });
  }

  if (pathname === '/api/user/draft' && method === 'PUT') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先输入邮箱或电话号码' }, 401);
    const body = await readBody(request);
    const now = new Date().toISOString();
    await db.prepare('UPDATE user_accounts SET draft_json = ?, updated_at = ? WHERE id = ?')
      .bind(body.draft ? JSON.stringify(body.draft) : null, now, acc.id).run();
    return jsonResp({ ok: true, updatedAt: now });
  }

  if (pathname === '/api/user/draft' && method === 'DELETE') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '未识别账号' }, 401);
    const now = new Date().toISOString();
    await db.prepare('UPDATE user_accounts SET draft_json = NULL, updated_at = ? WHERE id = ?').bind(now, acc.id).run();
    return jsonResp({ ok: true });
  }

  /* ===== 图片上传（存入 D1；单张建议前端压缩至 700KB 以内） ===== */
  if (pathname === '/api/user/upload' && method === 'POST') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先输入邮箱或电话号码后再上传图片' }, 401);
    const body = await readBody(request);
    const dataUrl = String(body.dataUrl || '');
    const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!m) return jsonResp({ error: '仅支持 JPG / PNG / WebP 图片格式' }, 400);
    const mime = m[1];
    const b64 = m[2].replace(/\s+/g, '');
    const approxSize = Math.floor((b64.length * 3) / 4);
    if (approxSize > 900 * 1024) {
      return jsonResp({ error: '图片超过 900KB，请压缩后上传（建议使用手机拍照或截图）' }, 400);
    }
    const id = uid('img');
    const name = String(body.name || id).slice(0, 80);
    const now = new Date().toISOString();
    await db.prepare(
      'INSERT INTO uploads (id, owner_id, owner_identifier, mime, name, data_b64, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, acc.id, acc.identifier, mime, name, b64, approxSize, now).run();
    return jsonResp({
      ok: true,
      photo: { id, url: '/api/uploads/' + id, slot: Number(body.slot) || 1, name, size: approxSize }
    });
  }

  const mUp = pathname.match(/^\/api\/uploads\/([a-zA-Z0-9_.-]+)$/);
  if (mUp && method === 'GET') {
    const row = await db.prepare('SELECT * FROM uploads WHERE id = ? LIMIT 1').bind(mUp[1]).first();
    if (!row) return new Response('Not Found', { status: 404 });
    // 公开资源：管理员上传的连接器图片 / 3D 模型 / 线束图纸（owner_id = '__admin__'）
    const isPublic = row.owner_id === '__admin__' || row.owner_identifier === '__admin__';
    if (!isPublic) {
      const acc = await getUserFromReq(request, db);
      let allowed = !!(acc && acc.id === row.owner_id);
      if (!allowed) allowed = !!(await getAdminFromReq(request, db));
      if (!allowed) return new Response('Forbidden', { status: 403 });
    }
    const binStr = atob(row.data_b64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': row.mime || 'image/jpeg',
        'Cache-Control': 'public, max-age=86400'
      }
    });
  }

  /* ===== 管理员资源上传（连接器图片 / GLB 3D 模型 / 线束图纸，D1 存储） ===== */
  if (pathname === '/api/admin/upload' && method === 'POST') {
    const admin = await getAdminFromReq(request, db);
    if (!admin) return jsonResp({ error: '请先登录管理后台' }, 401);
    const body = await readBody(request);
    const dataUrl = String(body.dataUrl || '');
    const m = dataUrl.match(/^data:([^;,]+)?;base64,([A-Za-z0-9+/=\s]+)$/);
    if (!m) return jsonResp({ error: '文件格式错误' }, 400);
    const name = String(body.name || '').slice(0, 80);
    let mime = (m[1] || '').toLowerCase();
    const b64 = m[2].replace(/\s+/g, '');
    const isModel = /glb|gltf|octet-stream|model/i.test(mime) || /\.(glb|gltf)$/i.test(name);
    if (!mime) mime = isModel ? 'model/gltf-binary' : 'application/octet-stream';
    const isImg = /^image\/(jpeg|png|webp)$/i.test(mime);
    if (!isImg && !isModel) return jsonResp({ error: '仅支持 JPG / PNG / WebP 图片或 GLB 3D 模型' }, 400);
    const approxSize = Math.floor((b64.length * 3) / 4);
    const maxBytes = isModel ? 2 * 1024 * 1024 : 900 * 1024;
    if (approxSize > maxBytes) {
      return jsonResp({ error: isModel ? '3D 模型不能超过 2MB' : '图片不能超过 900KB，请压缩后上传' }, 400);
    }
    const ext = isModel ? '.glb' : (mime === 'image/png' ? '.png' : (mime === 'image/webp' ? '.webp' : '.jpg'));
    const id = uid(isModel ? 'mdl' : 'cimg') + ext;
    const now = new Date().toISOString();
    await db.prepare(
      'INSERT INTO uploads (id, owner_id, owner_identifier, mime, name, data_b64, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, '__admin__', '__admin__', mime, name || id, b64, approxSize, now).run();
    const fileUrl = '/api/uploads/' + id;
    return jsonResp({
      ok: true,
      url: fileUrl,
      dataUrl: isModel ? ('data:' + mime + ';base64,' + b64) : fileUrl,
      id, size: approxSize, kind: isModel ? 'model' : 'image'
    });
  }

  /* ===== 公开配置（直接读取同步自 harness-db 的 brands / harnesses / connectors 表） ===== */
  if (pathname === '/api/brands' && method === 'GET') {
    const res = await db.prepare('SELECT * FROM brands ORDER BY sort_order ASC, name ASC').all();
    const upd = await db.prepare("SELECT value FROM meta WHERE key = 'brands_updated_at'").first();
    return jsonResp({ updatedAt: upd ? upd.value : null, brands: (res.results || []).map(rowToBrand) });
  }
  if (pathname === '/api/brands' && method === 'POST') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const body = await readBody(request);
    if (!Array.isArray(body.brands)) return jsonResp({ error: 'brands must be an array' }, 400);
    const now = new Date().toISOString();
    const stmts = [db.prepare('DELETE FROM brands')];
    body.brands.forEach((b, i) => {
      stmts.push(db.prepare(
        'INSERT INTO brands (id, name, enabled, common_harnesses, note, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
      ).bind(String(b.id || uid('b')), String(b.name || ''), b.enabled === false ? 0 : 1, JSON.stringify(b.commonHarnesses || []), String(b.note || ''), i));
    });
    stmts.push(db.prepare("INSERT INTO meta (key, value) VALUES ('brands_updated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(now));
    await db.batch(stmts);
    return jsonResp({ ok: true, updatedAt: now });
  }

  if (pathname === '/api/harnesses' && method === 'GET') {
    const res = await db.prepare('SELECT * FROM harnesses ORDER BY id ASC').all();
    const upd = await db.prepare("SELECT value FROM meta WHERE key = 'harnesses_updated_at'").first();
    return jsonResp({ updatedAt: upd ? upd.value : null, harnesses: (res.results || []).map(rowToHarness) });
  }
  if (pathname === '/api/harnesses' && method === 'POST') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const body = await readBody(request);
    if (!Array.isArray(body.harnesses)) return jsonResp({ error: 'harnesses must be an array' }, 400);
    const now = new Date().toISOString();
    const stmts = [db.prepare('DELETE FROM harnesses')];
    body.harnesses.forEach(h => {
      stmts.push(db.prepare(
        'INSERT INTO harnesses (id, part_no, code, key_code, colors, map_json, signal_pins, led_pins, wire_set, pin_roles, note, pdf, schematic) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        Number(h.id), String(h.partNo || ''), String(h.code || ''), String(h.key || ''),
        JSON.stringify(h.colors || []), JSON.stringify(h.map || {}),
        JSON.stringify(h.signalPins || []), JSON.stringify(h.ledPins || []),
        JSON.stringify(h.wireSet || []), JSON.stringify(h.pinRoles || []),
        String(h.note || ''), String(h.pdf || ''), String(h.schematic || '')
      ));
    });
    stmts.push(db.prepare("INSERT INTO meta (key, value) VALUES ('harnesses_updated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(now));
    await db.batch(stmts);
    return jsonResp({ ok: true, updatedAt: now });
  }

  if (pathname === '/api/connectors' && method === 'GET') {
    const res = await db.prepare('SELECT * FROM connectors ORDER BY sort_order ASC, key ASC').all();
    const upd = await db.prepare("SELECT value FROM meta WHERE key = 'connectors_updated_at'").first();
    return jsonResp({ updatedAt: upd ? upd.value : null, connectors: (res.results || []).map(rowToConnector) });
  }
  if (pathname === '/api/connectors' && method === 'POST') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const body = await readBody(request);
    if (!Array.isArray(body.connectors)) return jsonResp({ error: 'connectors must be an array' }, 400);
    const now = new Date().toISOString();
    const stmts = [db.prepare('DELETE FROM connectors')];
    body.connectors.forEach((c, idx) => {
      if (!c || !c.key) return;
      stmts.push(db.prepare(
        'INSERT INTO connectors (key, code, name, pitch, pins, type, brand, series, desc, photo, model, sort_order, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        String(c.key), String(c.code || c.key), String(c.name || ''), String(c.pitch || ''),
        Number(c.pins) || 4, String(c.type || ''), String(c.brand || ''), String(c.series || ''),
        String(c.desc || ''), String(c.photo || ''), String(c.model || ''),
        Number(c.sortOrder) || idx, now
      ));
    });
    stmts.push(db.prepare("INSERT INTO meta (key, value) VALUES ('connectors_updated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(now));
    await db.batch(stmts);
    return jsonResp({ ok: true, updatedAt: now });
  }

  /* ===== 管理员认证 & 后台统计（兼容 /connector/admin.html） ===== */
  if (pathname === '/api/auth/me' && method === 'GET') {
    const u = await getAdminFromReq(request, db);
    return jsonResp(u ? { authenticated: true, user: safeAdminUser(u) } : { authenticated: false, user: null });
  }
  if (pathname === '/api/auth/login' && method === 'POST') {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const nowMs = Date.now();
    const rl = await db.prepare('SELECT count, reset_at FROM login_failures WHERE ip = ?').bind(ip).first();
    if (rl && nowMs <= rl.reset_at && rl.count >= LOGIN_MAX_FAIL) {
      return jsonResp({ error: `尝试次数过多，请在 ${Math.ceil((rl.reset_at - nowMs) / 1000)} 秒后再试` }, 429);
    }
    const body = await readBody(request);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    if (!username || !password) return jsonResp({ error: '请输入用户名和密码' }, 400);
    const user = await db.prepare('SELECT * FROM admin_users WHERE username = ?').bind(username).first();
    if (!user || !(await verifyAdminPass(password, user))) {
      const nextCount = (!rl || nowMs > rl.reset_at) ? 1 : rl.count + 1;
      const nextReset = (!rl || nowMs > rl.reset_at) ? nowMs + LOGIN_WINDOW_MS : rl.reset_at;
      await db.prepare(
        'INSERT INTO login_failures (ip, count, reset_at) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET count = excluded.count, reset_at = excluded.reset_at'
      ).bind(ip, nextCount, nextReset).run();
      return jsonResp({ error: '用户名或密码错误' }, 401);
    }
    await db.prepare('DELETE FROM login_failures WHERE ip = ?').bind(ip).run();
    const loginTs = new Date().toISOString();
    await db.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').bind(loginTs, user.id).run();
    user.last_login_at = loginTs;
    const rawToken = randomTokenHex();
    const th = await sha256Hex(rawToken);
    await db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').bind(nowMs).run();
    await db.prepare(
      'INSERT INTO admin_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
    ).bind(th, user.id, nowMs, nowMs + SESSION_TTL_MS).run();
    return jsonResp({ ok: true, user: safeAdminUser(user) }, 200, {
      'Set-Cookie': buildNamedCookie(request, SESSION_COOKIE, rawToken, Math.floor(SESSION_TTL_MS / 1000))
    });
  }
  if (pathname === '/api/auth/logout' && method === 'POST') {
    const raw = parseCookies(request)[SESSION_COOKIE];
    if (raw) await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(await sha256Hex(raw)).run();
    return jsonResp({ ok: true }, 200, { 'Set-Cookie': buildNamedCookie(request, SESSION_COOKIE, '', 0) });
  }
  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const me = await getAdminFromReq(request, db);
    if (!me) return jsonResp({ error: '请先登录管理后台' }, 401);
    const body = await readBody(request);
    if (!(await verifyAdminPass(String(body.oldPassword || ''), me))) return jsonResp({ error: '原密码不正确' }, 400);
    const np = String(body.newPassword || '');
    if (np.length < 8) return jsonResp({ error: '新密码长度至少 8 位' }, 400);
    const { salt, hash } = await hashAdminPass(np);
    await db.prepare('UPDATE admin_users SET salt = ?, password_hash = ? WHERE id = ?').bind(salt, hash, me.id).run();
    return jsonResp({ ok: true });
  }
  if (pathname === '/api/auth/register' && method === 'POST') {
    const me = await getAdminFromReq(request, db);
    if (!me) return jsonResp({ error: '请先登录管理后台' }, 401);
    if (me.role !== 'superadmin') return jsonResp({ error: '权限不足：仅超级管理员可执行此操作' }, 403);
    const body = await readBody(request);
    const username = String(body.username || '').trim();
    const displayName = String(body.displayName || '').trim() || username;
    const password = String(body.password || '');
    const role = body.role === 'superadmin' ? 'superadmin' : 'admin';
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) return jsonResp({ error: '用户名须为 3–32 位字母、数字、下划线或点号' }, 400);
    if (password.length < 8) return jsonResp({ error: '密码长度至少 8 位' }, 400);
    const exists = await db.prepare('SELECT id FROM admin_users WHERE lower(username) = lower(?)').bind(username).first();
    if (exists) return jsonResp({ error: '该用户名已存在' }, 409);
    const { salt, hash } = await hashAdminPass(password);
    const id = uid('u');
    const createdAt = new Date().toISOString();
    await db.prepare(
      'INSERT INTO admin_users (id, username, display_name, role, salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, username, displayName, role, salt, hash, createdAt).run();
    return jsonResp({
      ok: true,
      user: { id, username, displayName, role, createdAt, lastLoginAt: null }
    });
  }
  if (pathname === '/api/auth/users' && method === 'GET') {
    const me = await getAdminFromReq(request, db);
    if (!me) return jsonResp({ error: '请先登录管理后台' }, 401);
    if (me.role !== 'superadmin') return jsonResp({ error: '权限不足：仅超级管理员可执行此操作' }, 403);
    const res = await db.prepare('SELECT * FROM admin_users ORDER BY created_at ASC').all();
    return jsonResp({ users: (res.results || []).map(safeAdminUser) });
  }
  const mAuthUser = pathname.match(/^\/api\/auth\/users\/([^/]+)$/);
  if (mAuthUser && method === 'DELETE') {
    const me = await getAdminFromReq(request, db);
    if (!me) return jsonResp({ error: '请先登录管理后台' }, 401);
    if (me.role !== 'superadmin') return jsonResp({ error: '权限不足：仅超级管理员可执行此操作' }, 403);
    if (mAuthUser[1] === me.id) return jsonResp({ error: '不能删除当前登录的超级管理员账号' }, 400);
    const target = await db.prepare('SELECT * FROM admin_users WHERE id = ?').bind(mAuthUser[1]).first();
    if (!target) return jsonResp({ error: '账号不存在' }, 404);
    if (target.role === 'superadmin') {
      const sc = await db.prepare("SELECT COUNT(*) AS c FROM admin_users WHERE role = 'superadmin'").first();
      if (sc && sc.c <= 1) return jsonResp({ error: '至少保留一个超级管理员账号' }, 400);
    }
    await db.batch([
      db.prepare('DELETE FROM admin_sessions WHERE user_id = ?').bind(target.id),
      db.prepare('DELETE FROM admin_users WHERE id = ?').bind(target.id)
    ]);
    return jsonResp({ ok: true });
  }
  if (pathname === '/api/reports' && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const res = await db.prepare('SELECT * FROM reports ORDER BY created_at DESC LIMIT 300').all();
    return jsonResp({ reports: (res.results || []).map(rowToReport) });
  }
  const mRepAdmin = pathname.match(/^\/api\/reports\/([^/]+)$/);
  if (mRepAdmin && method === 'PATCH') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const body = await readBody(request);
    if (body.status) await db.prepare('UPDATE reports SET status = ? WHERE id = ?').bind(String(body.status), mRepAdmin[1]).run();
    const row = await db.prepare('SELECT * FROM reports WHERE id = ?').bind(mRepAdmin[1]).first();
    return row ? jsonResp({ ok: true, report: rowToReport(row) }) : jsonResp({ error: 'not found' }, 404);
  }
  if (mRepAdmin && method === 'DELETE') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    // 是否同时删除该报告的照片资源（默认 true；被其它报告引用则保留）
    let deleteAssets = true;
    try {
      const b = await request.clone().json();
      if (b && b.deleteAssets === false) deleteAssets = false;
    } catch {}
    if (url.searchParams.get('deleteAssets') === '0' || url.searchParams.get('deleteAssets') === 'false') deleteAssets = false;

    const rep = await db.prepare('SELECT photos_json FROM reports WHERE id = ?').bind(mRepAdmin[1]).first();
    await db.prepare('DELETE FROM reports WHERE id = ?').bind(mRepAdmin[1]).run();

    const deletedAssets = [];
    const skippedAssets = [];
    if (deleteAssets && rep) {
      const photos = parseJSON(rep.photos_json, []) || [];
      const photoIds = [];
      for (const ph of photos) {
        if (ph && ph.id) photoIds.push(ph.id);
        else if (ph && ph.url) {
          const mm = String(ph.url).match(/\/api\/uploads\/([^/?#]+)/);
          if (mm) photoIds.push(mm[1]);
        }
      }
      const allReps = await db.prepare('SELECT id, photos_json FROM reports').all();
      const stillReferenced = new Set();
      for (const row of (allReps.results || [])) {
        const ps = parseJSON(row.photos_json, []) || [];
        for (const q of ps) {
          const qid = (q && q.id) ? q.id : (q && q.url ? ((String(q.url).match(/\/api\/uploads\/([^/?#]+)/) || [])[1] || null) : null);
          if (qid) stillReferenced.add(qid);
        }
      }
      for (const pid of [...new Set(photoIds)]) {
        if (stillReferenced.has(pid)) { skippedAssets.push(pid); continue; }
        try {
          await db.prepare('DELETE FROM uploads WHERE id = ?').bind(pid).run();
          deletedAssets.push(pid);
        } catch (e) { skippedAssets.push(pid); }
      }
    }
    return jsonResp({ ok: true, deletedAssets, skippedAssets });
  }
  if (pathname === '/api/visits' && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const rows = await db.prepare('SELECT id, ip, country, path, referer, ua, is_mobile, created_at FROM visit_logs ORDER BY id DESC LIMIT 200').all();
    const total = await db.prepare('SELECT COUNT(*) AS c FROM visit_logs').first();
    return jsonResp({ visits: rows.results || [], total: (total && total.c) || 0 });
  }
  if (pathname === '/api/user-progress' && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const accs = await db.prepare('SELECT id, identifier, draft_json, created_at, updated_at FROM user_accounts ORDER BY updated_at DESC LIMIT 300').all();
    const repRows = await db.prepare('SELECT user_account FROM reports').all();
    const submitted = new Set((repRows.results || []).map(r => r.user_account || ''));
    const list = (accs.results || []).map(a => {
      const d = parseJSON(a.draft_json, null) || {};
      const hasProgress = !!(d.brandId || d.connectorKey || (d.step && d.step > 1) || d.photos || (d.contact && (d.contact.name || d.contact.phone)));
      return {
        identifier: a.identifier, updatedAt: a.updated_at, createdAt: a.created_at,
        view: d.view || '', step: Number(d.step) || 1, brand: d.brandName || '',
        connectorKey: d.connectorKey || '', connectorName: d.connectorName || '',
        hasPhotos: !!(d.photos && (d.photos[1] || d.photos[2])),
        contactName: (d.contact && d.contact.name) || '', contactPhone: (d.contact && d.contact.phone) || '',
        hasProgress, submitted: submitted.has(a.identifier)
      };
    });
    return jsonResp({ accounts: list, progress: list });
  }
  /* ===== 统一总后台 API（项目-客户-设备绑定关系 & 进度总览） ===== */
  if (pathname === '/api/admin/overview' && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const [pRes, aRes, rRes] = await Promise.all([
      db.prepare('SELECT * FROM projects ORDER BY updated_at DESC LIMIT 500').all(),
      db.prepare('SELECT id, identifier, created_at, updated_at FROM user_accounts ORDER BY updated_at DESC LIMIT 500').all(),
      db.prepare('SELECT id, user_account, project_id, brand, connector_name, selected_harness, status, created_at FROM reports ORDER BY created_at DESC LIMIT 500').all()
    ]);
    const projects = (pRes.results || []).map(rowToProject);
    const reports = (rRes.results || []).map(r => ({
      id: r.id, userAccount: r.user_account || '', projectId: r.project_id || null,
      brand: r.brand || '', connectorName: r.connector_name || '',
      selectedHarness: r.selected_harness || null, status: r.status || 'new', createdAt: r.created_at
    }));
    const projByUser = {};
    const repByUser = {};
    const repByProj = {};
    const devices = [];
    projects.forEach(p => {
      projByUser[p.userAccount] = (projByUser[p.userAccount] || 0) + 1;
      if (p.device && p.device.deviceId) {
        devices.push({
          deviceId: p.device.deviceId,
          bleName: p.device.bleName || '',
          imei: p.device.imei || '',
          iccid: p.device.iccid || '',
          fwVersion: p.device.fwVersion || '',
          firstConnectedAt: p.device.firstConnectedAt || null,
          lastConnectedAt: p.device.lastConnectedAt || null,
          projectId: p.id,
          projectName: p.name,
          projectStatus: p.status,
          userAccount: p.userAccount,
          configuredFloors: (p.deployment && p.deployment.configuredFloors) || 0,
          floorTop: (p.deployment && p.deployment.floorTop) || p.floorCount || 0
        });
      }
    });
    reports.forEach(r => {
      if (r.userAccount) repByUser[r.userAccount] = (repByUser[r.userAccount] || 0) + 1;
      if (r.projectId) repByProj[r.projectId] = (repByProj[r.projectId] || 0) + 1;
    });
    const customers = (aRes.results || []).map(a => ({
      id: a.id,
      identifier: a.identifier,
      createdAt: a.created_at,
      updatedAt: a.updated_at,
      projectCount: projByUser[a.identifier] || 0,
      reportCount: repByUser[a.identifier] || 0
    }));
    projects.forEach(p => { p.reportCount = repByProj[p.id] || (p.reportIds ? p.reportIds.length : 0); });
    return jsonResp({
      ok: true,
      summary: {
        customers: customers.length,
        projects: projects.length,
        boundDevices: devices.length,
        completed: projects.filter(p => p.status === 'completed').length,
        reports: reports.length
      },
      projects,
      customers,
      devices,
      reports
    });
  }

  const mAdmProj = pathname.match(/^\/api\/admin\/projects\/([^/]+)$/);
  if (mAdmProj && method === 'PATCH') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(mAdmProj[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    const body = await readBody(request);
    const now = new Date().toISOString();
    const nextStatus = (body.status && PROJECT_STATUSES.includes(body.status)) ? body.status : row.status;
    const logs = parseJSON(row.deploy_logs_json, []);
    if (body.status && body.status !== row.status) {
      logs.unshift({ at: now, action: 'admin_status', detail: `管理员将状态更新为 ${body.status}` });
    }
    await db.prepare('UPDATE projects SET status=?, deploy_logs_json=?, updated_at=? WHERE id=?')
      .bind(nextStatus, JSON.stringify(logs.slice(0, 50)), now, row.id).run();
    const updated = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(row.id).first();
    return jsonResp({ ok: true, project: rowToProject(updated) });
  }
  if (mAdmProj && method === 'DELETE') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const row = await db.prepare('SELECT id, name FROM projects WHERE id = ?').bind(mAdmProj[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    await db.prepare('DELETE FROM projects WHERE id = ?').bind(row.id).run();
    return jsonResp({ ok: true });
  }

  /* ===== 管理员：删除客户账号 ===== */
  const mAdmCust = pathname.match(/^\/api\/admin\/customers\/([^/]+)$/);
  if (mAdmCust && method === 'DELETE') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const row = await db.prepare('SELECT id, identifier FROM user_accounts WHERE id = ?').bind(mAdmCust[1]).first();
    if (!row) return jsonResp({ error: '客户账号不存在' }, 404);
    const pCnt = await db.prepare('SELECT COUNT(*) AS c FROM projects WHERE user_account = ?').bind(row.identifier).first();
    if (pCnt && pCnt.c > 0) {
      return jsonResp({
        error: `客户「${row.identifier}」名下仍有 ${pCnt.c} 个项目，请先转移或删除这些项目后再删除账号`,
        code: 'CUSTOMER_HAS_PROJECTS'
      }, 409);
    }
    await db.prepare('DELETE FROM user_accounts WHERE id = ?').bind(row.id).run();
    return jsonResp({ ok: true });
  }

  /* ===== 管理员：项目与设备绑定/解绑 ===== */
  const mAdmProjDev = pathname.match(/^\/api\/admin\/projects\/([^/]+)\/device$/);
  if (mAdmProjDev && method === 'POST') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(mAdmProjDev[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    const body = await readBody(request);
    const now = new Date().toISOString();
    const logs = parseJSON(row.deploy_logs_json, []);

    if (body.action === 'unbind') {
      const prevDev = parseJSON(row.device_json, null);
      const defaultStatus = ['shipped', 'ble_bound', 'deploying', 'completed'].includes(row.status) ? 'swapping' : row.status;
      let nextStatus = body.status && PROJECT_STATUSES.includes(body.status) ? body.status : defaultStatus;
      const standalone = !body.force;
      if (standalone) {
        logs.unshift({
          at: now,
          action: 'admin_unbind',
          detail: `管理员单独解绑设备 ${(prevDev && (prevDev.bleName || prevDev.deviceId)) || ''} · 项目状态 ${row.status} → ${nextStatus}（请确认换机中 / 撤销 / 线束完成）`.slice(0, 240)
        });
      } else {
        logs.unshift({
          at: now,
          action: 'admin_unbind',
          detail: `管理员解绑设备 ${(prevDev && (prevDev.bleName || prevDev.deviceId)) || ''}（改绑前解绑）`
        });
      }
      await db.prepare('UPDATE projects SET device_json=NULL, status=?, deploy_logs_json=?, updated_at=? WHERE id=?')
        .bind(nextStatus, JSON.stringify(logs.slice(0, 50)), now, row.id).run();
      const updated = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(row.id).first();
      return jsonResp({
        ok: true,
        project: rowToProject(updated),
        requiresStatusReview: standalone,
        statusSuggestions: ['swapping', 'cancelled', 'harness_done'],
        notice: standalone
          ? `设备已单独解绑，项目状态已置为「${PROJECT_STATUS_LABELS[nextStatus] || nextStatus}」。请确认是否需要修改为「换机中 / 撤销 / 线束完成」，重新发货前须恢复为「线束完成」。`
          : ''
      });
    }

    const parsed = parseBindImei(body);
    if (parsed.error) return jsonResp(parsed, 400);
    const { imei, deviceId, bleName } = parsed;
    // 检查该设备是否已绑定到其他项目（未传 force 时返回 409 拦截提示）
    const allProjs = await db.prepare('SELECT * FROM projects WHERE id != ? AND device_json IS NOT NULL').bind(row.id).all();
    const conflictProj = (allProjs.results || []).find(op => {
      const od = parseJSON(op.device_json, null);
      return od && deviceIdentityKeys(od).some(k => k === deviceId || k === bleName);
    });
    if (conflictProj && !body.force) {
      return jsonResp({
        error: `IMEI「${imei}」对应设备（${bleName}）已绑定到项目「${conflictProj.name}」（客户：${conflictProj.user_account}），请先解绑后再绑定`,
        code: 'DEVICE_BOUND_ELSEWHERE',
        conflictProjectId: conflictProj.id,
        conflictProjectName: conflictProj.name
      }, 409);
    }
    if (conflictProj && body.force) {
      const oLogs = parseJSON(conflictProj.deploy_logs_json, []);
      oLogs.unshift({ at: now, action: 'admin_unbind', detail: `IMEI ${imei}（${bleName}）被管理员强制改绑至项目「${row.name}」` });
      await db.prepare('UPDATE projects SET device_json=NULL, deploy_logs_json=?, updated_at=? WHERE id=?')
        .bind(JSON.stringify(oLogs.slice(0, 50)), now, conflictProj.id).run();
    }
    const device = {
      deviceId,
      bleName,
      imei,
      iccid: String(body.iccid || '').trim().slice(0, 64),
      fwVersion: String(body.fwVersion || '').trim().slice(0, 40),
      firstConnectedAt: now,
      lastConnectedAt: now
    };
    const nextStatus = statusRank(row.status) < statusRank('ble_bound') ? 'ble_bound' : row.status;
    logs.unshift({ at: now, action: 'admin_bind', detail: `管理员绑定/换绑设备 IMEI ${imei} · ${bleName}` });
    await db.prepare('UPDATE projects SET device_json=?, status=?, deploy_logs_json=?, updated_at=? WHERE id=?')
      .bind(JSON.stringify(device), nextStatus, JSON.stringify(logs.slice(0, 50)), now, row.id).run();
    const updated = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(row.id).first();
    return jsonResp({ ok: true, project: rowToProject(updated) });
  }

  /* ===== 管理员：项目变更/重绑归属客户账号 ===== */
  const mAdmProjUser = pathname.match(/^\/api\/admin\/projects\/([^/]+)\/reassign-user$/);
  if (mAdmProjUser && method === 'POST') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(mAdmProjUser[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    const body = await readBody(request);
    const targetAcc = normalizeIdentifier(body.userAccount);
    if (!targetAcc) return jsonResp({ error: '请输入有效的客户邮箱或手机号' }, 400);
    const exists = await db.prepare('SELECT id, identifier FROM user_accounts WHERE identifier = ? LIMIT 1').bind(targetAcc).first();
    if (!exists) {
      return jsonResp({ error: `未找到客户账号「${targetAcc}」，请确认该客户已注册或核对邮箱/手机号` }, 404);
    }
    const now = new Date().toISOString();
    const logs = parseJSON(row.deploy_logs_json, []);
    logs.unshift({ at: now, action: 'admin_reassign', detail: `管理员将项目归属从 ${row.user_account} 变更为 ${targetAcc}` });
    await db.prepare('UPDATE projects SET user_account=?, deploy_logs_json=?, updated_at=? WHERE id=?')
      .bind(targetAcc, JSON.stringify(logs.slice(0, 50)), now, row.id).run();
    const updated = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(row.id).first();
    return jsonResp({ ok: true, project: rowToProject(updated) });
  }

  if (pathname === '/api/stats' && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理后台' }, 401);
    const rc = await db.prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN status = \'new\' THEN 1 ELSE 0 END) AS nw FROM reports').first();
    const bc = await db.prepare('SELECT COUNT(*) AS c FROM brands WHERE enabled != 0').first();
    const hc = await db.prepare('SELECT COUNT(*) AS c FROM harnesses').first();
    const cc = await db.prepare('SELECT COUNT(*) AS c FROM connectors').first();
    const pc = await db.prepare('SELECT COUNT(*) AS c FROM projects').first();
    const upd = await db.prepare("SELECT value FROM meta WHERE key = 'brands_updated_at'").first();
    return jsonResp({
      reportCount: (rc && rc.total) || 0, newCount: (rc && rc.nw) || 0,
      brandCount: (bc && bc.c) || 0, harnessCount: (hc && hc.c) || 0,
      connectorCount: (cc && cc.c) || 0, projectCount: (pc && pc.c) || 0,
      lastUpdated: upd ? upd.value : null
    });
  }

  /* ===== 公开：设备归属安全校验（脱敏返回绑定账号，防未授权读取/控制） ===== */
  if (pathname === '/api/devices/check' && method === 'POST') {
    const body = await readBody(request);
    const ids = [body.deviceId, body.imei, body.bleName]
      .map(s => String(s || '').trim()).filter(Boolean);
    if (!ids.length) return jsonResp({ bound: false });
    const acc = await getUserFromReq(request, db);
    const rows = await db.prepare('SELECT id, name, user_account, device_json FROM projects WHERE device_json IS NOT NULL').all();
    const hit = (rows.results || []).find(p => {
      const d = parseJSON(p.device_json, null);
      if (!d) return false;
      return ids.some(x => x === d.deviceId || (d.imei && x === d.imei) || (d.bleName && x === d.bleName));
    });
    if (!hit) return jsonResp({ bound: false });

    const maskAccount = (raw) => {
      const s = String(raw || '').trim();
      if (s.includes('@')) {
        const parts = s.split('@');
        const u = parts[0], dom = parts[1] || '';
        const uMask = u.length <= 2 ? (u[0] || '*') + '***' : u.slice(0, 2) + '***' + (u.length > 4 ? u.slice(-1) : '');
        const dMask = dom.length <= 3 ? '***' + (dom.slice(-1) || '') : '***' + dom.slice(-3);
        return uMask + '@' + dMask;
      }
      if (s.length <= 4) return s.slice(0, 1) + '***';
      return s.slice(0, 3) + '****' + s.slice(-3);
    };

    const isMine = !!(acc && acc.identifier === hit.user_account);
    return jsonResp({
      bound: true,
      isMine,
      maskedOwner: maskAccount(hit.user_account),
      projectId: isMine ? hit.id : undefined,
      projectName: isMine ? hit.name : undefined
    });
  }

  /* ===== 项目 / 调研 / 设备绑定 / 部署记录 ===== */
  if (pathname === '/api/projects' && method === 'GET') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先登录账号' }, 401);
    const pRes = await db.prepare('SELECT * FROM projects WHERE user_account = ? ORDER BY updated_at DESC LIMIT 200')
      .bind(acc.identifier).all();
    const rRes = await db.prepare('SELECT * FROM reports WHERE user_account = ? ORDER BY created_at DESC LIMIT 200')
      .bind(acc.identifier).all();
    return jsonResp({
      ok: true,
      projects: (pRes.results || []).map(rowToProject),
      reports: (rRes.results || []).map(rowToReport)
    });
  }

  if (pathname === '/api/projects' && method === 'POST') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先登录账号后再创建项目' }, 401);
    const body = await readBody(request);
    const name = String(body.name || '').trim();
    if (!name) return jsonResp({ error: '请输入项目名称' }, 400);
    const now = new Date().toISOString();
    const id = uid('proj');
    const floorCount = Math.max(0, Math.min(200, parseInt(body.floorCount, 10) || 0));
    const status = PROJECT_STATUSES.includes(body.status) ? body.status : 'survey_pending';
    const deployment = {
      floorTop: Math.min(93, floorCount),
      configuredFloors: 0,
      totalTags: 0,
      dupConflicts: 0,
      floors: [],
      callTest: { ok: [], fail: [], skip: [], updatedAt: null },
      updatedAt: null
    };
    const surveyJson = body.survey ? JSON.stringify(body.survey) : null;
    await db.prepare(
      `INSERT INTO projects (
        id, user_account, name, site, address, elevator_brand, floor_count,
        car_top_power, car_top_power_note, contact_name, contact_phone, note,
        status, survey_json, report_ids_json, device_json, deployment_json, deploy_logs_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', NULL, ?, '[]', ?, ?)`
    ).bind(
      id,
      acc.identifier,
      name.slice(0, 120),
      String(body.site || '').trim().slice(0, 160),
      String(body.address || '').trim().slice(0, 240),
      String(body.elevatorBrand || '').trim().slice(0, 80),
      floorCount,
      String(body.carTopPower || 'unknown').trim().slice(0, 24),
      String(body.carTopPowerNote || '').trim().slice(0, 240),
      String(body.contactName || '').trim().slice(0, 80),
      String(body.contactPhone || '').trim().slice(0, 40),
      String(body.note || '').trim().slice(0, 500),
      status,
      surveyJson,
      JSON.stringify(deployment),
      now,
      now
    ).run();
    const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first();
    return jsonResp({ ok: true, project: rowToProject(row) });
  }

  const mProj = pathname.match(/^\/api\/projects\/([^/]+)$/);
  if (mProj && method === 'GET') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先登录账号' }, 401);
    const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(mProj[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    if (row.user_account !== acc.identifier) return jsonResp({ error: '无权访问该项目' }, 403);
    const rRes = await db.prepare('SELECT * FROM reports WHERE project_id = ? ORDER BY created_at DESC').bind(mProj[1]).all();
    return jsonResp({ ok: true, project: rowToProject(row), reports: (rRes.results || []).map(rowToReport) });
  }

  if (mProj && method === 'PATCH') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先登录账号' }, 401);
    const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(mProj[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    if (row.user_account !== acc.identifier) return jsonResp({ error: '无权修改该项目' }, 403);
    const body = await readBody(request);
    const now = new Date().toISOString();

    const name = body.name !== undefined ? String(body.name || '').trim().slice(0, 120) : row.name;
    const site = body.site !== undefined ? String(body.site || '').trim().slice(0, 160) : row.site;
    const address = body.address !== undefined ? String(body.address || '').trim().slice(0, 240) : row.address;
    const elevatorBrand = body.elevatorBrand !== undefined ? String(body.elevatorBrand || '').trim().slice(0, 80) : row.elevator_brand;
    const floorCount = body.floorCount !== undefined ? Math.max(0, Math.min(200, parseInt(body.floorCount, 10) || 0)) : row.floor_count;
    const carTopPower = body.carTopPower !== undefined ? String(body.carTopPower || 'unknown').trim().slice(0, 24) : row.car_top_power;
    const carTopPowerNote = body.carTopPowerNote !== undefined ? String(body.carTopPowerNote || '').trim().slice(0, 240) : row.car_top_power_note;
    const contactName = body.contactName !== undefined ? String(body.contactName || '').trim().slice(0, 80) : row.contact_name;
    const contactPhone = body.contactPhone !== undefined ? String(body.contactPhone || '').trim().slice(0, 40) : row.contact_phone;
    const note = body.note !== undefined ? String(body.note || '').trim().slice(0, 500) : row.note;
    const status = (body.status && PROJECT_STATUSES.includes(body.status)) ? body.status : row.status;
    const surveyJson = body.survey !== undefined ? (body.survey ? JSON.stringify(body.survey) : null) : row.survey_json;

    await db.prepare(
      `UPDATE projects SET
        name=?, site=?, address=?, elevator_brand=?, floor_count=?,
        car_top_power=?, car_top_power_note=?, contact_name=?, contact_phone=?,
        note=?, status=?, survey_json=?, updated_at=?
      WHERE id=?`
    ).bind(
      name, site, address, elevatorBrand, floorCount,
      carTopPower, carTopPowerNote, contactName, contactPhone,
      note, status, surveyJson, now, row.id
    ).run();
    const updated = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(row.id).first();
    return jsonResp({ ok: true, project: rowToProject(updated) });
  }

  if (mProj && method === 'DELETE') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先登录账号' }, 401);
    const row = await db.prepare('SELECT id, user_account FROM projects WHERE id = ?').bind(mProj[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    if (row.user_account !== acc.identifier) return jsonResp({ error: '无权删除该项目' }, 403);
    await db.prepare('DELETE FROM projects WHERE id = ?').bind(row.id).run();
    return jsonResp({ ok: true });
  }

  const mProjBind = pathname.match(/^\/api\/projects\/([^/]+)\/bind-device$/);
  if (mProjBind && method === 'POST') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先登录账号' }, 401);
    const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(mProjBind[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    if (row.user_account !== acc.identifier) return jsonResp({ error: '无权绑定该项目' }, 403);
    const body = await readBody(request);
    const rawImei = normalizeImei(body.imei || body.deviceId);
    let deviceId = String(body.deviceId || rawImei || body.bleName || '').trim();
    let bleName = String(body.bleName || '').trim();
    let imei = String(body.imei || '').trim();
    if (/^\d+$/.test(rawImei)) {
      if (!isValidImei(rawImei)) {
        return jsonResp({
          error: `IMEI 必须为 ${IMEI_LENGTH} 位纯数字（当前 ${rawImei.length} 位）`,
          code: 'INVALID_IMEI',
          expectedLength: IMEI_LENGTH
        }, 400);
      }
      imei = rawImei;
      deviceId = imei;
      bleName = deriveBleName(imei);
    }
    if (!deviceId) return jsonResp({ error: '缺少设备标识（序列号/IMEI/BLE名称）' }, 400);

    // 规则 1：仅允许「已发货（shipped）」及之后状态绑定设备
    if (statusRank(row.status) < statusRank('shipped')) {
      return jsonResp({
        error: '当前项目尚未发货，仅支持预览使用，不会绑定设备',
        code: 'NOT_SHIPPED'
      }, 403);
    }

    // 规则 2：若项目已绑定其他设备，禁止前台覆盖，需联系管理员解绑/换绑
    const prevDev = parseJSON(row.device_json, null);
    if (prevDev && prevDev.deviceId && prevDev.deviceId !== deviceId) {
      return jsonResp({
        error: `该项目已绑定其他梯控设备（${prevDev.bleName || prevDev.deviceId}），仅支持预览使用，如需换绑请联系管理员`,
        code: 'ALREADY_BOUND',
        boundDeviceId: prevDev.deviceId,
        boundBleName: prevDev.bleName || ''
      }, 409);
    }

    // 规则 3：检查该设备是否已绑定到其他项目
    const allProjs = await db.prepare('SELECT id, name, device_json FROM projects WHERE id != ? AND device_json IS NOT NULL').bind(row.id).all();
    const conflictProj = (allProjs.results || []).find(p => {
      const d = parseJSON(p.device_json, null);
      return d && d.deviceId === deviceId;
    });
    if (conflictProj) {
      return jsonResp({
        error: `该梯控设备已绑定到项目「${conflictProj.name}」，如需换绑请联系管理员`,
        code: 'DEVICE_BOUND_ELSEWHERE',
        conflictProjectName: conflictProj.name
      }, 409);
    }

    const now = new Date().toISOString();
    const firstAt = (prevDev && prevDev.deviceId === deviceId && prevDev.firstConnectedAt) ? prevDev.firstConnectedAt : now;
    const device = {
      deviceId: deviceId.slice(0, 120),
      bleName: bleName.slice(0, 80),
      imei: imei.slice(0, 64),
      iccid: String(body.iccid || '').trim().slice(0, 64),
      fwVersion: String(body.fwVersion || '').trim().slice(0, 40),
      netIf: String(body.netIf || '').trim().slice(0, 32),
      firstConnectedAt: firstAt,
      lastConnectedAt: now
    };
    const nextStatus = statusRank(row.status) < statusRank('ble_bound') ? 'ble_bound' : row.status;
    const logs = parseJSON(row.deploy_logs_json, []);
    logs.unshift({
      at: now,
      action: prevDev ? 'reconnect_device' : 'bind_device',
      detail: `${prevDev ? '重连' : '绑定'}设备 ${device.bleName || device.deviceId}${device.fwVersion ? ' (v' + device.fwVersion + ')' : ''}`
    });

    await db.prepare(
      'UPDATE projects SET device_json=?, status=?, deploy_logs_json=?, updated_at=? WHERE id=?'
    ).bind(JSON.stringify(device), nextStatus, JSON.stringify(logs.slice(0, 50)), now, row.id).run();
    const updated = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(row.id).first();
    return jsonResp({ ok: true, project: rowToProject(updated) });
  }

  const mProjDeploy = pathname.match(/^\/api\/projects\/([^/]+)\/deploy-log$/);
  if (mProjDeploy && method === 'POST') {
    const acc = await getUserFromReq(request, db);
    if (!acc) return jsonResp({ error: '请先登录账号' }, 401);
    const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(mProjDeploy[1]).first();
    if (!row) return jsonResp({ error: '项目不存在' }, 404);
    if (row.user_account !== acc.identifier) return jsonResp({ error: '无权更新该项目' }, 403);
    const body = await readBody(request);
    const now = new Date().toISOString();

    const deployment = parseJSON(row.deployment_json, {});
    if (body.floorTop !== undefined) deployment.floorTop = Math.max(0, Math.min(93, parseInt(body.floorTop, 10) || 0));
    if (body.configuredFloors !== undefined) deployment.configuredFloors = Math.max(0, parseInt(body.configuredFloors, 10) || 0);
    if (body.totalTags !== undefined) deployment.totalTags = Math.max(0, parseInt(body.totalTags, 10) || 0);
    if (body.dupConflicts !== undefined) deployment.dupConflicts = Math.max(0, parseInt(body.dupConflicts, 10) || 0);
    if (Array.isArray(body.floors)) deployment.floors = body.floors.slice(0, 96);
    if (body.callTest && typeof body.callTest === 'object') {
      deployment.callTest = {
        ok: Array.isArray(body.callTest.ok) ? body.callTest.ok.slice(0, 96) : [],
        fail: Array.isArray(body.callTest.fail) ? body.callTest.fail.slice(0, 96) : [],
        skip: Array.isArray(body.callTest.skip) ? body.callTest.skip.slice(0, 96) : [],
        updatedAt: now
      };
    }
    deployment.updatedAt = now;

    let nextStatus = row.status;
    if (body.markCompleted) nextStatus = 'completed';
    else if (statusRank(row.status) < statusRank('deploying')) nextStatus = 'deploying';

    const logs = parseJSON(row.deploy_logs_json, []);
    logs.unshift({
      at: now,
      action: body.markCompleted ? 'complete' : (body.action || 'deploy_sync'),
      detail: String(body.detail || `楼层 ${deployment.configuredFloors || 0}/${deployment.floorTop || 0}，标签 ${deployment.totalTags || 0}`).slice(0, 240)
    });

    await db.prepare(
      'UPDATE projects SET deployment_json=?, status=?, deploy_logs_json=?, updated_at=? WHERE id=?'
    ).bind(JSON.stringify(deployment), nextStatus, JSON.stringify(logs.slice(0, 50)), now, row.id).run();
    const updated = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(row.id).first();
    return jsonResp({ ok: true, project: rowToProject(updated) });
  }

  /* ===== 提交线束选型报告（关联 projectId 并推进状态） ===== */
  if (pathname === '/api/reports' && method === 'POST') {
    const body = await readBody(request);
    const photos = Array.isArray(body.photos) ? body.photos.filter(p => p && p.url) : [];
    if (photos.length < 2) {
      return jsonResp({ error: '请上传按钮的两张清晰照片后再提交报告' }, 400);
    }
    const acc = await getUserFromReq(request, db);
    const userAccount = acc ? acc.identifier : (normalizeIdentifier(body.userAccount) || '');
    const projectId = String(body.projectId || '').trim() || null;
    const id = uid('r');
    const now = new Date().toISOString();
    const reportPhotos = photos.slice(0, 4).map(p => ({ id: p.id || '', url: p.url, slot: p.slot || 1, name: p.name || '' }));

    await db.prepare(
      `INSERT INTO reports (
        id, user_account, project_id, brand, connector_key, connector_name,
        pin_colors_json, matched_harness_json, selected_harness, custom_pinout_json,
        photos_json, contact_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`
    ).bind(
      id,
      userAccount,
      projectId,
      String(body.brand || ''),
      String(body.connectorKey || ''),
      String(body.connectorName || ''),
      JSON.stringify(body.pinColors || []),
      JSON.stringify(body.matchedHarness || []),
      body.selectedHarness != null ? String(body.selectedHarness) : null,
      body.customPinout ? JSON.stringify(body.customPinout) : null,
      JSON.stringify(reportPhotos),
      JSON.stringify(body.contact || {}),
      now
    ).run();

    if (projectId) {
      const proj = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(projectId).first();
      if (proj && (!acc || proj.user_account === acc.identifier)) {
        const ids = parseJSON(proj.report_ids_json, []);
        if (!ids.includes(id)) ids.unshift(id);
        const nextStatus = statusRank(proj.status) < statusRank('harness_done') ? 'harness_done' : proj.status;
        await db.prepare('UPDATE projects SET report_ids_json=?, status=?, updated_at=? WHERE id=?')
          .bind(JSON.stringify(ids), nextStatus, now, projectId).run();
      }
    }

    if (acc) {
      await db.prepare('UPDATE user_accounts SET draft_json = NULL, updated_at = ? WHERE id = ?').bind(now, acc.id).run();
    }

    const row = await db.prepare('SELECT * FROM reports WHERE id = ?').bind(id).first();
    return jsonResp({ ok: true, id, report: rowToReport(row) });
  }

  /* ===== 工厂检测 / 发货（/ble/factory 与总后台共用，需管理员登录，超管/普通管理员均可） ===== */
  if (pathname === '/api/factory/overview' && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理员账号' }, 401);
    const overview = await buildFactoryOverview(db);
    return jsonResp({ ok: true, ...overview });
  }

  /* 连接梯控前的历史/已发货检查：由操作员决定是否继续或作为退货机处理 */
  if (pathname === '/api/factory/device-check' && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理员账号' }, 401);
    const deviceId = String(url.searchParams.get('deviceId') || '').trim().slice(0, 120);
    const imei = String(url.searchParams.get('imei') || '').trim().slice(0, 64);
    const bleName = String(url.searchParams.get('bleName') || '').trim().slice(0, 80);
    const keys = [deviceId, imei, bleName].filter(Boolean);
    if (!keys.length) return jsonResp({ error: '缺少设备 SN / ID' }, 400);

    const [testsRes, shipsRes, returnsRes, projRes] = await Promise.all([
      db.prepare('SELECT * FROM factory_tests ORDER BY started_at DESC, updated_at DESC LIMIT 200').all(),
      db.prepare('SELECT * FROM factory_shipments ORDER BY shipped_at DESC LIMIT 100').all(),
      db.prepare('SELECT * FROM factory_returns ORDER BY returned_at DESC LIMIT 100').all(),
      db.prepare('SELECT * FROM projects ORDER BY updated_at DESC LIMIT 2000').all()
    ]);
    const tests = (testsRes.results || []).filter(t => deviceIdentityKeys(t).some(k => keys.includes(k)));
    const ships = (shipsRes.results || []).filter(s => deviceIdentityKeys(s).some(k => keys.includes(k)));
    const returns = (returnsRes.results || []).filter(r => deviceIdentityKeys(r).some(k => keys.includes(k)));
    const projects = (projRes.results || []).filter(p => projectMatchesDevice(p, keys) || ships.some(s => s.project_id === p.id));
    const latest = tests[0] || null;
    const ship = ships[0] || null;
    const lastReturn = returns[0] || null;
    const warehouseStatus = ship ? 'shipped' : (latest ? latest.status : 'none');
    return jsonResp({
      ok: true,
      exists: !!(latest || ship || lastReturn),
      deviceId: latest ? latest.device_id : (ship ? ship.device_id : deviceId),
      warehouseStatus,
      testCount: tests.length,
      returnCount: returns.length,
      lastReturn: lastReturn ? rowToReturn(lastReturn) : null,
      latestTest: latest ? rowToFactoryTest(latest) : null,
      shipment: ship ? rowToShipment(ship) : null,
      projects: projects.map(p => ({ id: p.id, name: p.name, status: p.status, userAccount: p.user_account || '', address: p.address || '' })),
      historyCount: tests.length + ships.length + returns.length
    });
  }

  /* 退货 / 返厂受理：自动解绑所有关联项目，归档原发货，重建待测记录 */
  if (pathname === '/api/factory/returns' && method === 'POST') {
    const me = await getAdminFromReq(request, db);
    if (!me) return jsonResp({ error: '请先登录管理员账号' }, 401);
    const body = await readBody(request);
    const deviceId = String(body.deviceId || '').trim().slice(0, 120);
    if (!deviceId) return jsonResp({ error: '缺少梯控设备 SN / ID' }, 400);
    const reason = String(body.reason || '客户退货返厂').trim().slice(0, 120) || '客户退货返厂';
    const note = String(body.note || '').trim().slice(0, 500);
    const source = body.source === 'admin' ? 'admin' : 'factory_ble';
    const operatorName = me.display_name || me.username;
    const now = new Date().toISOString();

    const shipRow = await db.prepare('SELECT * FROM factory_shipments WHERE device_id = ? LIMIT 1').bind(deviceId).first();
    if (!shipRow) {
      return jsonResp({ error: '该梯控当前没有有效的发货记录，无需按退货机处理', code: 'NOT_SHIPPED' }, 409);
    }
    const [latestTestRow, projRes] = await Promise.all([
      db.prepare('SELECT * FROM factory_tests WHERE device_id = ? ORDER BY started_at DESC, updated_at DESC LIMIT 1').bind(deviceId).first(),
      db.prepare('SELECT * FROM projects ORDER BY updated_at DESC LIMIT 2000').all()
    ]);
    const keys = deviceIdentityKeys(shipRow, latestTestRow, body);
    const allProjects = projRes.results || [];
    const unboundProjects = [];
    const batch = [];
    allProjects.forEach(p => {
      const isShipProject = p.id === shipRow.project_id;
      const hasBinding = projectMatchesDevice(p, keys);
      if (!isShipProject && !hasBinding) return;
      const prevStatus = p.status || '';
      const nextStatus = ['shipped', 'ble_bound', 'deploying', 'completed'].includes(prevStatus) ? 'swapping' : prevStatus;
      const logs = parseJSON(p.deploy_logs_json, []);
      logs.unshift({
        at: now,
        action: 'factory_return_unbind',
        detail: `退货返厂自动解绑：梯控 ${deviceId}${shipRow.robot_sn ? ' · 机器人SN ' + shipRow.robot_sn : ''} · 原发货项目「${shipRow.project_name || p.name}」· 项目状态 ${prevStatus} → ${nextStatus}（请管理员确认换机中 / 撤销 / 线束完成）· 处理人 ${operatorName}${reason ? ' · ' + reason : ''}`.slice(0, 240)
      });
      batch.push(
        db.prepare('UPDATE projects SET device_json = NULL, status = ?, deploy_logs_json = ?, updated_at = ? WHERE id = ?')
          .bind(nextStatus, JSON.stringify(logs.slice(0, 50)), now, p.id)
      );
      unboundProjects.push({
        id: p.id, name: p.name, previousStatus: prevStatus, nextStatus,
        userAccount: p.user_account || '', hadDeviceBinding: hasBinding, at: now
      });
    });

    const returnId = uid('fr');
    const newTestId = uid('ft');
    batch.push(
      db.prepare(
        `INSERT INTO factory_returns (
          id, shipment_id, device_id, ble_name, imei, iccid, fw_version,
          project_id, project_name, user_account, project_address, robot_sn,
          shipped_by_id, shipped_by_name, shipped_at,
          reason, note, returned_by_id, returned_by_name, returned_at,
          unbound_projects_json, new_test_id, source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        returnId, shipRow.id, shipRow.device_id, shipRow.ble_name || '', shipRow.imei || '', shipRow.iccid || '', shipRow.fw_version || '',
        shipRow.project_id || '', shipRow.project_name || '', shipRow.user_account || '', shipRow.project_address || '', shipRow.robot_sn || '',
        shipRow.shipped_by_id || '', shipRow.shipped_by_name || '', shipRow.shipped_at || '',
        reason, note, me.id, operatorName, now, JSON.stringify(unboundProjects), newTestId, source
      )
    );
    batch.push(db.prepare('DELETE FROM factory_shipments WHERE id = ?').bind(shipRow.id));
    batch.push(
      db.prepare(
        `INSERT INTO factory_tests (
          id, device_id, ble_name, imei, iccid, fw_version, operator_id, operator_name,
          status, steps_json, pressure_json, network_json, provision_json, notes,
          started_at, updated_at, finished_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', '{}', '{}', '{}', '{}', ?, ?, ?, NULL)`
      ).bind(
        newTestId, deviceId,
        String(body.bleName || shipRow.ble_name || '').slice(0, 80),
        String(body.imei || shipRow.imei || '').slice(0, 64),
        String(body.iccid || shipRow.iccid || '').slice(0, 64),
        String(body.fwVersion || shipRow.fw_version || '').slice(0, 40),
        me.id, operatorName,
        `退货返厂重测 · 退货单 ${returnId} · 原项目「${shipRow.project_name || '—'}」`.slice(0, 1000),
        now, now
      )
    );
    await db.batch(batch);
    const retRow = await db.prepare('SELECT * FROM factory_returns WHERE id = ?').bind(returnId).first();
    const newTestRow = await db.prepare('SELECT * FROM factory_tests WHERE id = ?').bind(newTestId).first();
    return jsonResp({
      ok: true,
      returnRecord: rowToReturn(retRow),
      unboundProjects,
      test: rowToFactoryTest(newTestRow),
      message: `已按退货机处理并解绑 ${unboundProjects.length} 个项目，已重建待测记录 ${newTestId}；相关项目已置为「换机中」，请管理员确认是否改为「撤销」或「线束完成」后再安排换机发货`,
      requiresStatusReview: true,
      statusSuggestions: ['swapping', 'cancelled', 'harness_done']
    });
  }

  if (pathname === '/api/factory/tests/start' && method === 'POST') {
    const me = await getAdminFromReq(request, db);
    if (!me) return jsonResp({ error: '请先登录管理员账号' }, 401);
    const body = await readBody(request);
    const deviceId = String(body.deviceId || '').trim().slice(0, 120);
    if (!deviceId) return jsonResp({ error: '缺少梯控设备 SN / ID' }, 400);
    const bleName = String(body.bleName || '').trim().slice(0, 80);
    const imei = String(body.imei || '').trim().slice(0, 64);
    const iccid = String(body.iccid || '').trim().slice(0, 64);
    const fwVersion = String(body.fwVersion || '').trim().slice(0, 40);
    const now = new Date().toISOString();

    if (!body.forceNew) {
      const latest = await db.prepare(
        'SELECT * FROM factory_tests WHERE device_id = ? ORDER BY started_at DESC, updated_at DESC LIMIT 1'
      ).bind(deviceId).first();
      if (latest && latest.status === 'in_progress') {
        await db.prepare(
          'UPDATE factory_tests SET ble_name = ?, imei = ?, iccid = ?, fw_version = ?, updated_at = ? WHERE id = ?'
        ).bind(bleName || latest.ble_name, imei || latest.imei, iccid || latest.iccid, fwVersion || latest.fw_version, now, latest.id).run();
        const updated = await db.prepare('SELECT * FROM factory_tests WHERE id = ?').bind(latest.id).first();
        return jsonResp({ ok: true, test: rowToFactoryTest(updated), resumed: true, isNew: false });
      }
      if (latest) {
        // 已通过/失败的最近一次检测：先展示历史结果，用户点「重新测试」才新建尝试
        return jsonResp({ ok: true, test: rowToFactoryTest(latest), resumed: true, isNew: false, completed: true });
      }
    }

    const id = uid('ft');
    const operatorName = me.display_name || me.username;
    await db.prepare(
      `INSERT INTO factory_tests (
        id, device_id, ble_name, imei, iccid, fw_version, operator_id, operator_name,
        status, steps_json, pressure_json, network_json, provision_json, notes,
        started_at, updated_at, finished_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', '{}', '{}', '{}', '{}', '', ?, ?, NULL)`
    ).bind(id, deviceId, bleName, imei, iccid, fwVersion, me.id, operatorName, now, now).run();
    const row = await db.prepare('SELECT * FROM factory_tests WHERE id = ?').bind(id).first();
    return jsonResp({ ok: true, test: rowToFactoryTest(row), resumed: false, isNew: true });
  }

  if (pathname === '/api/factory/tests' && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理员账号' }, 401);
    const deviceId = url.searchParams.get('deviceId') || '';
    const res = deviceId
      ? await db.prepare('SELECT * FROM factory_tests WHERE device_id = ? ORDER BY started_at DESC LIMIT 200').bind(deviceId).all()
      : await db.prepare('SELECT * FROM factory_tests ORDER BY started_at DESC LIMIT 300').all();
    return jsonResp({ ok: true, tests: (res.results || []).map(rowToFactoryTest) });
  }

  const mFactoryTest = pathname.match(/^\/api\/factory\/tests\/([^/]+)$/);
  if (mFactoryTest && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理员账号' }, 401);
    const row = await db.prepare('SELECT * FROM factory_tests WHERE id = ?').bind(mFactoryTest[1]).first();
    if (!row) return jsonResp({ error: '检测记录不存在' }, 404);
    return jsonResp({ ok: true, test: rowToFactoryTest(row) });
  }
  if (mFactoryTest && method === 'PATCH') {
    const me = await getAdminFromReq(request, db);
    if (!me) return jsonResp({ error: '请先登录管理员账号' }, 401);
    const row = await db.prepare('SELECT * FROM factory_tests WHERE id = ?').bind(mFactoryTest[1]).first();
    if (!row) return jsonResp({ error: '检测记录不存在' }, 404);
    if (row.status !== 'in_progress') {
      return jsonResp({ error: '该检测记录已完成，不能修改；如需复测请重新开始检测', code: 'TEST_FINISHED' }, 409);
    }
    const body = await readBody(request);
    const steps = body.steps !== undefined
      ? (body.steps && typeof body.steps === 'object' && !Array.isArray(body.steps) ? body.steps : {})
      : parseJSON(row.steps_json, {});
    const pressure = body.pressure !== undefined
      ? (body.pressure && typeof body.pressure === 'object' ? body.pressure : {})
      : parseJSON(row.pressure_json, {});
    const network = body.network !== undefined
      ? (body.network && typeof body.network === 'object' ? body.network : {})
      : parseJSON(row.network_json, {});
    const provision = body.provision !== undefined
      ? (body.provision && typeof body.provision === 'object' ? body.provision : {})
      : parseJSON(row.provision_json, {});
    const notes = body.notes !== undefined ? String(body.notes || '').slice(0, 1000) : (row.notes || '');
    let status = row.status;
    if (body.status === 'passed' || body.status === 'failed') status = body.status;
    if (status === 'passed' && !factoryStepsPassed(steps)) {
      const missing = FACTORY_REQUIRED_STEPS.filter(k => !(steps && steps[k] && steps[k].status === 'passed'))
        .map(k => FACTORY_STEP_LABELS[k] || k);
      return jsonResp({ error: '还有检测项未通过/未完成：' + missing.join('、'), missing, code: 'STEPS_INCOMPLETE' }, 400);
    }
    const now = new Date().toISOString();
    const finishedAt = status === 'in_progress' ? null : (row.finished_at || now);
    const bleName = body.bleName !== undefined ? String(body.bleName || '').slice(0, 80) : row.ble_name;
    const imei = body.imei !== undefined ? String(body.imei || '').slice(0, 64) : row.imei;
    const iccid = body.iccid !== undefined ? String(body.iccid || '').slice(0, 64) : row.iccid;
    const fwVersion = body.fwVersion !== undefined ? String(body.fwVersion || '').slice(0, 40) : row.fw_version;
    await db.prepare(
      `UPDATE factory_tests SET
        ble_name = ?, imei = ?, iccid = ?, fw_version = ?,
        status = ?, steps_json = ?, pressure_json = ?, network_json = ?, provision_json = ?,
        notes = ?, updated_at = ?, finished_at = ?
       WHERE id = ?`
    ).bind(
      bleName, imei, iccid, fwVersion,
      status, JSON.stringify(steps), JSON.stringify(pressure), JSON.stringify(network), JSON.stringify(provision),
      notes, now, finishedAt, row.id
    ).run();
    const updated = await db.prepare('SELECT * FROM factory_tests WHERE id = ?').bind(row.id).first();
    return jsonResp({ ok: true, test: rowToFactoryTest(updated) });
  }

  const mFactoryDevice = pathname.match(/^\/api\/factory\/devices\/([^/]+)$/);
  if (mFactoryDevice && method === 'GET') {
    if (!(await getAdminFromReq(request, db))) return jsonResp({ error: '请先登录管理员账号' }, 401);
    let deviceId = mFactoryDevice[1];
    try { deviceId = decodeURIComponent(deviceId); } catch {}
    const [testsRes, shipRow, returnsRes, projRes] = await Promise.all([
      db.prepare('SELECT * FROM factory_tests WHERE device_id = ? ORDER BY started_at DESC, updated_at DESC LIMIT 200').bind(deviceId).all(),
      db.prepare('SELECT * FROM factory_shipments WHERE device_id = ? LIMIT 1').bind(deviceId).first(),
      db.prepare('SELECT * FROM factory_returns WHERE device_id = ? ORDER BY returned_at DESC LIMIT 200').bind(deviceId).all(),
      db.prepare('SELECT * FROM projects ORDER BY updated_at DESC LIMIT 2000').all()
    ]);
    const tests = testsRes.results || [];
    const returns = (returnsRes.results || []).map(rowToReturn);
    const ship = shipRow ? rowToShipment(shipRow) : null;
    if (!tests.length && !ship && !returns.length) return jsonResp({ error: '未找到该梯控的工厂检测记录' }, 404);
    const allProjects = projRes.results || [];
    const keys = deviceIdentityKeys({ deviceId }, ship, ...tests, ...returns);
    const projects = [];
    const seenProj = new Set();
    const histProjectIds = new Set();
    returns.forEach(r => { if (r.projectId) histProjectIds.add(r.projectId); });
    if (ship) {
      const p = allProjects.find(x => x.id === ship.projectId);
      if (p) { seenProj.add(p.id); projects.push({ ...rowToProject(p), matchType: 'factory_shipment', unbound: false }); }
    }
    allProjects.forEach(p => {
      if (seenProj.has(p.id)) return;
      const hasBinding = projectMatchesDevice(p, keys);
      const isHistShip = !hasBinding && histProjectIds.has(p.id);
      if (hasBinding || isHistShip) {
        seenProj.add(p.id);
        projects.push({ ...rowToProject(p), matchType: hasBinding ? 'user_binding' : 'factory_return_history', unbound: !hasBinding });
      }
    });
    const unboundEvents = [];
    returns.forEach(r => (r.unboundProjects || []).forEach(u => {
      unboundEvents.push({ at: u.at || r.returnedAt, projectId: u.id, projectName: u.name, previousStatus: u.previousStatus, nextStatus: u.nextStatus });
    }));
    const shipments = [];
    if (ship) shipments.push({ ...ship, status: 'active', returnedAt: null });
    returns.forEach(r => shipments.push({
      id: r.shipmentId, testId: '', deviceId: r.deviceId, bleName: r.bleName, imei: r.imei,
      iccid: r.iccid, fwVersion: r.fwVersion, projectId: r.projectId, projectName: r.projectName,
      userAccount: r.userAccount, projectAddress: r.projectAddress, robotSn: r.robotSn,
      shippedById: r.shippedById, shippedByName: r.shippedByName, shippedAt: r.shippedAt,
      status: 'returned', returnedAt: r.returnedAt, returnReason: r.reason, returnId: r.id
    }));
    shipments.sort((a, b) => String(b.shippedAt || '').localeCompare(String(a.shippedAt || '')));
    const timeline = buildDeviceTimeline(tests, shipments, returns, unboundEvents);
    const latest = tests[0] || null;
    const warehouseStatus = ship ? 'shipped' : ((latest && latest.status) || 'in_progress');
    const primaryProj = projects.find(p => p.matchType === 'factory_shipment' || p.matchType === 'user_binding') || projects[0] || null;
    const device = {
      deviceId,
      bleName: (latest && latest.ble_name) || (ship && ship.bleName) || (returns[0] && returns[0].bleName) || '',
      imei: (latest && latest.imei) || (ship && ship.imei) || '',
      iccid: (latest && latest.iccid) || (ship && ship.iccid) || '',
      fwVersion: (latest && latest.fw_version) || (ship && ship.fwVersion) || '',
      latestStatus: latest ? latest.status : 'in_progress',
      warehouseStatus,
      returnCount: returns.length,
      lastReturnAt: returns.length ? returns[0].returnedAt : null,
      isReturned: returns.length > 0,
      testCount: tests.length,
      historyCount: timeline.length,
      latestTestId: latest ? latest.id : '',
      latestStartedAt: latest ? latest.started_at : null,
      latestUpdatedAt: latest ? latest.updated_at : (returns[0] ? returns[0].returnedAt : null),
      latestFinishedAt: latest ? (latest.finished_at || null) : null,
      operatorName: latest ? (latest.operator_name || '') : '',
      shipment: ship,
      robotSn: ship ? ship.robotSn : '',
      projectId: primaryProj ? primaryProj.id : null,
      projectName: primaryProj ? primaryProj.name : '',
      projectStatus: primaryProj ? primaryProj.status : '',
      userAccount: primaryProj ? primaryProj.userAccount : '',
      projectAddress: primaryProj ? primaryProj.address : ''
    };
    return jsonResp({
      ok: true, device,
      tests: tests.map(rowToFactoryTest),
      shipment: ship,
      shipments,
      returns,
      projects,
      timeline
    });
  }

  if (pathname === '/api/factory/shipments' && method === 'POST') {
    const me = await getAdminFromReq(request, db);
    if (!me) return jsonResp({ error: '请先登录管理员账号' }, 401);
    const body = await readBody(request);
    const deviceId = String(body.deviceId || '').trim().slice(0, 120);
    const projectId = String(body.projectId || '').trim().slice(0, 120);
    const robotSn = String(body.robotSn || '').trim().slice(0, 120);
    if (!deviceId) return jsonResp({ error: '请选择要发货的梯控' }, 400);
    if (!projectId) return jsonResp({ error: '请选择发货项目' }, 400);

    const existing = await db.prepare('SELECT id FROM factory_shipments WHERE device_id = ? LIMIT 1').bind(deviceId).first();
    if (existing) return jsonResp({ error: '该梯控已发货，不能重复发货', code: 'ALREADY_SHIPPED' }, 409);

    const latest = await db.prepare(
      'SELECT * FROM factory_tests WHERE device_id = ? ORDER BY started_at DESC, updated_at DESC LIMIT 1'
    ).bind(deviceId).first();
    if (!latest) return jsonResp({ error: '该梯控没有工厂检测记录，不能发货' }, 409);
    if (latest.status !== 'passed') {
      return jsonResp({
        error: latest.status === 'failed' ? '该梯控最近一次工厂检测为「测试失败」，请重新检测通过后再发货' : '该梯控工厂检测尚未完成，不能发货',
        code: 'TEST_NOT_PASSED'
      }, 409);
    }

    const project = await db.prepare('SELECT * FROM projects WHERE id = ? LIMIT 1').bind(projectId).first();
    if (!project) return jsonResp({ error: '发货项目不存在' }, 404);
    if (project.status !== 'harness_done') {
      return jsonResp({
        error: `只能选择「线束完成」状态的项目发货（当前项目状态：${PROJECT_STATUS_LABELS[project.status] || project.status}）`,
        code: 'PROJECT_NOT_READY'
      }, 400);
    }

    const now = new Date().toISOString();
    const id = uid('fs');
    const logs = parseJSON(project.deploy_logs_json, []);
    logs.unshift({
      at: now,
      action: 'factory_shipped',
      detail: `工厂发货：梯控 ${latest.device_id}${robotSn ? ' · 机器人SN ' + robotSn : ''} · 发货人 ${me.display_name || me.username}`.slice(0, 240)
    });
    await db.batch([
      db.prepare(
        `INSERT INTO factory_shipments (
          id, test_id, device_id, ble_name, imei, iccid, fw_version,
          project_id, project_name, user_account, project_address, robot_sn,
          shipped_by_id, shipped_by_name, shipped_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        id, latest.id, latest.device_id, latest.ble_name || '', latest.imei || '', latest.iccid || '', latest.fw_version || '',
        project.id, project.name || '', project.user_account || '', project.address || '', robotSn,
        me.id, me.display_name || me.username, now
      ),
      db.prepare(
        'UPDATE projects SET status = ?, deploy_logs_json = ?, updated_at = ? WHERE id = ?'
      ).bind('shipped', JSON.stringify(logs.slice(0, 50)), now, project.id)
    ]);
    const shipRow = await db.prepare('SELECT * FROM factory_shipments WHERE id = ?').bind(id).first();
    const updatedProject = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(project.id).first();
    return jsonResp({ ok: true, shipment: rowToShipment(shipRow), project: rowToProject(updatedProject) });
  }

  return jsonResp({ error: 'API not found' }, 404);
}
