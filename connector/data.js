/* 梯控线束选型系统 — 数据层（已核对全部 14 张原厂图纸与《梯控发货说明》5.2–5.4）
 * P1 = 梯控板端统一接口 HC-PH-2x4Y-05（8P 双排，线序固定不可调）：
 *      P1-1(白) / P1-5(白) = 继电器 开关信号 1
 *      P1-2(黄) / P1-6(黄) = 继电器 开关信号 2
 *      P1-3(黑) / P1-7(黑) = 指示灯 电流检测 1（可接可不接）
 *      P1-4(红) / P1-8(红) = 指示灯 电流检测 2（可接可不接）
 * P2 = 插入电梯按钮连接器端；P3 = 接回原电梯按钮线束端（P2/P3 针脚序相同，一公一母）
 */

const UNIFIED = {
  model: 'HC-PH-2x4Y-05',
  desc: 'PH2.0 2×4 双排 8P 胶壳（梯控板端固定接口，线序不可调整）',
  pins: 8,
  p1Def: [
    { pin: 1, p3Pin: 5, color: '白', role: '开关信号 1（继电器）', group: 'signal' },
    { pin: 2, p3Pin: 6, color: '黄', role: '开关信号 2（继电器）', group: 'signal' },
    { pin: 3, p3Pin: 7, color: '黑', role: '直通参考线（内部直通，3线制可空）', group: 'led' },
    { pin: 4, p3Pin: 8, color: '红', role: 'LED 采样检测（内部串采样电阻，接灯任意一端）', group: 'led' }
  ]
};

const CONNECTORS = [
  { key:'KF4', code:'KF4', name:'2510-4P', pitch:'2.54 mm', pins:4, type:'公壳 + 母壳', brand:'不限品牌', series:'KF2510/2510', desc:'原 KF2510-4P，现名 2510-4P，常见于奥的斯等按钮，2.54mm 间距 4P。' },
  { key:'LG4', code:'LG4', name:'JAE/IL-4P-S3', pitch:'2.54 mm', pins:4, type:'胶壳 + 直针基座', brand:'JAE', series:'JAE IL', desc:'JAE IL 系列 4P（IL-4P-S3），带直针基座，多见于东芝、富士达、日立按钮。' },
  { key:'MX4', code:'MX4', name:'MX1.25-4P', pitch:'1.25 mm', pins:4, type:'公壳 + 母壳', brand:'不限品牌', series:'MX1.25', desc:'1.25mm 超小型 4P，用于空间紧凑的按钮板。' },
  { key:'PH4', code:'PH4', name:'PH2.0-4P', pitch:'2.0 mm', pins:4, type:'公壳 + 母壳', brand:'不限品牌', series:'PH2.0', desc:'PH2.0 间距 4P，标准线序 1:1 直连。' },
  { key:'SP4', code:'SP4', name:'5264-4P', pitch:'2.54 mm', pins:4, type:'胶壳 + 针座', brand:'不限品牌', series:'Molex 5264', desc:'Molex 5264 系列 4P（SP），有直连与交叉两种线序。' },
  { key:'XH3', code:'XH3', name:'XH2.54-3P', pitch:'2.54 mm', pins:3, type:'公壳 + 母壳', brand:'不限品牌', series:'XH2.54', desc:'XH 系列 3P，按钮端仅 3 根线（白/黄/红）。' },
  { key:'XH4', code:'XH4', name:'XH2.54-4P', pitch:'2.54 mm', pins:4, type:'公壳 + 母壳', brand:'不限品牌', series:'XH2.54', desc:'XH 系列 4P，有直连与交叉两种线序。' },
  { key:'ZH3', code:'ZH3', name:'ZH1.5-3P', pitch:'1.5 mm', pins:3, type:'公壳 + 母壳', brand:'不限品牌', series:'ZH1.5', desc:'ZH1.5 间距 3P，线序 1白 / 2红 / 3黄。' },
  { key:'ZH5', code:'ZH5', name:'ZH1.5-5P', pitch:'1.5 mm', pins:5, type:'公壳 + 母壳', brand:'不限品牌', series:'ZH1.5', desc:'ZH1.5 间距 5P，第 3 脚为空脚，1黄 / 2黑 / 4白 / 5红。' },
  { key:'EH', code:'EH2.54', name:'EH2.54-4P', pitch:'2.54 mm', pins:4, type:'公壳 + 直针座', brand:'不限品牌', series:'EH2.54', desc:'EH 系列 2.54mm 4P，标准直连线序。' },
  { key:'MX51146', code:'MX51146', name:'MX51146-4P', pitch:'1.5 mm', pins:4, type:'公壳 + 座', brand:'不限品牌', series:'Molex 51146', desc:'Molex 51146 系列 4P，线序 1白 / 2黑 / 3黄 / 4红。' }
];

/* 线束数据（已逐一核对 schematics/301.png–314.png 原厂图纸及《梯控发货说明》5.3 表）
 * colors: 按按钮端（P2/P3）针脚顺序 1..N 排列
 * map:    P1-1(白)/P1-2(黄)/P1-3(黑)/P1-4(红) -> P2 针脚号（P1-5..8 同序接 P3）
 * signalPins: 继电器开关信号所在针脚（1-based，对应 白/黄）
 * ledPins:    指示灯电流检测所在针脚（1-based，对应 黑/红，可选）
 */
const HARNESS = [
  { id:301, partNo:'Y000301', code:'KF4-G4', key:'KF4', colors:['空','黄','红','白'], map:{1:4,2:2,3:null,4:3}, signalPins:[2,4], ledPins:[3], wireSet:['白','黄','空','红'], pinRoles:['与Pin2短接(空)','公共端(开关)','电源(LED)','信号(开关)'], note:'奥的斯三线四针：第 1 脚及 P1-3/7（黑）为空，开关信号为 P2/P4（白/黄），灯为 P3（红）。' },
  { id:302, partNo:'Y000302', code:'KF4-H4', key:'KF4', colors:['白','黑','红','黄'], map:{1:1,2:4,3:2,4:3}, signalPins:[1,4], ledPins:[2,3], wireSet:['白','黄','黑','红'], pinRoles:['公阳端(开关)','常亮背光灯(LED)','电源(LED-)','信号(开关)'], note:'奥的斯四线四针：开关信号为 P1/P4（白/黄），灯信号为 P2/P3（黑/红）。' },
  { id:303, partNo:'Y000303', code:'LG4-D4', key:'LG4', colors:['红','黄','黑','白'], map:{1:4,2:2,3:3,4:1}, signalPins:[2,4], ledPins:[1,3], wireSet:['白','黄','黑','红'], pinRoles:['电源(LED+)','信号(开关)','电源(LED)','信号(开关)'], note:'JAE LGC 系列（日立实物确认）：开关信号为 P2/P4（黄/白），灯信号为 P1/P3（红/黑），注意直针基座方向。' },
  { id:304, partNo:'T000304', code:'MX4-B4', key:'MX4', colors:['黑','红','白','黄'], map:{1:3,2:4,3:1,4:2}, signalPins:[3,4], ledPins:[1,2], wireSet:['白','黄','黑','红'], pinRoles:['电源(LED)','电源(LED)','信号(开关)','信号(开关)'], note:'1.25mm 小间距（嘉通）：开关信号为 P3/P4（白/黄），灯信号为 P1/P2（黑/红），可用 28AWG。' },
  { id:305, partNo:'Y000305', code:'PH4-A4', key:'PH4', colors:['白','黄','黑','红'], map:{1:1,2:2,3:3,4:4}, signalPins:[1,2], ledPins:[3,4], wireSet:['白','黄','黑','红'], pinRoles:['信号(开关)','信号(开关)','电源(LED)','电源(LED)'], note:'PH2.0-4P 1:1 直连（最常见）：开关信号为 P1/P2（白/黄），灯信号为 P3/P4（黑/红）。' },
  { id:306, partNo:'Y000306', code:'SP4-A4', key:'SP4', colors:['白','黄','黑','红'], map:{1:1,2:2,3:3,4:4}, signalPins:[1,2], ledPins:[3,4], wireSet:['白','黄','黑','红'], pinRoles:['信号(开关)','信号(开关)','电源(LED)','电源(LED)'], note:'5264-4P A4 直连（蒂升/通力）：开关信号为 P1/P2（白/黄），灯信号为 P3/P4（黑/红）。' },
  { id:307, partNo:'Y000307', code:'SP4-B4', key:'SP4', colors:['红','黑','黄','白'], map:{1:4,2:3,3:2,4:1}, signalPins:[3,4], ledPins:[1,2], wireSet:['白','黄','黑','红'], pinRoles:['电源(LED)','电源(LED)','信号(开关)','信号(开关)'], note:'5264-4P B4 倒序（通力/蒂升）：开关信号为 P3/P4（黄/白），灯信号为 P1/P2（红/黑）。' },
  { id:308, partNo:'Y000308', code:'XH3-I3', key:'XH3', colors:['白','黄','红'], map:{1:1,2:2,3:null,4:3}, signalPins:[1,2], ledPins:[3], wireSet:['白','黄','空','红'], pinRoles:['共阴端(开关)','信号(开关)','电源(LED+)'], note:'迅达 3P 三线（P1-3/7 黑线为空）：开关信号为 P1/P2（白/黄），灯为 P3（红）。' },
  { id:309, partNo:'Y000309', code:'XH4-A4', key:'XH4', colors:['白','黄','黑','红'], map:{1:1,2:2,3:3,4:4}, signalPins:[1,2], ledPins:[3,4], wireSet:['白','黄','黑','红'], pinRoles:['信号(开关)','信号(开关)','电源(LED)','电源(LED)'], note:'XH2.54-4P A4 直连（康力/富士精工/三菱等）：开关信号为 P1/P2（白/黄），灯信号为 P3/P4（黑/红）。' },
  { id:310, partNo:'Y000310', code:'XH4-B4', key:'XH4', colors:['红','黑','黄','白'], map:{1:4,2:3,3:2,4:1}, signalPins:[3,4], ledPins:[1,2], wireSet:['白','黄','黑','红'], pinRoles:['电源(LED)','电源(LED)','信号(开关)','信号(开关)'], note:'XH2.54-4P B4 倒序（恒达富士等）：开关信号为 P3/P4（黄/白），灯信号为 P1/P2（红/黑）。' },
  { id:311, partNo:'Y000311', code:'ZH3-F3', key:'ZH3', colors:['白','红','黄'], map:{1:1,2:3,3:null,4:2}, signalPins:[1,3], ledPins:[2], wireSet:['白','黄','空','红'], pinRoles:['信号(开关)','电源(LED-)','共阳端(开关)'], note:'三菱 ZH1.5-3P（P1-3/7 黑线为空）：开关信号为 P1/P3（白/黄），灯为 P2（红）。' },
  { id:312, partNo:'Y000312', code:'ZH5-E5', key:'ZH5', colors:['黄','黑','空','白','红'], map:{1:4,2:1,3:2,4:5}, signalPins:[1,4], ledPins:[2,5], wireSet:['白','黄','黑','红'], pinRoles:['共阳端(开关)','常亮背光灯(LED)','悬空','信号(开关)','电源(LED-)'], note:'三菱菱云 ZH1.5-5P（第 3 脚悬空）：开关信号为 P1/P4（黄/白），灯信号为 P2/P5（黑/红）。' },
  { id:313, partNo:'Y000313', code:'EH2.54-B4', key:'EH', colors:['白','黄','黑','红'], map:{1:1,2:2,3:3,4:4}, signalPins:[1,2], ledPins:[3,4], wireSet:['白','黄','黑','红'], pinRoles:['信号(开关)','信号(开关)','电源(LED)','电源(LED)'], note:'西威 EH2.54-4P：图纸实物连线为 1白/2黄/3黑/4红（开关信号 P1/P2，灯 P3/P4，标题标注 B4 请留意核对）。' },
  { id:314, partNo:'T000314', code:'MX51146-C4', key:'MX51146', colors:['白','黑','黄','红'], map:{1:1,2:3,3:2,4:4}, signalPins:[1,3], ledPins:[2,4], wireSet:['白','黄','黑','红'], pinRoles:['信号(开关)','电源(LED)','信号(开关)','电源(LED)'], note:'奥立达 Molex 51146-4P：开关信号为 P1/P3（白/黄），灯信号为 P2/P4（黑/红），可用 28AWG。' }
];

const PDF_NAMES = {
  301:'301#线梯控转接（KF4-G4）.pdf', 302:'302#线梯控转接（KF4-H4）.pdf',
  303:'303#线梯控转接（LG4-D4）.pdf', 304:'304#线梯控转接（MX4-B4）.pdf',
  305:'305#线梯控转接（PH4-A4）.pdf', 306:'306#线梯控转接（SP4-A4）.pdf',
  307:'307#线梯控转接（SP4-B4）.pdf', 308:'308#线梯控转接（XH3-I3）.pdf',
  309:'309#线梯控转接（XH4-A4）.pdf', 310:'310#线梯控转接（XH4-B4）.pdf',
  311:'311#线梯控转接（ZH3-F3）.pdf', 312:'312#线梯控转接（ZH5-E5）.pdf',
  313:'313#线梯控转接（EH2.54-B4）20260304.pdf', 314:'314#线梯控转接（MX51146-C4）.pdf'
};
HARNESS.forEach(h => {
  h.pdf = PDF_NAMES[h.id];
  h.schematic = 'schematics/' + h.id + '.png';
});

const COLORS = {
  '白': { hex:'#f8fafc', border:'#cbd5e1', text:'#334155' },
  '黄': { hex:'#facc15', border:'#ca8a04', text:'#713f12' },
  '黑': { hex:'#1e293b', border:'#0f172a', text:'#e2e8f0' },
  '红': { hex:'#ef4444', border:'#b91c1c', text:'#ffffff' },
  '空': { hex:'#f1f5f9', border:'#e2e8f0', text:'#94a3b8' }
};

const COLOR_ORDER = ['白','黄','黑','红','空'];
/* 图纸与梯控板固定定义：白/黄 = 开关信号（继电器干接点）；红/黑 = 指示灯（电流检测，可选） */
const SIGNAL_COLORS = ['白','黄'];
const LED_COLORS = ['黑','红'];

/* 内置品牌配置（file:// 离线兜底，来源：梯控发货说明.docx） */
const BUILTIN_BRANDS = [{"id": "b_brand04", "name": "奥立达 AOLIDA", "enabled": true, "commonHarnesses": [314], "note": ""}, {"id": "b_brand10", "name": "德奥 DEAO", "enabled": true, "commonHarnesses": [305, 309], "note": ""}, {"id": "b_brand07", "name": "帝奥 DIAO", "enabled": true, "commonHarnesses": [305, 309], "note": ""}, {"id": "b_brand06", "name": "富士精工 FUJISEIKO", "enabled": true, "commonHarnesses": [309], "note": ""}, {"id": "b_brand08", "name": "广日 GUANGRI", "enabled": true, "commonHarnesses": [312], "note": "ZH1.5-4，暂未有实物线，线束暂以 312 近似"}, {"id": "b_brand11", "name": "恒达富士 HENGDA FUJI", "enabled": true, "commonHarnesses": [309, 310], "note": ""}, {"id": "b_hitachi", "name": "日立 HITACHI", "enabled": true, "commonHarnesses": [303], "note": "LGC2.5-4 直针基座，实物确认"}, {"id": "b_brand05", "name": "宏大 HOSTING", "enabled": true, "commonHarnesses": [309], "note": ""}, {"id": "b_brand02", "name": "嘉通 JIATONG", "enabled": true, "commonHarnesses": [304], "note": ""}, {"id": "b_kangli", "name": "康力 KANGLI", "enabled": true, "commonHarnesses": [309], "note": ""}, {"id": "b_kone", "name": "通力 KONE", "enabled": true, "commonHarnesses": [306, 307], "note": "5264-4（Spox 5264），线序 A4/B4 均见"}, {"id": "b_mitsubishi", "name": "三菱 MITSUBISHI", "enabled": true, "commonHarnesses": [309, 311, 312], "note": "常见 ZH1.5-3 / ZH1.5-5；XH2.54-4 也常见"}, {"id": "b_otis", "name": "奥的斯 OTIS", "enabled": true, "commonHarnesses": [301, 302], "note": "KF2510-4 接口，线序可能是 G4 或 H4，需实际测量或观察接了几根线确定"}, {"id": "b_schindler", "name": "迅达 SCHINDLER", "enabled": true, "commonHarnesses": [308], "note": ""}, {"id": "b_brand01", "name": "嘉捷 SJEC", "enabled": true, "commonHarnesses": [305, 309], "note": ""}, {"id": "b_thyssenkrupp", "name": "蒂升 TKE (原蒂森)", "enabled": true, "commonHarnesses": [306, 307, 309], "note": "原蒂森克虏伯电梯，现已更名为蒂升电梯（TK Elevator / TKE）；常见线束 #306、#307、#309"}, {"id": "b_brand13", "name": "永日 WINDAY", "enabled": true, "commonHarnesses": [305, 309], "note": ""}, {"id": "b_brand16", "name": "西威 XIWEI", "enabled": true, "commonHarnesses": [313], "note": ""}, {"id": "b_brand18", "name": "西子 XIZI", "enabled": true, "commonHarnesses": [305, 309], "note": ""}, {"id": "b_brand19", "name": "西子奥的斯 XIZI OTIS", "enabled": true, "commonHarnesses": [302], "note": "KF2510-4 接口，线序可能是 H4 或 G4，需实际测量或观察接了几根线确定"}];
