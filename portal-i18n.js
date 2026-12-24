/* 全站统一多语言自动识别引擎（与 /connector/ 共享 localStorage.survey_lang，支持简/繁/英自动识别与一键切换） */
(function (global) {
  'use strict';

  var LS_KEY = 'survey_lang';
  var LANGS = [
    { code: 'zh-CN', label: '简体中文' },
    { code: 'zh-TW', label: '繁體中文' },
    { code: 'en',    label: 'English' }
  ];

  var DICT = {
    'zh-CN': {
      navHome: '总览',
      navCreate: '创建项目',
      navSurvey: '前置调研',
      navConnector: '线束选型',
      navBle: '蓝牙部署',
      navGuide: '部署指引',
      navAdmin: '管理总后台',
      portalTitle: '梯控部署一体台',
      portalSub: '创建项目 · 前置调研 · 线束选型 · 蓝牙部署 · 指引追踪',
      btnLogin: '登录',
      btnSwitchAcct: '切换账号',
      btnLogout: '退出',
      notLoggedIn: '未登录',
      onlineCloud: '云端已连接',
      offlineLocal: '本地预览',
      themeDark: '🌙 夜间',
      themeLight: '☀️ 日间',
      needLoginHome: '请先输入邮箱或手机号登录，即可创建项目并跨「创建项目 → 前置调研 → 线束选型 → 蓝牙部署」自动同步项目与设备数据。',
      needLoginCreate: '请先点击右上角「登录」输入邮箱或手机号，创建后的项目会自动同步到后续的前置调研、线束选型和蓝牙部署页面。',
      noProjWarn: '尚未选择或创建项目。请先完成「1. 创建项目」填写项目名称、地址、品牌、层数、轿顶电源和联系人信息。',
      goCreateProj: '+ 去创建项目',
      cardCreateTitle: '1. 创建项目',
      cardCreateDesc: '录入项目名、地址、品牌、层数、轿顶供电、联系人与电话，自动带入后续环节。',
      cardCreateBtn: '创建项目 →',
      cardSurveyTitle: '2. 前置调研',
      cardSurveyDesc: '在已建项目基础上，进一步采集网络环境、安装空间、开门方式等现场数据。',
      cardSurveyBtn: '进入调研 →',
      cardConnTitle: '3. 线束选型',
      cardConnDesc: '绑定当前项目并自动填充联系人/品牌，匹配电梯按钮接插件并提交报告。',
      cardConnBtn: '去选型 →',
      cardBleTitle: '4. 蓝牙部署',
      cardBleDesc: '连接梯控模块自动绑定设备序列号，同步最高层数，录入 RFID 并呼梯检测。',
      cardBleBtn: '打开上位机 →',
      myProjectsTitle: '我的现场项目',
      btnNewProj: '+ 新建项目',
      thProjAddr: '项目名称 / 地址',
      thBrandFloor: '品牌 / 层数',
      thStatus: '状态',
      thDevice: '绑定设备',
      thProgress: '部署进度',
      thAction: '操作',
      st_survey_pending: '待调研',
      st_survey_done: '已调研',
      st_harness_pending: '待选型',
      st_harness_done: '线束完成',
      st_shipped: '已发货',
      st_ble_bound: '已绑设备',
      st_deploying: '部署中',
      st_completed: '已完成',
      pw_yes: '可提供电源',
      pw_no: '无电源',
      pw_unknown: '待确认',
      guideTitle: '现场部署指引',
      guideSub: '标准化安装与调试核对清单',
      guideCardTitle: '标准部署与验收流程',
      guideReset: '重置勾选',
      admTitle: '梯控管理总后台',
      admSub: '客户注册 · 项目进度 · 线束选型 · 设备绑定关系总览',
      admBackHome: '返回前台总览',
      admGoConn: '线束与品牌管理后台 →',
      admLoginTitle: '管理员登录',
      admLoginBtn: '登录管理总后台',
      admTabProjects: '项目与绑定关系',
      admTabCustomers: '注册客户',
      admTabDevices: '已绑定设备',
      admTabReports: '线束报告关联',
      admTabFactory: '梯控库 · 工厂测试',
      admTabVisits: '访问记录',
      admTabProgress: '用户进度',
      admTabUsers: '账号管理（超管）',
      admBtnPwd: '修改密码',
      admRefresh: '↻ 刷新',
      admSearchPh: '搜索项目/客户/设备/品牌…',
      createTitle: '1. 创建项目',
      createSub: '录入基础项目信息，自动带入前置调研、线束选型与蓝牙部署',
      createSave: '💾 保存项目',
      createSaveNext: '保存并进入前置调研 →',
      backHome: '返回总览',
      surveyTitle: '2. 前置调研',
      surveySub: '基于已创建项目，进一步采集现场详细勘测数据（占位版，可随时扩展字段）',
      surveyCardTitle: '现场深度调研记录（占位版）',
      surveySave: '💾 保存调研数据',
      surveySaveNext: '保存并进入线束选型 →',
      lblLoginTitle: '登录账号',
      lblLoginInput: '邮箱或手机号',
      btnLoginSubmit: '登录 / 切换',
      btnCancel: '取消',
      st_swapping: '换机中',
      st_cancelled: '撤销',
      loading: '加载中…',
      stepCreate: '创建项目',
      step_survey_done: '前置调研',
      step_harness_done: '线束选型',
      step_shipped: '工厂发货',
      step_ble_bound: '首连绑定',
      step_deploying: '部署测试',
      step_completed: '确认完成',
      stepDone: '✓ 已完成',
      stepCurrent: '进行中',
      stepTodo: '待办',
      ngTitle: '👋 欢迎使用梯控部署一体台',
      ngDesc: '第一次使用？先创建第一个现场项目，后续调研、选型、发货和蓝牙部署会自动关联该项目，无需重复填写。',
      ngCta: '+ 立即创建第一个项目',
      ngStep1Title: '1. 创建项目',
      ngStep1Desc: '填写项目名称、地址、电梯品牌、层数、轿顶电源和联系人，建立全流程档案。',
      ngStep2Title: '2. 前置调研',
      ngStep2Desc: '补充现场网络、安装空间、开门方式等勘测记录，确认施工条件。',
      ngStep3Title: '3. 线束选型',
      ngStep3Desc: '拍照匹配按钮连接器与针脚线序，提交选型报告，等待线束完成与工厂发货。',
      ngStep4Title: '4. 蓝牙部署',
      ngStep4Desc: '连接梯控模块自动绑定项目，录入楼层标签、逐层呼梯检测并完成交付。',
      ngGuideLink: '先查看完整部署指引 →',
      btnCreateProjShort: '+ 创建项目',
      btnSwitchProj: '切换项目',
      apNoProjTitle: '尚未创建/选择项目',
      apNoProjMeta: '点击「+ 创建项目」录入现场信息，即可开始全流程跟进。',
      apBrandFloorLbl: '电梯品牌 / 层数',
      apPowerLbl: '轿顶电源',
      apDeviceLbl: '已绑定设备',
      apDeployLbl: '部署进度 / 呼梯测试',
      apAddrMissing: '未填写地址',
      apBrandMissing: '未填品牌',
      apContact: '联系人',
      apNotBound: '未绑定',
      apRecorded: '已录',
      apCallTest: '呼梯',
      apActBle: '蓝牙',
      unitFloor: '层',
      projEmptyNoProj: '暂无项目，点击「+ 创建项目」开始',
      projEmptyLogin: '请先登录账号查看您的项目',
      btnCurrent: '✓ 当前',
      btnSelect: '选中',
      loginHintAll: '输入邮箱或手机号即可登录，全站（调研 / 选型 / 蓝牙部署）共享同一账号与项目列表。',
      loginInputPh: '例如 name@company.com 或 13800138000',
      pickTitle: '选择要操作的项目',
      pickHint: '当前账号下有多个项目，请指定本次要使用的项目。',
      pickMultiHint: '当前账号下有 {n} 个项目，请指定本次要使用的项目。',
      pickInvalidHint: '链接中指定的项目不存在或不属于当前账号，请重新选择要使用的项目。',
      pickNoProj: '你还没有任何项目。请先创建项目，再继续使用前置调研、线束选型与蓝牙部署。',
      pickOk: '确定使用该项目',
      pickNewProj: '+ 新建项目',
      pickAddrMissing: '未填写地址'
    },
    'zh-TW': {
      navHome: '總覽',
      navCreate: '建立專案',
      navSurvey: '前置調研',
      navConnector: '線束選型',
      navBle: '藍牙部署',
      navGuide: '部署指引',
      navAdmin: '管理總後台',
      portalTitle: '梯控部署一體台',
      portalSub: '建立專案 · 前置調研 · 線束選型 · 藍牙部署 · 指引追蹤',
      btnLogin: '登入',
      btnSwitchAcct: '切換帳號',
      btnLogout: '登出',
      notLoggedIn: '未登入',
      onlineCloud: '雲端已連線',
      offlineLocal: '本機預覽',
      themeDark: '🌙 夜間',
      themeLight: '☀️ 日間',
      needLoginHome: '請先輸入信箱或手機號碼登入，即可建立專案並跨「建立專案 → 前置調研 → 線束選型 → 藍牙部署」自動同步專案與設備資料。',
      needLoginCreate: '請先點擊右上角「登入」輸入信箱或手機號碼，建立後的專案會自動同步至後續頁面。',
      noProjWarn: '尚未選擇或建立專案。請先完成「1. 建立專案」填寫專案名稱、地址、品牌、樓層數、轎頂電源與聯絡人資訊。',
      goCreateProj: '+ 前往建立專案',
      cardCreateTitle: '1. 建立專案',
      cardCreateDesc: '填寫專案名、地址、品牌、樓層數、轎頂供電、聯絡人與電話，自動帶入後續步驟。',
      cardCreateBtn: '建立專案 →',
      cardSurveyTitle: '2. 前置調研',
      cardSurveyDesc: '在已建專案基礎上，進一步採集網路環境、安裝空間、開門方式等現場資料。',
      cardSurveyBtn: '進入調研 →',
      cardConnTitle: '3. 線束選型',
      cardConnDesc: '綁定目前專案並自動填入聯絡人/品牌，匹配電梯按鈕接插件並送出報告。',
      cardConnBtn: '去選型 →',
      cardBleTitle: '4. 藍牙部署',
      cardBleDesc: '連線梯控模組自動綁定設備序號，同步最高樓層數，錄入 RFID 並呼梯檢測。',
      cardBleBtn: '開啟上位機 →',
      myProjectsTitle: '我的現場專案',
      btnNewProj: '+ 新增專案',
      thProjAddr: '專案名稱 / 地址',
      thBrandFloor: '品牌 / 樓層',
      thStatus: '狀態',
      thDevice: '綁定設備',
      thProgress: '部署進度',
      thAction: '操作',
      st_survey_pending: '待調研',
      st_survey_done: '已調研',
      st_harness_pending: '待選型',
      st_harness_done: '線束完成',
      st_shipped: '已發貨',
      st_ble_bound: '已綁設備',
      st_deploying: '部署中',
      st_completed: '已完成',
      pw_yes: '可提供電源',
      pw_no: '無電源',
      pw_unknown: '待確認',
      guideTitle: '現場部署指引',
      guideSub: '標準化安裝與調試核對清單',
      guideCardTitle: '標準部署與驗收流程',
      guideReset: '重設勾選',
      admTitle: '梯控管理總後台',
      admSub: '客戶註冊 · 專案進度 · 線束選型 · 設備綁定關係總覽',
      admBackHome: '返回前台總覽',
      admGoConn: '線束與品牌管理後台 →',
      admLoginTitle: '管理員登入',
      admLoginBtn: '登入管理總後台',
      admTabProjects: '專案與綁定關係',
      admTabCustomers: '註冊客戶',
      admTabDevices: '已綁定設備',
      admTabReports: '線束報告關聯',
      admTabFactory: '梯控庫 · 工廠測試',
      admTabVisits: '訪問記錄',
      admTabProgress: '使用者進度',
      admTabUsers: '帳號管理（超管）',
      admBtnPwd: '修改密碼',
      admRefresh: '↻ 重新整理',
      admSearchPh: '搜尋專案/客戶/設備/品牌…',
      createTitle: '1. 建立專案',
      createSub: '填寫基礎專案資訊，自動帶入前置調研、線束選型與藍牙部署',
      createSave: '💾 儲存專案',
      createSaveNext: '儲存並進入前置調研 →',
      backHome: '返回總覽',
      surveyTitle: '2. 前置調研',
      surveySub: '基於已建立專案，進一步採集現場詳細勘測資料（佔位版，可隨時擴充欄位）',
      surveyCardTitle: '現場深度調研記錄（佔位版）',
      surveySave: '💾 儲存調研資料',
      surveySaveNext: '儲存並進入線束選型 →',
      lblLoginTitle: '登入帳號',
      lblLoginInput: '信箱或手機號碼',
      btnLoginSubmit: '登入 / 切換',
      btnCancel: '取消',
      st_swapping: '換機中',
      st_cancelled: '撤銷',
      loading: '載入中…',
      stepCreate: '建立專案',
      step_survey_done: '前置調研',
      step_harness_done: '線束選型',
      step_shipped: '工廠發貨',
      step_ble_bound: '首連綁定',
      step_deploying: '部署測試',
      step_completed: '確認完成',
      stepDone: '✓ 已完成',
      stepCurrent: '進行中',
      stepTodo: '待辦',
      ngTitle: '👋 歡迎使用梯控部署一體台',
      ngDesc: '第一次使用？先建立第一個現場專案，後續調研、選型、發貨與藍牙部署會自動關聯該專案，無需重複填寫。',
      ngCta: '+ 立即建立第一個專案',
      ngStep1Title: '1. 建立專案',
      ngStep1Desc: '填寫專案名稱、地址、電梯品牌、樓層數、轎頂電源與聯絡人，建立全流程檔案。',
      ngStep2Title: '2. 前置調研',
      ngStep2Desc: '補充現場網路、安裝空間、開門方式等勘測記錄，確認施工條件。',
      ngStep3Title: '3. 線束選型',
      ngStep3Desc: '拍照匹配按鈕連接器與針腳線序，送出選型報告，等待線束完成與工廠發貨。',
      ngStep4Title: '4. 藍牙部署',
      ngStep4Desc: '連線梯控模組自動綁定專案，錄入樓層標籤、逐層呼梯檢測並完成交付。',
      ngGuideLink: '先查看完整部署指引 →',
      btnCreateProjShort: '+ 建立專案',
      btnSwitchProj: '切換專案',
      apNoProjTitle: '尚未建立/選擇專案',
      apNoProjMeta: '點擊「+ 建立專案」錄入現場資訊，即可開始全流程跟進。',
      apBrandFloorLbl: '電梯品牌 / 樓層',
      apPowerLbl: '轎頂電源',
      apDeviceLbl: '已綁定設備',
      apDeployLbl: '部署進度 / 呼梯測試',
      apAddrMissing: '未填寫地址',
      apBrandMissing: '未填品牌',
      apContact: '聯絡人',
      apNotBound: '未綁定',
      apRecorded: '已錄',
      apCallTest: '呼梯',
      apActBle: '藍牙',
      unitFloor: '層',
      projEmptyNoProj: '暫無專案，點擊「+ 建立專案」開始',
      projEmptyLogin: '請先登入帳號查看您的專案',
      btnCurrent: '✓ 當前',
      btnSelect: '選中',
      loginHintAll: '輸入信箱或手機號碼即可登入，全站（調研 / 選型 / 藍牙部署）共用同一帳號與專案清單。',
      loginInputPh: '例如 name@company.com 或 13800138000',
      pickTitle: '選擇要操作的專案',
      pickHint: '目前帳號下有多個專案，請指定本次要使用的專案。',
      pickMultiHint: '目前帳號下有 {n} 個專案，請指定本次要使用的專案。',
      pickInvalidHint: '連結中指定的專案不存在或不屬於目前帳號，請重新選擇要使用的專案。',
      pickNoProj: '你還沒有任何專案。請先建立專案，再繼續使用前置調研、線束選型與藍牙部署。',
      pickOk: '確定使用該專案',
      pickNewProj: '+ 新增專案',
      pickAddrMissing: '未填寫地址'
    },
    'en': {
      navHome: 'Overview',
      navCreate: 'Create Project',
      navSurvey: 'Pre-Survey',
      navConnector: 'Harness Selector',
      navBle: 'BLE Deploy',
      navGuide: 'Deploy Guide',
      navAdmin: 'Admin Console',
      portalTitle: 'Elevator Deploy Suite',
      portalSub: 'Create Project · Pre-Survey · Harness · BLE Deploy · Guide',
      btnLogin: 'Sign In',
      btnSwitchAcct: 'Switch',
      btnLogout: 'Sign Out',
      notLoggedIn: 'Signed Out',
      onlineCloud: 'Cloud Synced',
      offlineLocal: 'Local Preview',
      themeDark: '🌙 Dark',
      themeLight: '☀️ Light',
      needLoginHome: 'Sign in with your email or phone to create projects and sync data across Create Project → Pre-Survey → Harness → BLE Deploy.',
      needLoginCreate: 'Click "Sign In" above to create a project and sync details across all workflow steps.',
      noProjWarn: 'No project selected yet. Please complete "1. Create Project" first with name, address, brand, floors, car-top power, and contact info.',
      goCreateProj: '+ Create Project',
      cardCreateTitle: '1. Create Project',
      cardCreateDesc: 'Enter project name, address, brand, floors, car-top power, and contact info to auto-fill later steps.',
      cardCreateBtn: 'Create Project →',
      cardSurveyTitle: '2. Pre-Survey',
      cardSurveyDesc: 'Capture deeper on-site details such as network signal, install space, and door configuration.',
      cardSurveyBtn: 'Open Survey →',
      cardConnTitle: '3. Harness Selector',
      cardConnDesc: 'Auto-fill contact & brand from the selected project, match connector pinout, and submit report.',
      cardConnBtn: 'Select Harness →',
      cardBleTitle: '4. BLE Deploy',
      cardBleDesc: 'Connect controller, bind device SN (shipped+ projects), sync floor top, enroll RFID, and run call tests.',
      cardBleBtn: 'Open BLE Tool →',
      myProjectsTitle: 'My Projects',
      btnNewProj: '+ New Project',
      thProjAddr: 'Project / Address',
      thBrandFloor: 'Brand / Floors',
      thStatus: 'Status',
      thDevice: 'Bound Device',
      thProgress: 'Progress',
      thAction: 'Actions',
      st_survey_pending: 'Survey Pending',
      st_survey_done: 'Survey Done',
      st_harness_pending: 'Harness Pending',
      st_harness_done: 'Harness Done',
      st_shipped: 'Shipped',
      st_ble_bound: 'Device Bound',
      st_deploying: 'Deploying',
      st_completed: 'Completed',
      pw_yes: 'Power Available',
      pw_no: 'No Power',
      pw_unknown: 'TBD',
      guideTitle: 'Deployment Guide',
      guideSub: 'Standardized on-site installation & commissioning checklist',
      guideCardTitle: 'Deployment & Acceptance Checklist',
      guideReset: 'Reset',
      admTitle: 'Master Admin Console',
      admSub: 'Customers · Projects · Harness Reports · Device Bindings',
      admBackHome: '← Portal Home',
      admGoConn: 'Harness & Brand Admin →',
      admLoginTitle: 'Admin Sign In',
      admLoginBtn: 'Sign In to Admin',
      admTabProjects: 'Projects & Bindings',
      admTabCustomers: 'Customers',
      admTabDevices: 'Bound Devices',
      admTabReports: 'Harness Reports',
      admTabFactory: 'Controller Stock · Factory Tests',
      admTabVisits: 'Visit Logs',
      admTabProgress: 'User Progress',
      admTabUsers: 'Admin Accounts (Super)',
      admBtnPwd: 'Change Password',
      admRefresh: '↻ Refresh',
      admSearchPh: 'Search project / customer / device / brand…',
      createTitle: '1. Create Project',
      createSub: 'Enter basic project info to auto-fill Pre-Survey, Harness, and BLE Deploy',
      createSave: '💾 Save Project',
      createSaveNext: 'Save & Pre-Survey →',
      backHome: '← Overview',
      surveyTitle: '2. Pre-Survey',
      surveySub: 'Collect deeper on-site technical details for the selected project (placeholder fields)',
      surveyCardTitle: 'On-Site Pre-Survey (Placeholder)',
      surveySave: '💾 Save Survey',
      surveySaveNext: 'Save & Select Harness →',
      lblLoginTitle: 'Sign In',
      lblLoginInput: 'Email or Phone',
      btnLoginSubmit: 'Sign In / Switch',
      btnCancel: 'Cancel',
      st_swapping: 'Swapping Unit',
      st_cancelled: 'Cancelled',
      loading: 'Loading…',
      stepCreate: 'Create Project',
      step_survey_done: 'Pre-Survey',
      step_harness_done: 'Harness Selector',
      step_shipped: 'Factory Shipment',
      step_ble_bound: 'First Bind',
      step_deploying: 'Deployment Test',
      step_completed: 'Completed',
      stepDone: '✓ Done',
      stepCurrent: 'In Progress',
      stepTodo: 'To Do',
      ngTitle: '👋 Welcome to Elevator Deploy Suite',
      ngDesc: 'First time here? Create your first site project. Surveys, harness selection, shipment, and BLE deployment will automatically link to it.',
      ngCta: '+ Create Your First Project',
      ngStep1Title: '1. Create Project',
      ngStep1Desc: 'Enter project name, address, elevator brand, floors, car-top power, and contact to build the full workflow record.',
      ngStep2Title: '2. Pre-Survey',
      ngStep2Desc: 'Record site network, installation space, door configuration, and other survey details.',
      ngStep3Title: '3. Harness Selector',
      ngStep3Desc: 'Match the button connector and pinout from photos, submit the report, and wait for harness & factory shipment.',
      ngStep4Title: '4. BLE Deployment',
      ngStep4Desc: 'Connect the controller to auto-bind the project, enroll floor RFID tags, run call tests, and complete delivery.',
      ngGuideLink: 'View full deployment guide →',
      btnCreateProjShort: '+ Create Project',
      btnSwitchProj: 'Switch Project',
      apNoProjTitle: 'No Project Created / Selected',
      apNoProjMeta: 'Click "+ Create Project" to enter site information and start the full workflow.',
      apBrandFloorLbl: 'Elevator Brand / Floors',
      apPowerLbl: 'Car-Top Power',
      apDeviceLbl: 'Bound Device',
      apDeployLbl: 'Deployment / Call Test',
      apAddrMissing: 'No address',
      apBrandMissing: 'No brand',
      apContact: 'Contact',
      apNotBound: 'Not Bound',
      apRecorded: 'Enrolled',
      apCallTest: 'Calls',
      apActBle: 'BLE',
      unitFloor: 'F',
      projEmptyNoProj: 'No projects yet. Click "+ Create Project" to start.',
      projEmptyLogin: 'Please sign in to view your projects',
      btnCurrent: '✓ Current',
      btnSelect: 'Select',
      loginHintAll: 'Sign in with your email or phone. All steps (survey / harness / BLE) share the same account and project list.',
      loginInputPh: 'e.g. name@company.com or 13800138000',
      pickTitle: 'Select Project',
      pickHint: 'You have multiple projects. Please choose the one to use.',
      pickMultiHint: 'You have {n} projects. Please choose the one to use.',
      pickInvalidHint: 'The project in the link does not exist or is not bound to this account. Please choose again.',
      pickNoProj: 'You have no projects yet. Please create a project before using survey, harness, and BLE deployment.',
      pickOk: 'Use This Project',
      pickNewProj: '+ New Project',
      pickAddrMissing: 'No address'
    }
  };

  function normalizeLang(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (!s) return 'zh-CN';
    if (s.indexOf('zh-tw') === 0 || s.indexOf('zh-hk') === 0 || s.indexOf('zh-mo') === 0 || s.indexOf('zh-hant') === 0) return 'zh-TW';
    if (s.indexOf('zh') === 0) return 'zh-CN';
    return 'en';
  }

  function detectLang() {
    try {
      var saved = localStorage.getItem(LS_KEY);
      if (saved) return normalizeLang(saved);
    } catch (e) {}
    var list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'zh-CN'];
    return normalizeLang(list[0]);
  }

  var currentLang = detectLang();

  function t(key) {
    var pack = DICT[currentLang] || DICT['zh-CN'];
    if (pack[key] !== undefined) return pack[key];
    return (DICT['zh-CN'][key] !== undefined) ? DICT['zh-CN'][key] : key;
  }

  function applyDom(root) {
    root = root || document;
    document.documentElement.lang = currentLang;
    root.querySelectorAll('[data-pi18n]').forEach(function (el) {
      el.textContent = t(el.dataset.pi18n);
    });
    root.querySelectorAll('[data-pi18n-ph]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.dataset.pi18nPh));
    });
    root.querySelectorAll('[data-lang-select]').forEach(function (sel) {
      if (!sel.options.length) {
        LANGS.forEach(function (l) {
          var o = document.createElement('option');
          o.value = l.code;
          o.textContent = l.label;
          sel.appendChild(o);
        });
      }
      sel.value = currentLang;
    });
  }

  function syncGlobals() {
    if (global.ElevatorPortal) {
      Object.keys(global.ElevatorPortal.STATUS_LABEL || {}).forEach(function (k) {
        global.ElevatorPortal.STATUS_LABEL[k] = t('st_' + k);
      });
      Object.keys(global.ElevatorPortal.POWER_LABEL || {}).forEach(function (k) {
        global.ElevatorPortal.POWER_LABEL[k] = t('pw_' + k);
      });
      (global.ElevatorPortal.STEP_ORDER || []).forEach(function (s) {
        s.label = t('step_' + s.key);
      });
    }
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
      btn.textContent = isDark ? t('themeLight') : t('themeDark');
    });
  }

  function setLang(code) {
    currentLang = normalizeLang(code);
    try {
      localStorage.setItem(LS_KEY, currentLang);
      // 同步蓝牙部署页语言偏好
      localStorage.setItem('elevatorBleLang', currentLang.indexOf('zh') === 0 ? 'zh' : 'en');
    } catch (e) {}
    applyDom(document);
    syncGlobals();
    if (typeof global.__onPortalLangChange === 'function') global.__onPortalLangChange(currentLang);
  }

  function mount() {
    applyDom(document);
    syncGlobals();
    document.addEventListener('change', function (e) {
      var sel = e.target.closest && e.target.closest('[data-lang-select]');
      if (!sel) return;
      setLang(sel.value);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  global.addEventListener('storage', function (e) {
    if (e.key === LS_KEY && e.newValue) {
      currentLang = normalizeLang(e.newValue);
      applyDom(document);
      if (typeof global.__onPortalLangChange === 'function') global.__onPortalLangChange(currentLang);
    }
  });

  global.ElevatorI18nPortal = {
    LANGS: LANGS,
    getLang: function () { return currentLang; },
    setLang: setLang,
    t: t,
    applyDom: applyDom
  };
})(window);
