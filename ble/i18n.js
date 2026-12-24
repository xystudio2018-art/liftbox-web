/* 梯控模块 Web BLE 国际化模块：按浏览器语言自动切换（简体中文 / English）并本地化蓝牙/GATT 错误 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'elevatorBleLang';

  var DICT = {
    zh: {
      pageTitle: '梯控模块 · Web Bluetooth 工程部署台',
      brandTitle: '梯控模块',
      brandSubTitle: 'Web BLE 工程台',
      brandTagline: '逐层部署 · 读卡稳定性检测 · 重复标签诊断',
      connDisconnected: '未连接',
      connLost: '已断开',
      connConnecting: '连接中…',
      connConnected: '已连接',
      btnConnect: '连接设备',
      btnDisconnect: '断开',
      btnSettings: '设置',
      langAuto: '🌐 语言: 自动',
      langZh: '简体中文',
      langEn: 'English',

      tabDeploy: '🚀 楼层部署',
      tabStatus: '📊 状态与控制',
      tabConfig: '⚙️ 参数配置',
      tabNetwork: '🌐 网络与配网',
      tabOta: '🔧 OTA 与调试',

      deployTitle: '电梯楼层 RFID 部署',
      deployHintDefault: '连接设备后点击「同步配置与楼层」，即可设置最高楼层并跟随电梯逐层读卡录入。',
      deployHintConnected: '设备已连接，点击右侧「同步配置与楼层」读取最高楼层及全部楼层标签。',
      btnDeploySync: '🔄 同步配置与楼层',
      btnDupDiag: '🔍 重复标签诊断',
      btnClearAllTags: '🗑 一键清空全部槽位',
      lblFloorTop: '最高楼层 (2–93)',
      btnApplyFloorTop: '应用设置',
      statConfigured: '已配楼层',
      statTotalTags: '已录标签',
      statDupDiag: '重复诊断',
      statDupPending: '待同步',
      statDupClean: '0 冲突 ✓',
      statDupCount: '{n} 处冲突',
      statTotalTagsVal: '{n} 个',

      dupReportTitle: '重复标签诊断报告',
      btnCollapse: '收起',
      btnExpand: '展开',
      floorOverviewTitle: '楼层标签总览',
      filterAll: '全部',
      filterEmpty: '未录标签',
      filterDone: '已录标签',
      filterDup: '仅看重复',
      sortAsc: '排序：1F → 顶层',
      sortDesc: '排序：顶层 → 1F',
      floorUnread: '{name} (未读取)',
      floorDupBadge: '⚠ 标签重复',
      floorDoneBadge: '已录 {n}/4',
      floorEmptyBadge: '未录标签',
      floorUnsyncedBadge: '未同步',
      slotEmpty: '空',
      btnScanAndAdd: '📡 读卡录入',
      noFloorMatch: '当前筛选条件下没有楼层。',

      statusHeroTitle: '实时状态监控',
      chkAutoStatus: '自动轮询 (1s)',
      btnGetStatus: '读取状态 (0x03)',
      lblCurrFloor: '当前所在楼层',
      lblCurrRfid: '当前缓存 RFID',
      lblDoors: '前门 / 后门',
      lblLed: 'LED 内选状态',
      lblPressTemp: '气压 / 温度',
      doorState: '前 {f} / 后 {b}',
      doorOpen: '开(1)',
      doorClosed: '关(0)',
      ctrlTitle: '常用电梯控制',
      lblRqid: '请求 ID',
      lblTargetFloor: '目标楼层',
      btnCall: '🛗 呼梯 (0x0B)',
      btnOpenDoor: '🚪 一键开门',
      btnCloseDoor: '🚪 一键关门',
      btnReboot: '↻ 重启设备 (0x06)',
      ctTitle: '接线后逐层呼梯检测',
      ctHint: '按设备最高层逐层呼梯并确认是否呼上，点击任意层可单独重测。',
      btnSyncCallTop: '↻ 同步最高层',
      btnStartCallTest: '▶ 开始逐层检测',
      btnReleaseAllFloors: '🔓 释放所有层控制',
      ctTopLabel: '当前最高层：',
      ctLegPending: '未测',
      ctLegOk: '已呼上',
      ctLegFail: '未呼上',
      ctLegSkip: '跳过',
      btnRetestFailed: '🔁 仅重测未呼上',
      btnResetCallTest: '清空记录',
      btnCtPass: '✅ 已呼上（下一层）',
      btnCtFail: '❌ 未呼上（下一层）',
      btnCtRetry: '🔁 重呼本层',
      btnCtSkip: '⏭ 跳过',
      btnCtStop: '⏹ 结束检测',
      btnCtDoneRetest: '🔁 仅重测未呼上楼层',
      btnCtDoneClose: '完成并关闭',
      devInfoTitle: '设备能力与固件信息',
      btnDeviceInfo: '查询能力 (0x13)',
      btnOtaInfo: '模组信息 (0x09)',

      cfgTitle: '设备参数配置',
      btnGetConfig: '读取配置 (0x01)',
      btnSetConfig: '写入配置 (0x02)',
      btnAdvUnlock: '🔒 解锁高级字段',
      btnAdvLock: '🔓 锁定高级字段',
      cfgHintDefault: '先点“读取配置”，修改后再点“写入配置”。MQTT 相关字段默认隐藏，需高级密码解锁；WiFi 密码可用小眼睛切换显示。',
      cfgGroupNet: '基础与网络',
      cfgGroupMqtt: 'MQTT 与 APN 敏感配置 🔒',
      cfgGroupLift: '梯控与按键参数',
      cfgGroupLora: 'LoRa 与外设',

      netTitle: '实时网络状态与信号诊断',
      netHint: '进入本页自动查询并持续轮询，无需手动反复点击',
      netStandby: '待机',
      netNotConn: '未连接设备',
      netPaused: '已暂停轮询',
      netPolling: '● 实时轮询 4s',
      netDisconnected: '设备已断开',
      chkAutoNet: '自动轮询 (4s)',
      btnNetRefresh: '🔄 立即刷新',
      netUndetected: '未检测',
      netWaitQuery: '等待查询',
      netIpLabel: '设备 IP 地址',
      netFwLabel: '固件：',
      netUpdLabel: '更新：',
      netSwitchChannel: '切换通道：',
      netMode4gBtn: '📡 4G (RNDIS)',
      netModeWifiBtn: '📶 WiFi 模式',
      sigWaitRead: '等待读取信号',
      sigRsrqLabel: 'RSRQ 质量',
      sigSnrLabel: 'SNR 信噪比',
      lblImei: '模组 IMEI',
      lblIccid: 'SIM 卡 ICCID',
      lblImsi: 'SIM 卡 IMSI',
      btnCopy: '复制',
      btnCopied: '已复制',
      netRawSummary: '查看原始网络报文 JSON',
      wifiCardTitle: 'WiFi 扫描与一键配网',
      btnScanWifi: '📡 扫描周边热点',
      netRunningModeLabel: '设备当前联网通道：',
      netRunningHintIdle: '（进入本页自动查询，切换通道后需重启生效）',
      netRunningHint4g: '当前为 4G 模式。下方保存 WiFi 会写入配置，但必须重启设备才会切换到 WiFi 并连接该热点。',
      netRunningHintWifi: '当前已是 WiFi 模式。修改密码后需重启设备才会用新密码重连。',
      netRunningUnknown: '未知 / 未检测到',
      wifiScanIdle: '点击扫描附近 WiFi，点击列表项即可自动填入下方配网表单。',
      wifiNotScanned: '尚未扫描',
      lblTargetSsid: '目标 WiFi 名称 (SSID)',
      phTargetSsid: '点击上方热点或手动输入',
      lblWifiPass: 'WiFi 密码',
      phWifiPass: '无密码可留空',
      btnQuickWifiSave: '📶 保存并切为 WIFI 联网',
      btnNetReboot: '🔁 重启设备生效',
      apnCardTitle: '4G APN 接入点配置 (0x0E)',
      apnHint: '若现场使用物联网卡或专网卡，可直接选择常用运营商预设或手动填入 名称:PDP。',
      apnLabel: 'APN，格式 名称:PDP，如 cmiot:IP',
      btnSetApn: '写入 APN (0x0E)',

      otaTitle: '固件 OTA（BLE 分片）',
      otaHint: '流程：OTA_START → 等待擦除 OTA_READY (~16s) → 逐片发送并等 ACK → OTA_FINISH 重启。',
      otaFileLabel: '选择固件 .bin',
      otaNoFile: '未选择文件',
      btnOtaStart: '开始 OTA',
      btnOtaAbort: '中止',
      otaReady: '就绪',
      rawTitle: '原始 HEX 命令调试',
      rawCmdLabel: '命令码（HEX，如 03）',
      rawPayloadLabel: '载荷 HEX（可空）',
      btnRawSend: '发送并等待通知',

      logTitle: '通信日志',
      logWaiting: '等待操作…',
      btnClear: '清空',

      dmFloorName: '楼层名称',
      btnSaveName: '保存名称',
      dmPresetLabel: '本层预设标签数：',
      dmSingleThreshold: '单卡稳定阈值：',
      dmSampleDuration1: '采样 10 次（约 2.2s）',
      dmMinStableLabel: '最少稳定标签数：',
      dmPerTagLabel: '单卡最少命中：',
      dmStrictCountLabel: '禁止漏读（实读须满 N 个）',
      btnDelSlot: '删除选中槽',
      dmAutoSave: '稳定且无冲突时自动保存',
      btnPrevFloor: '← 上一层',
      btnNextFloor: '下一层 →',
      btnSaveFloorTags: '💾 保存标签到本层',

      settingsTitle: '服务 UUID 设置',
      settingsHint: '正常情况下会自动识别。若连接后找不到服务，请用 nRF Connect 读取完整 128-bit UUID 并填在这里（多个用英文逗号分隔）。',
      chkAllDevices: '列出所有蓝牙设备（名称过滤失败时勾选，下次点击连接生效）',
      btnSave: '保存',
      btnCancel: '取消',
      btnConfirm: '确认',
      advTitleVerify: '高级设置验证',
      advTitleSetup: '设置高级密码',
      advPwdPh: '高级密码',
      advPwd2Ph: '确认密码（仅首次设置时填写）',

      // Dynamic messages & errors
      unsupportedNoBt: '当前浏览器不支持 Web Bluetooth（iOS Safari / Firefox 均不支持）。请使用安卓或 Windows 上的 Chrome / Edge 通过 HTTPS 或 localhost 打开本页。',
      unsupportedIos: '检测到 iPhone / iPad（iOS）。苹果系统限制 Safari、Chrome、Edge、微信均无法直接调用 Web Bluetooth。',
      unsupportedIosTip: '✅ iOS 可用方案：在 App Store 免费搜索安装「Bluefy」（Web BLE 浏览器，同类还有 WebBLE），点击下方「复制本页网址」后在 Bluefy 中打开即可正常连接蓝牙；或改用安卓 / Windows 的 Chrome / Edge 打开。',
      unsupportedWechat: '检测到您正在使用微信内置浏览器打开本页，微信环境不支持直接调用 Web Bluetooth 蓝牙连接。',
      unsupportedWechatTip: '请点击右上角「···」选择「在浏览器中打开」，推荐使用安卓 Chrome / Edge（iPhone 用户请用 Bluefy 打开）。',
      unsupportedInsecure: '当前不是安全上下文（HTTPS），Web Bluetooth 不可用。请使用 HTTPS（或 localhost）打开本页。',
      unsupportedInsecureTip: '浏览器安全策略要求必须通过 https:// 域名或 http://localhost 访问才能启用蓝牙 API。',
      unsupportedNoBtTip: '推荐使用安卓 Chrome / Edge / 三星浏览器，或桌面端 Chrome / Edge 访问（iOS 请使用 Bluefy）。',
      compatTitleDefault: '浏览器不支持蓝牙连接',
      compatTitleIos: 'iOS 请使用 Bluefy 打开',
      compatTitleWechat: '请在外部浏览器中打开',
      compatTitleInsecure: '需要 HTTPS 安全连接',
      btnOpenBluefy: '🚀 用 Bluefy 打开此页',
      btnDownloadBluefy: '⬇️ 下载 Bluefy (App Store)',
      btnCopyUrl: '📋 复制本页网址',
      btnGotIt: '我知道了',
      errNotConnected: '设备未连接，请先连接蓝牙设备',
      errAlreadyInProgress: '蓝牙通道正忙（上一次 GATT 操作尚未完成），请稍后再试',
      errDisconnected: '蓝牙已断开连接，请重新连接后再试',
      errCancelled: '已取消设备选择，请重新点击「连接设备」',
      errUserGesture: '需要通过点击按钮触发蓝牙选择弹窗',
      errAdapterOff: '系统蓝牙未开启或适配器不可用',
      errNotFound: '未找到匹配的蓝牙设备，请确认设备上电且在附近（可在「设置」勾选「列出所有蓝牙设备」重试）',
      errNetworkConn: '蓝牙连接失败或链路中断，请靠近设备后重试',
      errNotSupported: '当前设备或浏览器不支持此蓝牙操作',
      errSecurity: '安全策略阻止访问该蓝牙服务（请检查「设置」中的服务 UUID）',
      errMtuLimit: '数据包超出蓝牙长度限制或特征状态异常',
      errTimeout: '等待设备响应超时，请检查设备连接状态'
    },
    en: {
      pageTitle: 'Elevator Controller · Web Bluetooth Workbench',
      brandTitle: 'Elevator ECU',
      brandSubTitle: 'Web BLE Workbench',
      brandTagline: 'Floor Deployment · Read Stability · Duplicate Check',
      connDisconnected: 'Disconnected',
      connLost: 'Disconnected',
      connConnecting: 'Connecting…',
      connConnected: 'Connected',
      btnConnect: 'Connect',
      btnDisconnect: 'Disconnect',
      btnSettings: 'Settings',
      langAuto: '🌐 Lang: Auto',
      langZh: '简体中文',
      langEn: 'English',

      tabDeploy: '🚀 Deployment',
      tabStatus: '📊 Status & Control',
      tabConfig: '⚙️ Parameters',
      tabNetwork: '🌐 Network & Setup',
      tabOta: '🔧 OTA & Raw',

      deployTitle: 'Elevator Floor RFID Deployment',
      deployHintDefault: 'Connect a device and click "Sync Config & Floors" to configure max floor and enroll tags floor-by-floor.',
      deployHintConnected: 'Connected. Click "Sync Config & Floors" on the right to load max floor and all floor tags.',
      btnDeploySync: '🔄 Sync Config & Floors',
      btnDupDiag: '🔍 Duplicate Check',
      btnClearAllTags: '🗑 Clear All Slots',
      lblFloorTop: 'Top Floor (2–93)',
      btnApplyFloorTop: 'Apply',
      statConfigured: 'Configured',
      statTotalTags: 'Total Tags',
      statDupDiag: 'Duplicates',
      statDupPending: 'Unsynced',
      statDupClean: '0 Conflicts ✓',
      statDupCount: '{n} Conflict(s)',
      statTotalTagsVal: '{n}',

      dupReportTitle: 'Duplicate Tag Diagnostic Report',
      btnCollapse: 'Collapse',
      btnExpand: 'Expand',
      floorOverviewTitle: 'Floor Tag Matrix',
      filterAll: 'All',
      filterEmpty: 'Unassigned',
      filterDone: 'Assigned',
      filterDup: 'Duplicates',
      sortAsc: 'Order: 1F → Top',
      sortDesc: 'Order: Top → 1F',
      floorUnread: '{name} (Not Synced)',
      floorDupBadge: '⚠ Duplicate',
      floorDoneBadge: '{n}/4 Tags',
      floorEmptyBadge: 'Empty',
      floorUnsyncedBadge: 'Unsynced',
      slotEmpty: 'Empty',
      btnScanAndAdd: '📡 Scan & Enroll',
      noFloorMatch: 'No floors match the current filter.',

      statusHeroTitle: 'Live Status Monitor',
      chkAutoStatus: 'Auto Poll (1s)',
      btnGetStatus: 'Read Status (0x03)',
      lblCurrFloor: 'Current Floor',
      lblCurrRfid: 'Cached RFID',
      lblDoors: 'Front / Rear Door',
      lblLed: 'Car LED Status',
      lblPressTemp: 'Pressure / Temp',
      doorState: 'F:{f} / R:{b}',
      doorOpen: 'Open(1)',
      doorClosed: 'Closed(0)',
      ctrlTitle: 'Quick Elevator Controls',
      lblRqid: 'Req ID',
      lblTargetFloor: 'Target Floor',
      btnCall: '🛗 Call Floor (0x0B)',
      btnOpenDoor: '🚪 Open Door',
      btnCloseDoor: '🚪 Close Door',
      btnReboot: '↻ Reboot (0x06)',
      ctTitle: 'Floor-by-Floor Call Test',
      ctHint: 'Calls each floor up to top floor and asks you to confirm response. Click any floor tile to retest it.',
      btnSyncCallTop: '↻ Sync Top Floor',
      btnStartCallTest: '▶ Start Floor Test',
      btnReleaseAllFloors: '🔓 Release All Floors',
      ctTopLabel: 'Top Floor: ',
      ctLegPending: 'Untested',
      ctLegOk: 'Called OK',
      ctLegFail: 'No Response',
      ctLegSkip: 'Skipped',
      btnRetestFailed: '🔁 Retest Failed',
      btnResetCallTest: 'Clear',
      btnCtPass: '✅ Called OK (Next)',
      btnCtFail: '❌ No Response (Next)',
      btnCtRetry: '🔁 Call Again',
      btnCtSkip: '⏭ Skip',
      btnCtStop: '⏹ Finish',
      btnCtDoneRetest: '🔁 Retest Failed Floors',
      btnCtDoneClose: 'Done & Close',
      devInfoTitle: 'Capabilities & Module Info',
      btnDeviceInfo: 'Capabilities (0x13)',
      btnOtaInfo: 'Module Info (0x09)',

      cfgTitle: 'Device Parameters',
      btnGetConfig: 'Read Config (0x01)',
      btnSetConfig: 'Write Config (0x02)',
      btnAdvUnlock: '🔒 Unlock Advanced',
      btnAdvLock: '🔓 Lock Advanced',
      cfgHintDefault: 'Read config first before editing and writing. MQTT/APN sensitive fields are masked until unlocked.',
      cfgGroupNet: 'Network & Basics',
      cfgGroupMqtt: 'MQTT & APN Sensitive Settings 🔒',
      cfgGroupLift: 'Elevator & Button Timing',
      cfgGroupLora: 'LoRa & Peripherals',

      netTitle: 'Live Network & Signal Diagnostics',
      netHint: 'Automatically queries on entry and polls periodically without manual clicks.',
      netStandby: 'Standby',
      netNotConn: 'Not Connected',
      netPaused: 'Paused',
      netPolling: '● Live Poll 4s',
      netDisconnected: 'Disconnected',
      chkAutoNet: 'Auto Poll (4s)',
      btnNetRefresh: '🔄 Refresh Now',
      netUndetected: 'Unknown',
      netWaitQuery: 'Waiting…',
      netIpLabel: 'Device IP Address',
      netFwLabel: 'FW: ',
      netUpdLabel: 'Updated: ',
      netSwitchChannel: 'Channel:',
      netMode4gBtn: '📡 4G (RNDIS)',
      netModeWifiBtn: '📶 WiFi Mode',
      sigWaitRead: 'Waiting for signal',
      sigRsrqLabel: 'RSRQ Quality',
      sigSnrLabel: 'SNR Ratio',
      lblImei: 'Module IMEI',
      lblIccid: 'SIM ICCID',
      lblImsi: 'SIM IMSI',
      btnCopy: 'Copy',
      btnCopied: 'Copied',
      netRawSummary: 'Show Raw Network JSON',
      wifiCardTitle: 'WiFi Scan & Quick Provisioning',
      btnScanWifi: '📡 Scan WiFi APs',
      netRunningModeLabel: 'Device running network:',
      netRunningHintIdle: '(auto-queried on entry; changing channel requires reboot)',
      netRunningHint4g: 'Currently 4G mode. Saving WiFi below writes config, but you must reboot to switch to WiFi and join that AP.',
      netRunningHintWifi: 'Already in WiFi mode. After changing the password, reboot to reconnect with the new one.',
      netRunningUnknown: 'Unknown / not detected',
      wifiScanIdle: 'Scan nearby WiFi networks and click any AP to fill the provisioning form below.',
      wifiNotScanned: 'Not scanned yet',
      lblTargetSsid: 'WiFi SSID',
      phTargetSsid: 'Select an AP above or enter SSID',
      lblWifiPass: 'WiFi Password',
      phWifiPass: 'Leave empty if open',
      btnQuickWifiSave: '📶 Save & Switch to WiFi',
      btnNetReboot: '🔁 Reboot to Apply',
      apnCardTitle: '4G APN Configuration (0x0E)',
      apnHint: 'Pick a carrier preset or enter custom APN as name:PDP.',
      apnLabel: 'APN (format name:PDP, e.g. cmiot:IP)',
      btnSetApn: 'Write APN (0x0E)',

      otaTitle: 'Firmware OTA (BLE Chunks)',
      otaHint: 'Flow: OTA_START → erase OTA_READY (~16s) → chunked OTA_DATA with ACK → OTA_FINISH & reboot.',
      otaFileLabel: 'Select Firmware .bin',
      otaNoFile: 'No file selected',
      btnOtaStart: 'Start OTA',
      btnOtaAbort: 'Abort',
      otaReady: 'Ready',
      rawTitle: 'Raw HEX Command Debug',
      rawCmdLabel: 'Opcode (HEX, e.g. 03)',
      rawPayloadLabel: 'Payload HEX (optional)',
      btnRawSend: 'Send & Wait Notify',

      logTitle: 'Comm Log',
      logWaiting: 'Ready…',
      btnClear: 'Clear',

      dmFloorName: 'Floor Name',
      btnSaveName: 'Save Name',
      dmPresetLabel: 'Expected Tags on Floor:',
      dmSingleThreshold: 'Single-Tag Stability:',
      dmSampleDuration1: '10 polls (~2.2s)',
      dmMinStableLabel: 'Min Stable Tags:',
      dmPerTagLabel: 'Min Hits / Tag:',
      dmStrictCountLabel: 'Strict Count (no missing tags)',
      btnDelSlot: 'Delete Selected Slot',
      dmAutoSave: 'Auto-save if stable & valid',
      btnPrevFloor: '← Prev Floor',
      btnNextFloor: 'Next Floor →',
      btnSaveFloorTags: '💾 Save Floor Tags',

      settingsTitle: 'Service UUID Settings',
      settingsHint: 'Auto-detected normally. If discovery fails, paste full 128-bit service UUIDs from nRF Connect (comma-separated).',
      chkAllDevices: 'List all Bluetooth devices (check if name filter returns empty)',
      btnSave: 'Save',
      btnCancel: 'Cancel',
      btnConfirm: 'Confirm',
      advTitleVerify: 'Unlock Advanced Settings',
      advTitleSetup: 'Set Advanced Password',
      advPwdPh: 'Advanced password',
      advPwd2Ph: 'Confirm password (first-time setup)',

      unsupportedNoBt: 'Web Bluetooth is not supported in this browser (unsupported on iOS Safari / Firefox). Use Chrome or Edge on Android / Windows via HTTPS or localhost.',
      unsupportedIos: 'iPhone / iPad (iOS) detected. Apple restricts Safari, Chrome, Edge, and WeChat on iOS from accessing Web Bluetooth.',
      unsupportedIosTip: '✅ Works on iOS via Bluefy (free on the App Store, or WebBLE). Tap "Copy Page URL" below and open it in Bluefy to use Bluetooth; or use Chrome / Edge on Android / desktop.',
      unsupportedWechat: 'WeChat in-app browser detected. Direct Web Bluetooth access is not supported inside WeChat.',
      unsupportedWechatTip: 'Tap "···" in the top-right corner and choose "Open in Browser" (Android Chrome / Edge, or Bluefy on iOS).',
      unsupportedInsecure: 'Not a secure context. Web Bluetooth requires HTTPS or localhost.',
      unsupportedInsecureTip: 'Please access this page over https:// or http://localhost to enable Bluetooth.',
      unsupportedNoBtTip: 'Recommended: Chrome / Edge / Samsung Internet on Android, Chrome / Edge on desktop, or Bluefy on iOS.',
      compatTitleDefault: 'Bluetooth Not Supported',
      compatTitleIos: 'Use Bluefy on iOS',
      compatTitleWechat: 'Open in External Browser',
      compatTitleInsecure: 'HTTPS Required',
      btnOpenBluefy: '🚀 Open in Bluefy',
      btnDownloadBluefy: '⬇️ Download Bluefy (App Store)',
      btnCopyUrl: '📋 Copy Page URL',
      btnGotIt: 'Got It',
      errNotConnected: 'Device is not connected. Please connect first.',
      errAlreadyInProgress: 'Bluetooth channel is busy (GATT operation already in progress). Please retry in a moment.',
      errDisconnected: 'Bluetooth GATT server disconnected. Please reconnect and try again.',
      errCancelled: 'Device selection cancelled. Click Connect to try again.',
      errUserGesture: 'Bluetooth device chooser must be triggered by clicking a button.',
      errAdapterOff: 'Bluetooth adapter is unavailable or turned off.',
      errNotFound: 'No matching Bluetooth device found nearby. Ensure power is on or enable "List all Bluetooth devices" in Settings.',
      errNetworkConn: 'Bluetooth connection failed or dropped. Move closer and retry.',
      errNotSupported: 'This Bluetooth operation is not supported on this device or browser.',
      errSecurity: 'Security policy blocked access to this Bluetooth service.',
      errMtuLimit: 'Payload exceeds BLE MTU limit or characteristic state is invalid.',
      errTimeout: 'Timed out waiting for device notification.'
    }
  };

  function getSavedPreference() {
    try { return localStorage.getItem(STORAGE_KEY) || 'auto'; } catch (e) { return 'auto'; }
  }

  function resolveLang(pref) {
    pref = pref || getSavedPreference();
    if (pref === 'zh' || pref === 'en') return pref;
    try {
      var shared = localStorage.getItem('survey_lang');
      if (shared) return /^zh/i.test(shared) ? 'zh' : 'en';
    } catch (e) {}
    var nav = (global.navigator && global.navigator.languages && global.navigator.languages[0])
      || (global.navigator && global.navigator.language) || 'en';
    return /^zh/i.test(nav) ? 'zh' : 'en';
  }

  var currentLang = resolveLang();
  global.ElevatorLang = currentLang;

  function setLangPreference(pref) {
    try {
      localStorage.setItem(STORAGE_KEY, pref);
      if (pref === 'zh' || pref === 'en') {
        localStorage.setItem('survey_lang', pref === 'zh' ? 'zh-CN' : 'en');
      }
    } catch (e) {}
    currentLang = resolveLang(pref);
    global.ElevatorLang = currentLang;
    if (global.document && global.document.documentElement) {
      global.document.documentElement.lang = (currentLang === 'zh' ? 'zh-CN' : 'en');
    }
    return currentLang;
  }

  function t(key, vars) {
    var table = DICT[currentLang] || DICT.zh;
    var str = (key in table) ? table[key] : ((DICT.zh[key] != null) ? DICT.zh[key] : key);
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return str;
  }

  // 双语内联辅助：在动态业务文案中直接按当前语言二选一，保证任何动态提示都同步语言
  function bi(zh, en) {
    return currentLang === 'zh' ? zh : en;
  }

  function translateError(err) {
    var msg = err && err.message ? err.message : String(err || '');
    var name = err && err.name ? err.name : '';
    if (/GATT operation already in progress/i.test(msg)) return t('errAlreadyInProgress');
    if (/GATT Server is disconnected|Cannot perform GATT|未连接|not connected/i.test(msg)) return t('errDisconnected');
    if (/User cancelled.*requestDevice|chooser/i.test(msg)) return t('errCancelled');
    if (/Must be handling a user gesture/i.test(msg)) return t('errUserGesture');
    if (/Bluetooth adapter not available|globally disabled/i.test(msg)) return t('errAdapterOff');
    if (name === 'NotFoundError' || /No.*matching.*device/i.test(msg)) return t('errNotFound');
    if (name === 'NetworkError' || /Connection Attempt failed|Failed to connect/i.test(msg)) return t('errNetworkConn');
    if (name === 'NotSupportedError') return t('errNotSupported');
    if (name === 'SecurityError') return t('errSecurity');
    if (/exceed 512 bytes|InvalidStateError/i.test(msg)) return t('errMtuLimit');
    if (/超时|timed?\s*out/i.test(msg)) {
      var m = msg.match(/(?:命令|Command|等待|waiting for)\s+([A-Z0-9_x]+)/i);
      return m ? (t('errTimeout') + ' [' + m[1] + ']') : t('errTimeout');
    }
    return msg;
  }

  function applyDom(root) {
    root = root || global.document;
    if (!root) return;
    if (root.documentElement) {
      root.documentElement.lang = (currentLang === 'zh' ? 'zh-CN' : 'en');
    }
    root.title = t('pageTitle');
    root.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    root.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
    });
  }

  global.ElevatorI18n = {
    get lang() { return currentLang; },
    getPreference: getSavedPreference,
    setPreference: setLangPreference,
    refresh: function () { return setLangPreference(getSavedPreference()); },
    t: t,
    bi: bi,
    translateError: translateError,
    applyDom: applyDom
  };
})(window);
