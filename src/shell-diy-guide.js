import { K151_KEEP_OUT_ZONES, K151_SPECS, OFFICIAL_STL_PARTS, SHELL_MODE_INFO } from './shell-spec.js';
import { SHELL_PRESETS } from './shell-geometry.js';

export const SHELL_DIY_DEFAULTS = Object.freeze({
  preset: 'cat-slipon',
  idea: '在 K151 原生外壳外叠加一层可拆卸的圆角猫耳套壳，正面不挡屏幕与摄像头，前段侧边完整退让电源键、USB-C 口与 PIN 扩展口，顶部保留 32mm 触控开窗。',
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
  const presetInfo = SHELL_PRESETS[s.preset] ?? SHELL_PRESETS['cat-slipon'];

  return [
    '你是我的 Stack-chan (M5Stack K151) 外观套壳 DIY 设计与 3D 建模 Agent。请基于 K151 原生外壳设计一套免拆机叠加套壳，产出符合 3D 打印要求、可直接导入本工作台预览并交由拓竹 Bambu Studio 打印的模型文件（.3mf 与 .stl）及可复现源码，不要只给概念描述或渲染图。',
    '',
    '【设计目标与路线】',
    (Object.hasOwn(input, 'idea') ? String(s.idea || '').trim() : SHELL_DIY_DEFAULTS.idea) || SHELL_DIY_DEFAULTS.idea,
    `结构路线：${SHELL_MODE_INFO.label} — ${SHELL_MODE_INFO.summary}`,
    `参考起点：${presetInfo.name}（预设 ID：${presetInfo.id}）。`,
    `参考素材：${String(s.references || '').trim() || '暂无，按文字描述与 K151 原生外壳结构设计。'}`,
    '',
    '【M5Stack K151 StackChan 官方实测基准尺寸（单位：mm）】',
    `- 官方文档：${K151_SPECS.docsUrl}`,
    `- 工程尺寸图 PDF：${K151_SPECS.sizePdfUrl}`,
    `- 官方结构 STL 仓库：${K151_SPECS.structuresRepoUrl}`,
    `- 整机外形：宽 ${K151_SPECS.overallMm.width} × 高 ${K151_SPECS.overallMm.height} × 深 ${K151_SPECS.overallMm.depth} mm（总重 ${K151_SPECS.weightBudgetG.stockDeviceG} g）`,
    `- 头部整体（前段 CoreS3 深 ${K151_SPECS.coreS3FrontMm.depth} mm + 后段 MainBody 深 ${K151_SPECS.mainBodyStlMm.depth} mm）：${K151_SPECS.headMm.width} × ${K151_SPECS.headMm.height} × ${K151_SPECS.headMm.depth} mm（圆角 R${K151_SPECS.headMm.cornerRadius}）`,
    `- 两侧 LEGO 兼容孔：每侧 3 孔，孔径 Φ${K151_SPECS.legoHolesMm.diameter} mm，距顶边 ${K151_SPECS.legoHolesMm.fromTop} mm，距后边 ${K151_SPECS.legoHolesMm.fromBack} mm，孔距 ${K151_SPECS.legoHolesMm.pitch} mm`,
    `- 顶部三区触控板：居中宽 ${K151_SPECS.topTouchPadMm.width} mm（两侧各留 ${K151_SPECS.topTouchPadMm.sideMargin} mm）`,
    '',
    '【结构约束与关键避让】',
    `- 内腔配合公差：单边 ${s.clearanceMm} mm，外壳壁厚 ${s.wallThicknessMm} mm；依靠后段 MainBody 两侧 LEGO 孔定位销（Φ${K151_SPECS.legoHolesMm.pinDiameter} mm）与前上/下挡沿固定，免拆机直套。`,
    `- 正面避让：不得遮挡 2.0 寸 IPS 触控屏（约 ${K151_SPECS.screenOpeningMm.width}×${K151_SPECS.screenOpeningMm.height} mm）以及屏幕下方的 GC0308 摄像头、双麦克风与光感传感器。`,
    s.keepSideIo
      ? '- 屏幕侧边接口（核心）：前段 15mm（CoreS3 主机段）左右侧必须做大通道退让——正对屏幕左侧完整避让电源键、USB-C 插头空间与 PIN / 扩展口，右侧完整避让 M5 扬声器声孔。'
      : '- 屏幕侧边接口：若局部包覆前段侧面，须确保电源键、USB-C 线材插拔与 PIN 口不受阻。',
    s.keepTopTouch
      ? '- 顶部触控板：必须对中心 32mm 触控区完全开窗（或遮盖厚度严格 ≤ 1.4mm），确保摸头交互灵敏。'
      : '- 顶部触控板：如做封闭顶盖，请控制顶壁 ≤ 1.4mm 并提醒用户实机测试电容触控灵敏度。',
    s.keepBackGrove
      ? '- 背面与底部：背面下沿避让双 Grove 与底座 USB-C；底部中心敞开，确保 Y 轴舵机 5~85° 俯仰运动不与底座干涉。'
      : '- 底部颈部：底部中心必须留出 Y 轴舵机 5~85° 摆动包络，严禁卡死舵机。',
    `- 重量与舵机安全：K151 使用 SCS0009 舵机，套壳预估重量建议 ≤ ${K151_SPECS.weightBudgetG.recommendedMax} g（硬警告线 ${K151_SPECS.weightBudgetG.hardWarningMax} g）。`,
    '',
    '【建模方式与交付要求】',
    '- 可基于本仓库 `src/shell-geometry.js` 扩展参数化造型并用 `node scripts/build-shell.mjs` 输出，或用 Blender (`bpy`) / OpenSCAD / CadQuery 建模导出毫米单位 STL 再封装为标准 `.3mf`。',
    '- 模型要求：单位毫米（mm）、法线朝外、无退化面、最小 Z 归零；具体排盘、支撑与切片交由用户在拓竹 Bambu Studio 完成。',
    '- 运行校验：`node scripts/validate-shell.mjs <产物.3mf或.stl>`，并导入本工作台「外观外壳 (`shell.html`)」在干涉透视下确认所有接口无遮挡。',
    '',
    '【官方参考】',
    ...SHELL_DIY_SOURCES.map(item => `${item.label}：${item.url}`),
    '',
    '【关键避让区核对清单】',
    ...K151_KEEP_OUT_ZONES.map(z => `- [${z.required ? '必留' : '建议'}] ${z.label}`),
  ].join('\n');
}
