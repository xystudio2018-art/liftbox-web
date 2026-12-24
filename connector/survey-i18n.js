/* 现场勘测指南 — 多语言字幕与界面字典（支持浏览器语言自动识别 + 手动切换）
 * 覆盖全球常见 12 种语言，后续可扩展为全站 i18n 底座。
 */
const SURVEY_LANGS = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'en',    label: 'English' },
  { code: 'ja',    label: '日本語' },
  { code: 'ko',    label: '한국어' },
  { code: 'es',    label: 'Español' },
  { code: 'fr',    label: 'Français' },
  { code: 'de',    label: 'Deutsch' },
  { code: 'pt',    label: 'Português' },
  { code: 'ru',    label: 'Русский' },
  { code: 'ar',    label: 'العربية', rtl: true },
  { code: 'vi',    label: 'Tiếng Việt' }
];

const SURVEY_I18N = {
  'zh-CN': {
    navSurvey: '勘测指南',
    badge: 'STEP 0 · 现场勘测指引',
    title: '选型前现场勘测指南',
    lead: '开始匹配线束前，请先按以下步骤完成电梯按钮连接器与开关信号引脚的现场勘测。',
    langLabel: '字幕语言',
    warnTitle: '安全操作警示：仅限专业电梯维保人员操作',
    warnBody: '本勘测涉及打开电梯轿厢操纵盘（COP）及带电/低压信号端检查，必须由具备资质的专业电梯维保人员按照现场安全规范执行，严禁非专业人员擅自拆装电梯部件。',
    toolsTitle: '勘测前请准备以下工具',
    tool1Title: '数字万用表',
    tool1Desc: '需支持蜂鸣通断 / 二极管档位',
    tool2Title: '手机或相机',
    tool2Desc: '用于清晰拍摄线色顺序与连接器外形',
    tool3Title: 'COP 钥匙 / 螺丝刀',
    tool3Desc: '用于安全开启轿厢操纵盘面板',
    tool4Title: '记录便签 / 笔',
    tool4Desc: '记录按钮开关信号对应的两个引脚编号',
    btnStartAnim: '开始观看 3D 勘测指南',
    btnSkip: '我已了解测试方法，直接选型 →',
    btnToWizard: '勘测完成，进入选型向导 →',
    btnBackPrep: '← 返回安全与工具提示',
    btnPlay: '播放',
    btnPause: '暂停',
    btnPrev: '上一步',
    btnNext: '下一步',
    btnReplay: '重播',
    btnResetCam: '重置视角',
    btnSoundOn: '蜂鸣声：开',
    btnSoundOff: '蜂鸣声：关',
    dragHint: '左键拖动旋转视角 · 滚轮缩放 · 右键平移 · 点击下方步骤可快速跳转',
    calloutDoor: '电梯门打开',
    calloutCOP: '轿厢 COP 面板',
    calloutBtn: '楼层按钮模块',
    calloutConn: '4P 连接器 & 线束',
    calloutLatch: '锁扣朝上 · 左起为 1 号脚',
    calloutCam: '连拍2张：线束端 + 按钮端',
    calloutHeader: '按钮端 4P 针座（拍第2张）',
    calloutDial: '蜂鸣 / 二极管档',
    calloutMeter: '通断蜂鸣检测',
    calloutPress: '① 先按住按钮',
    insetTitle: '正面视角 · 按钮按住中',
    insetSub: '触点闭合保持导通',
    calloutSig: '② 蜂鸣！开关信号引脚',
    steps: [
      {
        short: '进入电梯',
        title: '1. 将电梯停靠后，进入电梯',
        sub: '将电梯停靠至本层并确保安全，待电梯门打开后进入轿厢，来到 COP 面板前。'
      },
      {
        short: '打开 COP',
        title: '2. 打开轿厢 COP 面板',
        sub: '确认安全检修状态，用钥匙打开轿厢操纵盘（COP），露出背面接线。'
      },
      {
        short: '拔下线束',
        title: '3. 在背面拔下一个按钮线束',
        sub: '捏住目标楼层按钮的插头卡扣轻轻拔下，勿拉扯导线。'
      },
      {
        short: '连拍 2 张',
        title: '4. 拍照记录线束端与按钮端（2 张）',
        sub: '先后拍清：① 拔下的胶壳与线色；② 按钮端针座（锁扣面朝上、线端朝下，左起为 1 号脚）。'
      },
      {
        short: '调蜂鸣档',
        title: '5. 万用表调至蜂鸣 / 二极管档',
        sub: '旋钮拨至蜂鸣通断/二极管档（🔊），短接表笔确认发声正常。'
      },
      {
        short: '按住测引脚',
        title: '6. 按住按钮，测出蜂鸣的两个引脚',
        sub: '先按住楼层按钮不放，再逐对测插针；会蜂鸣的两脚即开关信号脚，请记录！'
      }
    ]
  },
  'zh-TW': {
    navSurvey: '勘測指南',
    badge: 'STEP 0 · 現場勘測指引',
    title: '選型前現場勘測指南',
    lead: '開始匹配線束前，請先依下列步驟完成電梯按鈕連接器與開關信號引腳的現場勘測。',
    langLabel: '字幕語言',
    warnTitle: '安全操作警示：僅限專業電梯維保人員操作',
    warnBody: '本勘測涉及開啟電梯車廂操作盤（COP）與線束檢查，必須由具備資質的專業電梯維保人員依現場安全規範執行，嚴禁非專業人員擅自拆裝。',
    toolsTitle: '勘測前請準備以下工具',
    tool1Title: '數位萬用表',
    tool1Desc: '需支援蜂鳴導通 / 二極體檔位',
    tool2Title: '手機或相機',
    tool2Desc: '用於清晰拍攝線色順序與連接器外觀',
    tool3Title: 'COP 鑰匙 / 螺絲起子',
    tool3Desc: '用於安全開啟車廂操作盤面板',
    tool4Title: '紀錄便條 / 筆',
    tool4Desc: '記錄按鈕開關信號對應的兩個引腳編號',
    btnStartAnim: '開始觀看 3D 勘測指南',
    btnSkip: '我已了解測試方法，直接選型 →',
    btnToWizard: '勘測完成，進入選型精靈 →',
    btnBackPrep: '← 返回安全與工具提示',
    btnPlay: '播放',
    btnPause: '暫停',
    btnPrev: '上一步',
    btnNext: '下一步',
    btnReplay: '重播',
    btnResetCam: '重設視角',
    btnSoundOn: '蜂鳴聲：開',
    btnSoundOff: '蜂鳴聲：關',
    dragHint: '左鍵拖曳旋轉視角 · 滾輪縮放 · 右鍵平移 · 點擊下方步驟可快速跳轉',
    calloutDoor: '電梯門開啟',
    calloutCOP: '車廂 COP 面板',
    calloutBtn: '樓層按鈕模組',
    calloutConn: '4P 連接器 & 線束',
    calloutLatch: '鎖扣朝上 · 左起為 1 號腳',
    calloutCam: '連拍2張：線束端 + 按鈕端',
    calloutHeader: '按鈕端 4P 針座（拍第2張）',
    calloutDial: '蜂鳴 / 二極體檔',
    calloutMeter: '導通蜂鳴檢測',
    calloutPress: '① 先按住按鈕',
    insetTitle: '正面視角 · 按鈕按住中',
    insetSub: '接點閉合保持導通',
    calloutSig: '② 蜂鳴！開關信號引腳',
    steps: [
      {
        short: '進入電梯',
        title: '1. 將電梯停靠後，進入電梯',
        sub: '將電梯停靠至本層並確認安全，待電梯門開啟後進入車廂，來到 COP 面板前。'
      },
      {
        short: '開啟 COP',
        title: '2. 打開車廂 COP 面板',
        sub: '確認安全檢修狀態，用鑰匙打開操作盤（COP），露出背面接線。'
      },
      {
        short: '拔下線束',
        title: '3. 在背面拔下一個按鈕線束',
        sub: '壓住目標樓層按鈕的插頭卡扣輕輕拔下，勿拉扯導線。'
      },
      {
        short: '連拍 2 張',
        title: '4. 拍照記錄線束端與按鈕端（2 張）',
        sub: '先後拍清：① 拔下的膠殼與線色；② 按鈕端針座（鎖扣面朝上、線端朝下，左起為 1 號腳）。'
      },
      {
        short: '調蜂鳴檔',
        title: '5. 萬用表切至蜂鳴 / 二極體檔',
        sub: '旋鈕轉至蜂鳴導通/二極體檔（🔊），短接表筆確認發聲正常。'
      },
      {
        short: '按住測引腳',
        title: '6. 按住按鈕，測出蜂鳴的兩個引腳',
        sub: '先按住樓層按鈕不放，再逐對測插針；會蜂鳴的兩腳即開關信號腳，請記錄！'
      }
    ]
  },
  'en': {
    navSurvey: 'Site Survey',
    badge: 'STEP 0 · FIELD SURVEY GUIDE',
    title: 'Pre-Selection Field Survey Guide',
    lead: 'Before matching a harness, follow these steps on-site to inspect the elevator button connector and locate the switch signal pins.',
    langLabel: 'Subtitle',
    warnTitle: 'Safety Notice: Qualified Elevator Technicians Only',
    warnBody: 'This inspection requires opening the Car Operating Panel (COP) and probing low-voltage button circuits. It must be performed exclusively by certified elevator maintenance personnel following local safety procedures.',
    toolsTitle: 'Required Tools Before Starting',
    tool1Title: 'Digital Multimeter',
    tool1Desc: 'With Continuity / Diode Buzzer mode',
    tool2Title: 'Phone or Camera',
    tool2Desc: 'Capture clear photos of wire colors & connector shape',
    tool3Title: 'COP Key / Screwdriver',
    tool3Desc: 'For unlocking & opening the COP front panel',
    tool4Title: 'Pen & Notes',
    tool4Desc: 'Record the two switch signal pin numbers',
    btnStartAnim: 'Start 3D Survey Animation',
    btnSkip: 'I know the test method, continue →',
    btnToWizard: 'Survey Done, Start Selection →',
    btnBackPrep: '← Back to Safety & Tools',
    btnPlay: 'Play',
    btnPause: 'Pause',
    btnPrev: 'Prev',
    btnNext: 'Next',
    btnReplay: 'Replay',
    btnResetCam: 'Reset View',
    btnSoundOn: 'Beep: On',
    btnSoundOff: 'Beep: Off',
    dragHint: 'Drag to orbit · Scroll to zoom · Right-drag to pan · Click any step below to jump',
    calloutDoor: 'Elevator Doors Open',
    calloutCOP: 'Car COP Panel',
    calloutBtn: 'Floor Button Module',
    calloutConn: 'Connector & Harness',
    calloutLatch: 'Latch up · Leftmost is Pin 1',
    calloutCam: '2 Photos: Harness + Button Header',
    calloutHeader: 'Button 4P Header (Shot 2)',
    calloutDial: 'Continuity / Diode Mode',
    calloutMeter: 'Buzzer Continuity Test',
    calloutPress: '① Hold Button Pressed',
    insetTitle: 'Front View · Button Held',
    insetSub: 'Switch contact closed',
    calloutSig: '② BEEP! Switch Signal Pins',
    steps: [
      {
        short: 'Enter Elevator',
        title: '1. Park & Enter the Elevator',
        sub: 'Park the elevator safely, wait for the doors to open, and step up to the COP panel.'
      },
      {
        short: 'Open COP',
        title: '2. Open the COP Panel',
        sub: 'In safe mode, unlock and swing open the COP panel to expose rear wiring.'
      },
      {
        short: 'Unplug Harness',
        title: '3. Unplug One Button Harness',
        sub: 'Press the latch behind one button and unplug the harness without pulling wires.'
      },
      {
        short: 'Take 2 Photos',
        title: '4. Photo Harness & Button Header (2 Shots)',
        sub: 'Capture plug & header: latch facing you, wires down, leftmost pin is #1.'
      },
      {
        short: 'Buzzer Mode',
        title: '5. Set Multimeter to Continuity / Diode',
        sub: 'Turn dial to buzzer/diode (🔊). Touch probes together to confirm beep.'
      },
      {
        short: 'Hold & Probe',
        title: '6. Hold Button, Find 2 Beeping Pins',
        sub: 'Hold the button down first, then probe pairs. Record the two beeping signal pins!'
      }
    ]
  },
  'ja': {
    navSurvey: '現地調査ガイド',
    badge: 'STEP 0 · 現地調査手順',
    title: '選定前の現地調査ガイド',
    lead: 'ハーネス選定の前に、以下の手順でエレベーターボタンのコネクタ形状と信号ピンを確認してください。',
    langLabel: '字幕言語',
    warnTitle: '安全上の警告：必ず専門の保守技術者が作業してください',
    warnBody: '本作業はかご内操作盤（COP）を開放して行うため、資格を有する専門のエレベーター保守技術者が安全手順に従って実施してください。',
    toolsTitle: '作業前に準備する工具',
    tool1Title: 'デジタルテスター',
    tool1Desc: '導通ブザー / ダイオード測定機能付き',
    tool2Title: 'スマホ・カメラ',
    tool2Desc: '配線色順とコネクタ形状の記録撮影用',
    tool3Title: 'COP キー / ドライバー',
    tool3Desc: 'かご内操作盤パネルの解錠・開放用',
    tool4Title: 'メモ・ペン',
    tool4Desc: '接点信号となる2本のピン番号を記録',
    btnStartAnim: '3D 調査アニメを再生',
    btnSkip: '測定方法は理解済み・選定へ進む →',
    btnToWizard: '確認完了、選定を開始 →',
    btnBackPrep: '← 安全・工具確認へ戻る',
    btnPlay: '再生',
    btnPause: '一時停止',
    btnPrev: '前へ',
    btnNext: '次へ',
    btnReplay: '最初から',
    btnResetCam: '視点リセット',
    btnSoundOn: 'ブザー音：オン',
    btnSoundOff: 'ブザー音：オフ',
    dragHint: '左ドラッグで回転 · ホイールで拡大縮小 · 右ドラッグで移動 · 下のステップで切替',
    calloutDoor: 'エレベーター扉が開く',
    calloutCOP: 'かご内 COP パネル',
    calloutBtn: '階床ボタン部',
    calloutConn: 'コネクタ & ハーネス',
    calloutLatch: 'ロック上向き・左端が1番',
    calloutCam: '2枚撮影：ハーネス側＋ボタン側',
    calloutHeader: 'ボタン側 4P ピンヘッダ（2枚目）',
    calloutDial: '導通ブザー / ダイオード',
    calloutMeter: '導通ブザー確認',
    calloutPress: '① 先にボタンを長押し',
    insetTitle: '正面図・ボタン押下中',
    insetSub: '接点閉・導通保持',
    calloutSig: '② ピッ！信号ピン×2',
    steps: [
      {
        short: 'かご内に入る',
        title: '1. 停止させてエレベーターに乗る',
        sub: '安全に停止させ、扉が開いたら中へ入り COP パネルの前に立ちます。'
      },
      {
        short: 'COP を開く',
        title: '2. COP パネルを開く',
        sub: '点検等の安全な状態で操作盤（COP）を開け、背面配線を出します。'
      },
      {
        short: 'ハーネス抜去',
        title: '3. 背面でボタンのハーネスを1本外す',
        sub: '爪を押さえてコネクタを静かに抜き、電線は引っぱらないでください。'
      },
      {
        short: '2枚撮影',
        title: '4. ハーネス側とボタン側を撮影（2枚）',
        sub: '① ハーネス側 ② ボタン側を撮影（ロック面を自分側・電線下向き、左端が1番ピン）。'
      },
      {
        short: '導通レンジ',
        title: '5. テスターを導通ブザー / ダイオードへ',
        sub: 'ダイヤルを（🔊）に合わせ、テスト棒を短絡してブザーを確認します。'
      },
      {
        short: '押して測定',
        title: '6. ボタンを押したまま鳴る2ピンを記録',
        sub: '先にボタンを保持し、ピン対を測定。ブザーが鳴る2本が信号ピンです！'
      }
    ]
  },
  'ko': {
    navSurvey: '현장 점검 가이드',
    badge: 'STEP 0 · 현장 점검 안내',
    title: '하네스 선정 전 현장 점검 가이드',
    lead: '선정을 시작하기 전에 아래 순서대로 엘리베이터 버튼 커넥터와 스위치 신호 핀을 확인하세요.',
    langLabel: '자막 언어',
    warnTitle: '안전 경고: 전문 승강기 유지보수 기사만 작업하세요',
    warnBody: '이 점검은 엘리베이터 카 내 운전반(COP)을 열고 배선을 확인하는 작업이므로 반드시 자격을 갖춘 전문 유지보수 인력이 안전 수칙에 따라 수행해야 합니다.',
    toolsTitle: '점검 전 준비 공구',
    tool1Title: '디지털 멀티미터',
    tool1Desc: '부저(도통) / 다이오드 측정 모드 지원',
    tool2Title: '스마트폰 / 카메라',
    tool2Desc: '배선 색상 순서와 커넥터 외형 촬영용',
    tool3Title: 'COP 키 / 드라이버',
    tool3Desc: '카 내 운전반 패널 개방용',
    tool4Title: '메모지 / 펜',
    tool4Desc: '스위치 신호 핀 2개 번호 기록',
    btnStartAnim: '3D 점검 애니메이션 시작',
    btnSkip: '테스트 방법 숙지함, 계속 진행 →',
    btnToWizard: '점검 완료, 선정 시작 →',
    btnBackPrep: '← 안전 및 공구 안내로',
    btnPlay: '재생',
    btnPause: '일시정지',
    btnPrev: '이전',
    btnNext: '다음',
    btnReplay: '다시 재생',
    btnResetCam: '시점 초기화',
    btnSoundOn: '부저음: 켜짐',
    btnSoundOff: '부저음: 꺼짐',
    dragHint: '좌클릭 드래그 회전 · 휠 확대/축소 · 우클릭 이동 · 아래 단계를 눌러 이동',
    calloutDoor: '엘리베이터 문 열림',
    calloutCOP: '카 내 COP 패널',
    calloutBtn: '층 버튼 모듈',
    calloutConn: '커넥터 & 하네스',
    calloutLatch: '잠금부 위쪽 · 왼쪽이 1번',
    calloutCam: '2장 촬영: 하네스 + 버튼 측',
    calloutHeader: '버튼 측 4P 헤더 (2번째)',
    calloutDial: '부저 / 다이오드 모드',
    calloutMeter: '도통 부저 테스트',
    calloutPress: '① 버튼 먼저 누르기',
    insetTitle: '정면 보기 · 버튼 누름 유지',
    insetSub: '접점 닫힘 (도통 대기)',
    calloutSig: '② 삐-! 스위치 신호 핀',
    steps: [
      {
        short: '엘리베이터 진입',
        title: '1. 정차 후 엘리베이터 진입',
        sub: '안전하게 정차시키고 문이 열리면 안으로 들어가 COP 패널 앞에 섭니다.'
      },
      {
        short: 'COP 열기',
        title: '2. COP 패널 열기',
        sub: '안전 점검 상태에서 운전반(COP)을 열어 뒷면 배선을 확인합니다.'
      },
      {
        short: '하네스 분리',
        title: '3. 뒷면에서 버튼 하네스 1개 분리',
        sub: '걸쇠를 눌러 커넥터를 분리하세요(전선을 당기지 마세요).'
      },
      {
        short: '2장 촬영',
        title: '4. 하네스 및 버튼 측 촬영 (2장)',
        sub: '① 플러그 ② 버튼 헤더 촬영(잠금면이 위·앞, 전선 아래 방향, 왼쪽 첫 핀이 1번).'
      },
      {
        short: '부저 모드',
        title: '5. 멀티미터 부저 / 다이오드 설정',
        sub: '다이얼을 (🔊)에 놓고 리드봉을 맞대어 부저음을 확인하세요.'
      },
      {
        short: '누르고 측정',
        title: '6. 버튼을 누른 채 울리는 2핀 기록',
        sub: '버튼을 먼저 누른 채 핀 조합을 측정해 울리는 2개 신호 핀을 기록하세요!'
      }
    ]
  },
  'es': {
    navSurvey: 'Guía de Inspección',
    badge: 'PASO 0 · INSPECCIÓN EN SITIO',
    title: 'Guía de Inspección Previa a la Selección',
    lead: 'Antes de seleccionar el arnés, siga estos pasos en sitio para identificar el conector y los pines de señal del botón.',
    langLabel: 'Subtítulos',
    warnTitle: 'Aviso de Seguridad: Solo Personal Técnico Calificado',
    warnBody: 'Esta inspección requiere abrir el panel de operación de cabina (COP). Debe ser realizada únicamente por técnicos de mantenimiento de ascensores certificados siguiendo las normas de seguridad.',
    toolsTitle: 'Herramientas Necesarias',
    tool1Title: 'Multímetro Digital',
    tool1Desc: 'Con modo Continuidad / Diodo (zumbador)',
    tool2Title: 'Teléfono o Cámara',
    tool2Desc: 'Para fotografiar colores de cables y conector',
    tool3Title: 'Llave COP / Destornillador',
    tool3Desc: 'Para abrir el panel frontal del COP',
    tool4Title: 'Notas / Bolígrafo',
    tool4Desc: 'Anotar los dos pines de señal del interruptor',
    btnStartAnim: 'Iniciar Animación 3D',
    btnSkip: 'Ya conozco el método, continuar →',
    btnToWizard: 'Listo, Iniciar Selección →',
    btnBackPrep: '← Volver a Seguridad',
    btnPlay: 'Reproducir',
    btnPause: 'Pausa',
    btnPrev: 'Anterior',
    btnNext: 'Siguiente',
    btnReplay: 'Repetir',
    btnResetCam: 'Restablecer Vista',
    btnSoundOn: 'Pitido: Sí',
    btnSoundOff: 'Pitido: No',
    dragHint: 'Arrastra para rotar · Rueda para zoom · Clic derecho mover · Haz clic en un paso',
    calloutDoor: 'Puertas abiertas',
    calloutCOP: 'Panel COP de Cabina',
    calloutBtn: 'Módulo de Botón',
    calloutConn: 'Conector y Arnés',
    calloutLatch: 'Seguro arriba · Izq. es Pin 1',
    calloutCam: '2 Fotos: Arnés + Conector Botón',
    calloutHeader: 'Cabezal 4P del Botón (Foto 2)',
    calloutDial: 'Modo Continuidad / Diodo',
    calloutMeter: 'Prueba de Zumbador',
    calloutPress: '① Mantener Pulsado',
    insetTitle: 'Vista Frontal · Pulsado',
    insetSub: 'Contacto cerrado',
    calloutSig: '② ¡PIP! Pines de Señal',
    steps: [
      {
        short: 'Entrar',
        title: '1. Detener y entrar al ascensor',
        sub: 'Detenga el ascensor de forma segura, entre y sitúese frente al panel COP.'
      },
      {
        short: 'Abrir COP',
        title: '2. Abrir el panel COP',
        sub: 'En modo seguro, abra el panel COP para acceder al cableado trasero.'
      },
      {
        short: 'Desconectar',
        title: '3. Retirar el arnés de un botón',
        sub: 'Presione el seguro y saque el conector sin tirar de los cables.'
      },
      {
        short: '2 Fotos',
        title: '4. Fotografiar arnés y cabezal (2 fotos)',
        sub: '(1) Enchufe desconectado y colores; (2) cabezal de pines del botón (1–4).'
      },
      {
        short: 'Modo pitido',
        title: '5. Multímetro en Continuidad / Diodo',
        sub: 'Gire a (🔊) y toque las puntas para confirmar el pitido.'
      },
      {
        short: 'Pulsar y medir',
        title: '6. Mantener pulsado y hallar 2 pines',
        sub: 'Pulse el botón primero y pruebe pares; anote los 2 pines que pitan.'
      }
    ]
  },
  'fr': {
    navSurvey: 'Guide de Repérage',
    badge: 'ÉTAPE 0 · REPÉRAGE SUR SITE',
    title: 'Guide de Repérage Avant Sélection',
    lead: 'Avant de choisir votre faisceau, suivez ces étapes pour identifier le connecteur du bouton et ses deux broches de signal.',
    langLabel: 'Sous-titres',
    warnTitle: 'Consigne de Sécurité : Techniciens Qualifiés Uniquement',
    warnBody: 'Cette opération implique l’ouverture du panneau de commande en cabine (COP). Elle doit impérativement être effectuée par un technicien ascensoriste qualifié conformément aux règles de sécurité.',
    toolsTitle: 'Outils Requis Avant de Commencer',
    tool1Title: 'Multimètre Numérique',
    tool1Desc: 'Avec mode Continuité / Diode (bip sonore)',
    tool2Title: 'Téléphone ou Appareil Photo',
    tool2Desc: 'Pour photographier les couleurs de fils et le connecteur',
    tool3Title: 'Clé COP / Tournevis',
    tool3Desc: 'Pour ouvrir la façade du panneau COP',
    tool4Title: 'Carnet / Stylo',
    tool4Desc: 'Noter les deux broches du contact de bouton',
    btnStartAnim: 'Lancer l’Animation 3D',
    btnSkip: 'Je connais la méthode, continuer →',
    btnToWizard: 'Terminé, Passer à la Sélection →',
    btnBackPrep: '← Retour Sécurité & Outils',
    btnPlay: 'Lecture',
    btnPause: 'Pause',
    btnPrev: 'Précédent',
    btnNext: 'Suivant',
    btnReplay: 'Rejouer',
    btnResetCam: 'Réinitialiser Vue',
    btnSoundOn: 'Bip : Oui',
    btnSoundOff: 'Bip : Non',
    dragHint: 'Glisser pour pivoter · Molette pour zoomer · Clic droit déplacer · Cliquer une étape',
    calloutDoor: 'Portes ouvertes',
    calloutCOP: 'Panneau COP Cabine',
    calloutBtn: 'Module Bouton',
    calloutConn: 'Connecteur & Faisceau',
    calloutLatch: 'Loquet en haut · Gauche = Pin 1',
    calloutCam: '2 Photos : Faisceau + Embase',
    calloutHeader: 'Embase 4P du Bouton (Photo 2)',
    calloutDial: 'Mode Continuité / Diode',
    calloutMeter: 'Test Buzzer Continuité',
    calloutPress: '① Maintenir Appuyé',
    insetTitle: 'Vue Avant · Maintenu',
    insetSub: 'Contact fermé',
    calloutSig: '② BIP ! Broches Signal',
    steps: [
      {
        short: 'Entrer',
        title: '1. Arrêter et entrer dans l’ascenseur',
        sub: 'Arrêtez la cabine en sécurité, entrez et placez-vous devant le COP.'
      },
      {
        short: 'Ouvrir COP',
        title: '2. Ouvrir le panneau COP',
        sub: 'En mode inspection, ouvrez le panneau COP pour voir le câblage arrière.'
      },
      {
        short: 'Débrancher',
        title: '3. Débrancher le faisceau d’un bouton',
        sub: 'Pressez le loquet et retirez la fiche sans tirer sur les fils.'
      },
      {
        short: '2 Photos',
        title: '4. Photo faisceau et embase (2 photos)',
        sub: '(1) Fiche et couleurs des fils ; (2) embase mâle côté bouton (1–4).'
      },
      {
        short: 'Mode bip',
        title: '5. Multimètre en Continuité / Diode',
        sub: 'Réglez sur (🔊) et touchez les pointes pour tester le bip.'
      },
      {
        short: 'Appuyer/Tester',
        title: '6. Maintenir appuyé et noter 2 broches',
        sub: 'Appuyez d’abord sur le bouton, puis testez : notez les 2 broches qui bippent.'
      }
    ]
  },
  'de': {
    navSurvey: 'Inspektionsguide',
    badge: 'SCHRITT 0 · VOR-ORT-PRÜFUNG',
    title: 'Anleitung zur Vor-Ort-Erfassung',
    lead: 'Prüfen Sie vor der Kabelauswahl Steckerbauform und Schaltsignal-Pins des Aufzugstasters gemäß den folgenden Schritten.',
    langLabel: 'Untertitel',
    warnTitle: 'Sicherheitshinweis: Nur durch Fachpersonal für Aufzüge',
    warnBody: 'Für diese Prüfung muss das Kabinen-Tableau (COP) geöffnet werden. Arbeiten dürfen ausschließlich von qualifiziertem Aufzugs-Wartungspersonal nach Sicherheitsvorschrift ausgeführt werden.',
    toolsTitle: 'Benötigte Werkzeuge',
    tool1Title: 'Digitalmultimeter',
    tool1Desc: 'Mit Durchgangs- / Diodenprüfung (Piepser)',
    tool2Title: 'Smartphone / Kamera',
    tool2Desc: 'Für Fotos der Kabelfarben und Steckerform',
    tool3Title: 'COP-Schlüssel / Schraubendreher',
    tool3Desc: 'Zum Öffnen des Kabinentableaus',
    tool4Title: 'Stift & Notizen',
    tool4Desc: 'Notieren der beiden Signal-Pin-Nummern',
    btnStartAnim: '3D-Anleitung starten',
    btnSkip: 'Prüfmethode bekannt, weiter →',
    btnToWizard: 'Fertig, zur Auswahl →',
    btnBackPrep: '← Zurück zu Sicherheit & Werkzeug',
    btnPlay: 'Abspielen',
    btnPause: 'Pause',
    btnPrev: 'Zurück',
    btnNext: 'Weiter',
    btnReplay: 'Neu starten',
    btnResetCam: 'Ansicht zurücksetzen',
    btnSoundOn: 'Signalton: Ein',
    btnSoundOff: 'Signalton: Aus',
    dragHint: 'Ziehen zum Drehen · Scrollen für Zoom · Rechtsklick Verschieben · Schritt wählen',
    calloutDoor: 'Türen offen',
    calloutCOP: 'Kabinen-COP-Tableau',
    calloutBtn: 'Tastermodul',
    calloutConn: 'Stecker & Kabelbaum',
    calloutLatch: 'Rastnase oben · Links = Pin 1',
    calloutCam: '2 Fotos: Kabel + Tasterbuchse',
    calloutHeader: 'Taster-Stiftleiste 4P (Foto 2)',
    calloutDial: 'Durchgang / Dioden',
    calloutMeter: 'Durchgangsprüfung',
    calloutPress: '① Taster gedrückt halten',
    insetTitle: 'Vorderansicht · Gedrückt',
    insetSub: 'Kontakt geschlossen',
    calloutSig: '② PIEP! Signal-Pins',
    steps: [
      {
        short: 'Einsteigen',
        title: '1. Aufzug anhalten & einsteigen',
        sub: 'Kabine sicher anhalten, bei offenen Türen einsteigen und vor das COP treten.'
      },
      {
        short: 'COP öffnen',
        title: '2. COP-Tableau öffnen',
        sub: 'Im sicheren Betrieb das COP-Tableau öffnen, Rückseite freilegen.'
      },
      {
        short: 'Abziehen',
        title: '3. Einen Taster-Kabelbaum abziehen',
        sub: 'Rastnase drücken und Stecker lösen, nicht an den Adern ziehen.'
      },
      {
        short: '2 Fotos',
        title: '4. Stecker & Stiftleiste fotografieren',
        sub: '(1) Abgezogener Stecker & Farben; (2) Taster-Stiftleiste (1–4).'
      },
      {
        short: 'Durchgang',
        title: '5. Multimeter auf Durchgang / Diode',
        sub: 'Auf (🔊) stellen und Spitzen kurz berühren (Piep prüfen).'
      },
      {
        short: 'Drücken/Messen',
        title: '6. Gedrückt halten & 2 Signal-Pins',
        sub: 'Erst Taster halten, dann messen. Die 2 piependen Pins notieren!'
      }
    ]
  },
  'pt': {
    navSurvey: 'Guia de Inspeção',
    badge: 'PASSO 0 · INSPEÇÃO EM CAMPO',
    title: 'Guia de Inspeção Antes da Seleção',
    lead: 'Antes de escolher o chicote, siga estas etapas no local para registrar o conector e os pinos de sinal do botão.',
    langLabel: 'Legendas',
    warnTitle: 'Aviso de Segurança: Apenas Técnicos Qualificados',
    warnBody: 'Esta verificação envolve abrir o painel de operação da cabine (COP). Deve ser executada apenas por técnicos de manutenção de elevadores habilitados.',
    toolsTitle: 'Ferramentas Necessárias',
    tool1Title: 'Multímetro Digital',
    tool1Desc: 'Com modo Continuidade / Diodo (bip)',
    tool2Title: 'Celular ou Câmera',
    tool2Desc: 'Para fotografar cores dos fios e conector',
    tool3Title: 'Chave COP / Chave de Fenda',
    tool3Desc: 'Para abrir o painel frontal do COP',
    tool4Title: 'Caneta e Anotações',
    tool4Desc: 'Registrar os dois pinos do sinal de chave',
    btnStartAnim: 'Iniciar Animação 3D',
    btnSkip: 'Já conheço o método, continuar →',
    btnToWizard: 'Concluído, Selecionar →',
    btnBackPrep: '← Voltar para Segurança',
    btnPlay: 'Reproduzir',
    btnPause: 'Pausar',
    btnPrev: 'Anterior',
    btnNext: 'Próximo',
    btnReplay: 'Repetir',
    btnResetCam: 'Redefinir Vista',
    btnSoundOn: 'Bip: Ligado',
    btnSoundOff: 'Bip: Desligado',
    dragHint: 'Arraste para girar · Roda para zoom · Botão direito mover · Clique no passo',
    calloutDoor: 'Portas abertas',
    calloutCOP: 'Painel COP da Cabine',
    calloutBtn: 'Módulo do Botão',
    calloutConn: 'Conector e Chicote',
    calloutLatch: 'Trava acima · Esq. = Pino 1',
    calloutCam: '2 Fotos: Chicote + Conector Botão',
    calloutHeader: 'Conector 4P do Botão (Foto 2)',
    calloutDial: 'Continuidade / Diodo',
    calloutMeter: 'Teste de Bip',
    calloutPress: '① Segurar Botão',
    insetTitle: 'Vista Frontal · Segurando',
    insetSub: 'Contato fechado',
    calloutSig: '② BIP! Pinos de Sinal',
    steps: [
      {
        short: 'Entrar',
        title: '1. Parar e entrar no elevador',
        sub: 'Pare o elevador com segurança, entre e fique em frente ao painel COP.'
      },
      {
        short: 'Abrir COP',
        title: '2. Abrir o painel COP',
        sub: 'Em modo seguro, abra o COP para expor a fiação traseira.'
      },
      {
        short: 'Desconectar',
        title: '3. Soltar o chicote de um botão',
        sub: 'Aperte a trava e retire o plugue sem puxar os fios.'
      },
      {
        short: '2 Fotos',
        title: '4. Foto do chicote e do botão (2)',
        sub: '(1) Plugue e ordem de cores; (2) conector macho do botão (1–4).'
      },
      {
        short: 'Modo bip',
        title: '5. Multímetro em Continuidade / Diodo',
        sub: 'Gire para (🔊) e encoste as pontas para testar o bip.'
      },
      {
        short: 'Segurar/Medir',
        title: '6. Segurar botão e achar 2 pinos',
        sub: 'Segure o botão primeiro e meça; anote os 2 pinos que apitam!'
      }
    ]
  },
  'ru': {
    navSurvey: 'Осмотр на объекте',
    badge: 'ШАГ 0 · ИНСТРУКЦИЯ ПО ОСМОТРУ',
    title: 'Руководство по осмотру перед подбором',
    lead: 'Перед подбором жгута выполните следующие шаги на лифте, чтобы зафиксировать тип разъёма и сигнальные контакты кнопки.',
    langLabel: 'Язык субтитров',
    warnTitle: 'Предупреждение: только для квалифицированных электромехаников',
    warnBody: 'Осмотр требует открытия панели управления кабины (COP). Работы должны выполняться только аттестованным персоналом по обслуживанию лифтов с соблюдением техники безопасности.',
    toolsTitle: 'Необходимые инструменты',
    tool1Title: 'Цифровой мультиметр',
    tool1Desc: 'С режимом прозвонки / диодов (звуковой сигнал)',
    tool2Title: 'Смартфон или камера',
    tool2Desc: 'Для фотофиксации цветов проводов и разъёма',
    tool3Title: 'Ключ COP / отвёртка',
    tool3Desc: 'Для открытия панели приказного аппарата',
    tool4Title: 'Блокнот и ручка',
    tool4Desc: 'Записать номера двух контактов кнопки',
    btnStartAnim: 'Запустить 3D-инструкцию',
    btnSkip: 'Метод проверки знаком, далее →',
    btnToWizard: 'Готово, перейти к подбору →',
    btnBackPrep: '← Назад к инструментам',
    btnPlay: 'Пуск',
    btnPause: 'Пауза',
    btnPrev: 'Назад',
    btnNext: 'Далее',
    btnReplay: 'Сначала',
    btnResetCam: 'Сброс камеры',
    btnSoundOn: 'Звук: Вкл',
    btnSoundOff: 'Звук: Выкл',
    dragHint: 'ЛКМ — вращение · Колесо — масштаб · ПКМ — сдвиг · Нажмите на шаг ниже',
    calloutDoor: 'Двери открыты',
    calloutCOP: 'Панель COP кабины',
    calloutBtn: 'Модуль кнопки',
    calloutConn: 'Разъём и жгут',
    calloutLatch: 'Защёлка вверх · Слева = Пин 1',
    calloutCam: '2 фото: жгут + разъём кнопки',
    calloutHeader: 'Разъём 4P кнопки (фото 2)',
    calloutDial: 'Прозвонка / Диод',
    calloutMeter: 'Звуковая прозвонка',
    calloutPress: '① Удерживать кнопку',
    insetTitle: 'Вид спереди · Удерживается',
    insetSub: 'Контакт замкнут',
    calloutSig: '② ПИК! Сигнальные контакты',
    steps: [
      {
        short: 'Войти в лифт',
        title: '1. Остановить и войти в лифт',
        sub: 'Остановите кабину, дождитесь открытия дверей и подойдите к панели COP.'
      },
      {
        short: 'Открыть COP',
        title: '2. Открыть панель COP',
        sub: 'В режиме ревизии откройте панель COP для доступа к проводам.'
      },
      {
        short: 'Снять жгут',
        title: '3. Отключить жгут одной кнопки',
        sub: 'Нажмите защёлку и выньте фишку, не тяните за провода.'
      },
      {
        short: '2 фото',
        title: '4. Фото жгута и разъёма (2 шт.)',
        sub: '(1) Снятая фишка и цвета; (2) колодка контактов на кнопке (1–4).'
      },
      {
        short: 'Прозвонка',
        title: '5. Мультиметр: прозвонка / диод',
        sub: 'Включите (🔊) и замкните щупы для проверки сигнала.'
      },
      {
        short: 'Нажать и мерить',
        title: '6. Удерживая кнопку, найти 2 пина',
        sub: 'Зажмите кнопку и прозвоните пары; запишите 2 звенящих контакта!'
      }
    ]
  },
  'ar': {
    navSurvey: 'دليل الفحص',
    badge: 'الخطوة 0 · الفحص الميداني',
    title: 'دليل الفحص الميداني قبل الاختيار',
    lead: 'قبل مطابقة الضفيرة، اتبع الخطوات التالية في الموقع لفحص موصل زر المصعد وتحديد طرفي إشارة التبديل.',
    langLabel: 'لغة الترجمة',
    warnTitle: 'تنبيه سلامة: للفنيين المؤهلين لصيانة المصاعد فقط',
    warnBody: 'يتطلب هذا الفحص فتح لوحة تشغيل الكابينة (COP). يجب تنفيذه حصرياً من قِبل فني صيانة مصاعد معتمد وفق إجراءات السلامة المعتمدة.',
    toolsTitle: 'الأدوات المطلوبة قبل البدء',
    tool1Title: 'جهاز ملتيميتر رقمي',
    tool1Desc: 'يدعم وضع الجرس (الاستمرارية) / الدايود',
    tool2Title: 'هاتف أو كاميرا',
    tool2Desc: 'لتصوير ألوان الأسلاك وشكل الموصل بوضوح',
    tool3Title: 'مفتاح COP / مفك',
    tool3Desc: 'لفتح لوحة تشغيل الكابينة بأمان',
    tool4Title: 'قلم وملاحظات',
    tool4Desc: 'لتسجيل رقمي طرفي إشارة الزر',
    btnStartAnim: 'تشغيل العرض ثلاثي الأبعاد',
    btnSkip: 'أعرف طريقة الفحص، متابعة ←',
    btnToWizard: 'تم الفحص، ابدأ الاختيار ←',
    btnBackPrep: 'العودة لتنبيه السلامة والأدوات →',
    btnPlay: 'تشغيل',
    btnPause: 'إيقاف مؤقت',
    btnPrev: 'السابق',
    btnNext: 'التالي',
    btnReplay: 'إعادة',
    btnResetCam: 'إعادة ضبط المنظور',
    btnSoundOn: 'صوت الجرس: مفعل',
    btnSoundOff: 'صوت الجرس: متوقف',
    dragHint: 'اسحب للتدوير · مرر للتكبير · انقر باليمين للتحريك · اضغط على أي خطوة بالأسفل',
    calloutDoor: 'الأبواب مفتوحة',
    calloutCOP: 'لوحة COP بالكابينة',
    calloutBtn: 'وحدة زر الطابق',
    calloutConn: 'الموصل والأسلاك',
    calloutLatch: 'القفل للأعلى · اليسار = طرف 1',
    calloutCam: 'صورتان: الضفيرة + مقبس الزر',
    calloutHeader: 'رأس 4P بالزر (صورة 2)',
    calloutDial: 'وضع الجرس / الدايود',
    calloutMeter: 'فحص جرس الاستمرارية',
    calloutPress: '① اضغط مع الاستمرار',
    insetTitle: 'منظور أمامي · الزر مضغوط',
    insetSub: 'التلامس مغلق ومستمر',
    calloutSig: '② صفير! طرفا إشارة الزر',
    steps: [
      {
        short: 'دخول المصعد',
        title: '1. أوقف المصعد وادخل الكابينة',
        sub: 'أوقف المصعد بأمان، وادخل عند فتح الأبواب وتوجه أمام لوحة COP.'
      },
      {
        short: 'فتح COP',
        title: '2. افتح لوحة COP',
        sub: 'في وضع الفحص الآمن افتح لوحة COP لكشف الأسلاك الخلفية.'
      },
      {
        short: 'فصل الضفيرة',
        title: '3. افصل ضفيرة زر واحد',
        sub: 'اضغط القفل واسحب الموصل برفق دون شد الأسلاك.'
      },
      {
        short: 'صورتان',
        title: '4. صوّر الضفيرة ومقبس الزر (صورتان)',
        sub: '(1) القابس وألوان الأسلاك؛ (2) رأس الأطراف بالزر (1–4).'
      },
      {
        short: 'وضع الجرس',
        title: '5. اضبط الملتيميتر: الجرس / الدايود',
        sub: 'أدر القرص إلى (🔊) ولامس المجسين لاختبار الصفير.'
      },
      {
        short: 'اضغط ثم قِس',
        title: '6. اضغط الزر وحدد الطرفين',
        sub: 'اضغط الزر أولاً ثم قِس الأزواج؛ سجّل الطرفين اللذين يصدران صفيراً!'
      }
    ]
  },
  'vi': {
    navSurvey: 'Hướng dẫn khảo sát',
    badge: 'BƯỚC 0 · KHẢO SÁT HIỆN TRƯỜNG',
    title: 'Hướng dẫn khảo sát trước khi chọn dây',
    lead: 'Trước khi chọn dây chuyển đổi, hãy thực hiện các bước sau tại hiện trường để xác định đầu nối và 2 chân tín hiệu nút bấm.',
    langLabel: 'Ngôn ngữ phụ đề',
    warnTitle: 'Cảnh báo an toàn: Chỉ dành cho kỹ thuật viên bảo trì thang máy chuyên nghiệp',
    warnBody: 'Quy trình này yêu cầu mở bảng điều khiển cabin (COP) để kiểm tra dây. Chỉ kỹ thuật viên bảo trì thang máy có chuyên môn mới được thực hiện theo đúng quy chuẩn an toàn.',
    toolsTitle: 'Dụng cụ cần chuẩn bị trước',
    tool1Title: 'Đồng hồ vạn năng số',
    tool1Desc: 'Có thang đo thông mạch (còi) / Diode',
    tool2Title: 'Điện thoại / Máy ảnh',
    tool2Desc: 'Chụp rõ thứ tự màu dây và hình dáng đầu nối',
    tool3Title: 'Chìa khóa COP / Tua vít',
    tool3Desc: 'Để mở mặt bảng điều khiển cabin',
    tool4Title: 'Giấy bút ghi chú',
    tool4Desc: 'Ghi lại số thứ tự 2 chân tín hiệu công tắc',
    btnStartAnim: 'Xem hoạt ảnh 3D hướng dẫn',
    btnSkip: 'Đã nắm rõ cách đo, tiếp tục →',
    btnToWizard: 'Khảo sát xong, bắt đầu chọn →',
    btnBackPrep: '← Quay lại cảnh báo & dụng cụ',
    btnPlay: 'Phát',
    btnPause: 'Tạm dừng',
    btnPrev: 'Trước',
    btnNext: 'Tiếp',
    btnReplay: 'Phát lại',
    btnResetCam: 'Đặt lại góc nhìn',
    btnSoundOn: 'Tiếng bíp: Bật',
    btnSoundOff: 'Tiếng bíp: Tắt',
    dragHint: 'Kéo chuột trái để xoay · Cuộn để phóng to/thu nhỏ · Chuột phải để di chuyển',
    calloutDoor: 'Cửa thang đã mở',
    calloutCOP: 'Bảng điều khiển COP',
    calloutBtn: 'Cụm nút bấm tầng',
    calloutConn: 'Đầu nối & Bó dây',
    calloutLatch: 'Lẫy hướng lên · Trái = Chân 1',
    calloutCam: '2 ảnh: bó dây + đầu cắm nút',
    calloutHeader: 'Chân cắm 4P phía nút (ảnh 2)',
    calloutDial: 'Thang đo thông mạch / Diode',
    calloutMeter: 'Kiểm tra còi thông mạch',
    calloutPress: '① Nhấn giữ nút trước',
    insetTitle: 'Mặt trước · Đang giữ nút',
    insetSub: 'Tiếp điểm đã đóng',
    calloutSig: '② BÍP! 2 chân tín hiệu nút',
    steps: [
      {
        short: 'Vào thang',
        title: '1. Dừng thang và bước vào cabin',
        sub: 'Dừng thang an toàn, chờ cửa mở rồi bước vào đứng trước bảng COP.'
      },
      {
        short: 'Mở COP',
        title: '2. Mở bảng điều khiển COP',
        sub: 'Ở chế độ an toàn, mở mặt COP để lộ dây phía sau.'
      },
      {
        short: 'Rút giắc',
        title: '3. Rút bó dây một nút bấm',
        sub: 'Bấm lẫy khóa và rút giắc nhẹ nhàng, không kéo dây.'
      },
      {
        short: 'Chụp 2 ảnh',
        title: '4. Chụp bó dây & chân cắm (2 ảnh)',
        sub: '(1) Giắc vừa rút & màu dây; (2) hàng chân 4P phía nút (1–4).'
      },
      {
        short: 'Thang còi',
        title: '5. Vạn năng: thông mạch / Diode',
        sub: 'Xoay về (🔊) và chập que đo để thử tiếng bíp.'
      },
      {
        short: 'Giữ nút & đo',
        title: '6. Nhấn giữ nút, tìm 2 chân kêu bíp',
        sub: 'Giữ nút trước rồi đo từng cặp; ghi lại 2 chân tín hiệu!'
      }
    ]
  }
};

function detectBrowserSurveyLang() {
  try {
    const saved = localStorage.getItem('survey_lang');
    if (saved && SURVEY_I18N[saved]) return saved;
  } catch (e) {}
  const list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'en'];
  for (const raw of list) {
    if (!raw) continue;
    const norm = raw.trim();
    if (SURVEY_I18N[norm]) return norm;
    const lower = norm.toLowerCase();
    if (lower.startsWith('zh-tw') || lower.startsWith('zh-hk') || lower.startsWith('zh-mo') || lower.includes('hant')) return 'zh-TW';
    if (lower.startsWith('zh')) return 'zh-CN';
    const base = lower.split('-')[0];
    if (SURVEY_I18N[base]) return base;
  }
  return 'en';
}
