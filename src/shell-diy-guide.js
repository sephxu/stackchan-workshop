import { K151_KEEP_OUT_ZONES, K151_SPECS, OFFICIAL_STL_PARTS, SHELL_MODES } from './shell-spec.js';
import { SHELL_PRESETS } from './shell-geometry.js';

export const SHELL_DIY_DEFAULTS = Object.freeze({
  mode: 'slip-on',
  preset: 'cat-slipon',
  idea: '在现有 K151 外壳外加一层可拆卸的极简猫耳套壳，正面不挡屏幕与摄像头，顶部保留 32mm 触控开窗，侧面留出电源键与 USB-C 接口。',
  wallThicknessMm: 2.0,
  clearanceMm: 0.4,
  keepTopTouch: true,
  keepSideIo: true,
  keepBackGrove: true,
  references: '',
});

export const SHELL_DIY_SOURCES = Object.freeze([
  { label: 'M5Stack StackChan 官方文档', url: K151_SPECS.docsUrl },
  { label: 'K151 整机工程尺寸图 PDF', url: K151_SPECS.sizePdfUrl },
  { label: 'K151 官方 3D 结构文件 (GitHub)', url: K151_SPECS.structuresRepoUrl },
  { label: 'StackChan-MainBody.stl 原厂直链', url: OFFICIAL_STL_PARTS[0].url },
  { label: 'StackChan-Base.stl 原厂直链', url: OFFICIAL_STL_PARTS[1].url },
]);

export function makeShellDiyPrompt(input = {}) {
  const s = { ...SHELL_DIY_DEFAULTS, ...input };
  const modeInfo = SHELL_MODES[s.mode] ?? SHELL_MODES['slip-on'];
  const presetInfo = SHELL_PRESETS[s.preset] ?? SHELL_PRESETS['cat-slipon'];
  const isSlipOn = modeInfo.id === 'slip-on';

  return [
    '你是我的 Stack-chan (M5Stack K151) 外观外壳 DIY 设计与 3D 建模 Agent。请产出符合 3D 打印要求、可直接导入本工作台预览并交由拓竹 Bambu Studio 打印的模型文件（.3mf 与 .stl）及可复现源码，不要只给概念描述或渲染图。',
    '',
    '【设计目标与路线】',
    (Object.hasOwn(input, 'idea') ? String(s.idea || '').trim() : SHELL_DIY_DEFAULTS.idea) || SHELL_DIY_DEFAULTS.idea,
    `结构模式：${modeInfo.label}（${modeInfo.id}）— ${modeInfo.summary}`,
    `参考起点：${presetInfo.name}（预设 ID：${presetInfo.id}）。`,
    `参考素材：${String(s.references || '').trim() || '暂无，按文字描述与 K151 官方结构设计。'}`,
    '',
    '【M5Stack K151 StackChan 官方实测基准尺寸（单位：mm）】',
    `- 官方文档：${K151_SPECS.docsUrl}`,
    `- 工程尺寸图 PDF：${K151_SPECS.sizePdfUrl}`,
    `- 官方结构 STL 仓库：${K151_SPECS.structuresRepoUrl}`,
    `- 整机外形：宽 ${K151_SPECS.overallMm.width} × 高 ${K151_SPECS.overallMm.height} × 深 ${K151_SPECS.overallMm.depth} mm（总重 ${K151_SPECS.weightBudgetG.stockDeviceG} g）`,
    `- 头部整体（含 CoreS3 前面板）：${K151_SPECS.headMm.width} × ${K151_SPECS.headMm.height} × ${K151_SPECS.headMm.depth} mm（外壳圆角 R${K151_SPECS.headMm.cornerRadius}）`,
    `- 原装后壳 StackChan-MainBody.stl：${K151_SPECS.mainBodyStlMm.width} × ${K151_SPECS.mainBodyStlMm.depth} × ${K151_SPECS.mainBodyStlMm.height} mm`,
    `- 原装底座 StackChan-Base.stl：宽 ${K151_SPECS.baseMm.width} × 深 ${K151_SPECS.baseMm.depth} × 高 ${K151_SPECS.baseMm.height} mm（底脚厚 ${K151_SPECS.baseMm.footHeight} mm）`,
    `- 两侧 LEGO 兼容孔：每侧 3 孔，孔径 Φ${K151_SPECS.legoHolesMm.diameter} mm，距顶边 ${K151_SPECS.legoHolesMm.fromTop} mm，距后边 ${K151_SPECS.legoHolesMm.fromBack} mm，孔距 ${K151_SPECS.legoHolesMm.pitch} mm`,
    `- 顶部三区触控板：居中宽 ${K151_SPECS.topTouchPadMm.width} mm（两侧各留 ${K151_SPECS.topTouchPadMm.sideMargin} mm）`,
    '',
    '【结构约束与功能避让】',
    isSlipOn
      ? `- 套壳内腔配合间隙：单边 ${s.clearanceMm} mm，外壳壁厚 ${s.wallThicknessMm} mm；推荐利用两侧 LEGO 定位销（Φ${K151_SPECS.legoHolesMm.pinDiameter} mm）或前框挡沿定位，免拆机直套。`
      : `- 兼容替换外壳：基准对标 StackChan-MainBody.stl（54.0 × 46.7 × 54.0 mm），壁厚 ${s.wallThicknessMm} mm，装配公差 ${s.clearanceMm} mm；必须保留 CoreS3 安装嵌槽、内部 ServoBody/ServoArm 空间与侧边导光条位。`,
    `- 正面避让：不得遮挡 2.0 寸 IPS 触控屏（约 ${K151_SPECS.screenOpeningMm.width}×${K151_SPECS.screenOpeningMm.height} mm）以及屏幕下方的 GC0308 摄像头、双麦克风与光感传感器。`,
    s.keepTopTouch
      ? '- 顶部触控板：必须对中心 32mm 触控区完全开窗（或遮盖厚度严格 ≤ 1.4mm），确保摸头交互灵敏。'
      : '- 顶部触控板：如做封闭顶盖，请提醒用户实机测试电容触控灵敏度并控制顶壁 ≤ 1.4mm。',
    s.keepSideIo
      ? '- 左右侧面：右侧必须避让电源键、USB-C 口与 microSD 卡槽；左侧预留扬声器声孔。'
      : '- 左右侧面：若遮挡部分侧孔，须确保电源键与底座 USB-C 仍可正常操作。',
    s.keepBackGrove
      ? '- 背面与底部：背面下沿避让双 Grove 与底座 USB-C；底部中心敞开，确保 Y 轴舵机 5~85° 俯仰运动不与底座干涉。'
      : '- 底部颈部：底部中心必须留出 Y 轴舵机 5~85° 摆动包络，严禁卡死舵机。',
    `- 重量与舵机安全：K151 使用 SCS0009 舵机，外壳预估重量建议 ≤ ${K151_SPECS.weightBudgetG.recommendedMax} g（硬警告线 ${K151_SPECS.weightBudgetG.hardWarningMax} g），重心尽量靠近头部中心。`,
    '',
    '【模型文件要求与建模方式】',
    '- 建模工具可选：1) 基于本仓库 `src/shell-geometry.js` 扩展并用 `node scripts/build-shell.mjs` 输出；或 2) 使用 OpenSCAD / Python CadQuery / Blender 生成毫米单位二进制 STL，再通过 `node scripts/build-shell.mjs --input <model.stl> --mode ' + modeInfo.id + '` 封装标准 `.3mf`。',
    '- 模型要求：单位为毫米（mm）、实体闭合且法线朝外、无 NaN 或大量退化面、最小 Z 归零。具体排盘、支撑与切片参数交由用户在拓竹 Bambu Studio 中完成。',
    '',
    '【自动校验与工作台预览验收】',
    `- 运行校验：\`node scripts/validate-shell.mjs <产物.3mf或.stl> --mode ${modeInfo.id}\`，确保网格完整性、毫米尺寸与 K151 包络通过。`,
    '- 将产出的 `.3mf` 或 `.stl` 导入本工作台「外观外壳 (`shell.html`)」或主创作台「立体预览 (`index.html`)」检查装配与避让效果。',
    '- 明确区分「软件几何校验与工作台预览」和「拓竹打印后的真机试装结果」。',
    '',
    '【交付清单】',
    '1. 标准模型文件：`*.3mf` 与二进制 `*.stl`（单位 mm，可直接导入 Bambu Studio）',
    '2. 可复现建模源码（JS / OpenSCAD / CadQuery 脚本）与关键尺寸说明',
    '3. `validate-shell.mjs` 校验报告与工作台预览结果',
    '',
    '【官方参考】',
    ...SHELL_DIY_SOURCES.map(item => `${item.label}：${item.url}`),
    '',
    '【关键避让区核对清单】',
    ...K151_KEEP_OUT_ZONES.map(z => `- [${z.required ? '必留' : '建议'}] ${z.label}`),
  ].join('\n');
}
