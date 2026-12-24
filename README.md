# 梯控部署一体台（`elevator/`）

统一同源站点，整合 **前置调研 → 线束选型 → 蓝牙部署 → 部署指引** 四大模块，基于 **Cloudflare Pages Functions + D1 数据库**。

## 目录结构

```
elevator/
├── index.html                  # 统一项目总览 / 流程进度看板
├── survey.html                 # 前置调研（项目名、地址、品牌、层数、轿顶电源、联系人、电话）
├── guide.html                  # 现场部署指引（交互式核对清单）
├── portal.css                  # 门户共用样式（适配手机与桌面）
├── portal-core.js              # 共享登录态 / 项目上下文 / 跨页自动填充
├── connector/                  # 线束选型模块（含 project-bridge.js 自动填充 & 关联 projectId）
├── ble/                        # 蓝牙上位机 / 部署页面（含最高层自动填充 & 设备绑定）
├── functions/api/[[path]].js   # Cloudflare Pages Functions API 路由（D1）
├── schema.sql                  # D1 数据库表结构
└── wrangler.toml               # Cloudflare Pages + D1 绑定配置
```

## 登录与数据打通机制

- 沿用 `web-connector` 免密邮箱/手机号识别（`qy_user_token` HttpOnly Cookie，180 天有效，服务端仅存 SHA-256 哈希）。
- 同一域名下所有页面天然共享 Cookie 与 `localStorage`（`qy_last_account`、`qy_selected_project_id`）。
- **自动填充**：
  - 前置调研填写并保存后，跳转「线束选型」自动填充：联系人、电话、项目名称/地址、电梯品牌与供电备注。
  - 跳转「蓝牙部署」自动填充：最高层数（未连接设备时），并在连接设备后自动绑定 `deviceId / IMEI / BLE名称` 到当前项目。
- **状态流转**：`survey_pending` → `survey_done` → `harness_done` → `shipped` → `ble_bound` → `deploying` → `completed`；异常分支状态：`swapping`（换机中）、`cancelled`（撤销）。
- **管理总后台（`/admin.html`）**：集中提供项目与设备绑定关系、注册客户、线束报告、**访问记录**、**用户进度**、**管理员账号管理**（仅超管可注册/删除）、修改密码；线束/品牌/连接器/报告维护保留在 `connector/admin.html`，其管理员账号与登录会话共用 `admin_users` / `admin_sessions`。
- **访问记录**：由 Pages Functions 在非 `/api/*` 的页面 GET 请求上自动记录（同 IP 同路径 5 分钟内去重），写入 `visit_logs`。
- **权限关系**：`superadmin` 可管理管理员账号并查看全部数据；`admin` 可查看/操作项目、报告、访问记录与用户进度，但不能注册或删除管理员账号；前台客户仅能访问自己名下的项目与报告。
- **工厂检测台（`/ble/factory`）**：需管理员登录（超管/普通管理员均可，自动复用同浏览器登录态并支持读取本机记录管理员信息）。连接梯控后在浏览器内引导式检测：设备信息、一键触发所有楼层灯光、开门、关门、气压范围与波动、配网（WiFi / 4G RNDIS 写入并重启校验）、网络诊断（在线/IP/信号）；每步自动保存到 `factory_tests`，失败/中断后重新连接可继续或「重新测试」。测试通过后可在「发货管理」选择 `harness_done`（线束完成）项目并填写机器人 SN 发货，写入 `factory_shipments` 并将项目置为 `shipped`。
- **设备绑定/换绑规则**：管理员在总后台绑定或换绑设备只需输入 **15 位纯数字 IMEI**，前后端均校验位数；设备 SN / deviceId 即 IMEI，BLE 广播名称自动生成为 `ELEVATOR_CONFIG_` + IMEI 后 4 位（如 `862419072200461` → `ELEVATOR_CONFIG_0461`），无需再手填 BLE 名称。客户 BLE 连接自动绑定也按同一规则规范化。
- **智能配网与信号校验**：配网步骤支持「当前通道在线直接通过」（读取 `NET_INFO`，校验目标通道、在线状态、有效 IP 与 RSSI 下限，默认 -100 dBm，可配置），也支持切换通道写入配置并重启重连校验；分通道结果保存在 `provision_json.modes`，默认任一通道通过即可，勾选「双通道必测」后需 WiFi 与 4G 均通过；网络诊断同步采用该 RSSI 下限。历史追溯中可查看分通道结果与是否在线直通。
- **引导式工厂检测交互**：`/ble/factory` 采用逐步向导（7 步一次只显示当前步），顶部显示步骤进度条与可点击步骤条，底部「上一步 / 下一步」导航；当前步骤通过后才可进入下一步，最后一步通过后可提交检测结果。布局兼容 Windows 与移动端（窄屏下按钮全宽、表单单列、步骤导航吸底、弹窗底部适配、表格横向滚动）。
- **连接历史核对与退货返厂**：`/ble/factory` 连接梯控时先查询历史记录；若已有检测记录，弹窗提示检测次数/最近状态并由操作员选择继续（续测或新建）、仅看历史或断开；若已发货，弹窗告警并询问是否作为退货机处理。确认退货后由 `/api/factory/returns` 原子归档原发货至 `factory_returns`、自动解绑所有关联项目（状态置 `swapping` 换机中并写部署日志）、重建 `in_progress` 待测记录，全部历史（测试/发货/退货/解绑/部署）保留可追溯。总后台单独解绑设备时弹窗提醒确认项目状态（换机中 / 撤销 / 线束完成），重新发货前须恢复为「线束完成」。
- **梯控库追溯**：管理总后台「梯控库 · 工厂测试」标签按设备汇总合格待发/失败/未完成/已发货/返厂设备数量，点开可追溯历次工厂测试数据、配网/网络诊断、历次发货与退货记录、项目解绑日志、机器人 SN、客户绑定、项目地址、现场设备绑定与部署日志及全生命周期时间线。

## 部署到 Cloudflare Pages + D1

1. 创建 D1 数据库并记下 `database_id`：
   ```bash
   cd elevator
   npx wrangler d1 create elevator-db
   ```
2. 将 `wrangler.toml` 中的 `REPLACE_WITH_YOUR_D1_DATABASE_ID` 替换为上一步返回的真实 ID。
3. 初始化数据库表结构：
   ```bash
   npx wrangler d1 execute elevator-db --remote --file=./schema.sql
   ```
4. 部署到 Cloudflare Pages（CLI 直接部署，沿用本机 wrangler 登录态）：
   ```bash
   npx wrangler pages deploy . --project-name=elevator-portal --branch=main
   ```
5. （可选）在 Cloudflare Dashboard → Pages 项目 → **Settings → Functions → D1 database bindings** 中确认绑定名 `DB` → `elevator-db`，并绑定自定义域名（如 `liftbox.ccwu.cc`）。
6. 旧 `harness-db` 历史数据已合并至 `elevator-db`（97 条 `visit_logs` + 10 个用户草稿）；`admin_users` / `brands` / `harnesses` / `connectors` / `uploads` 沿用原有数据。
7. 新环境如从零建库，直接执行第 3 步的 `schema.sql` 即可（已包含全部表结构）。
