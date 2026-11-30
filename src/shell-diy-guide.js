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
    `- 机身两侧 LEGO 兼容孔（MainBody STL 实测）：每侧 3 孔，内径 Φ${K151_SPECS.legoHolesMm.diameter} mm / 外沉孔 Φ${K151_SPECS.legoHolesMm.countersinkDiameter} mm / 深 ${K151_SPECS.legoHolesMm.boreDepth} mm，距顶边 ${K151_SPECS.legoHolesMm.fromTop} mm，距机身背面 ${K151_SPECS.legoHolesMm.fromBackList.join(' / ')} mm（孔距 ${K151_SPECS.legoHolesMm.pitch} mm）`,
    `- 底座四角 LEGO 兼容通孔（Base STL 实测）：4 枚竖向贯通孔（底盖四角避让、上下贯通），孔径 Φ${K151_SPECS.baseLegoHolesMm.diameter} mm × 深 ${K151_SPECS.baseLegoHolesMm.depth} mm，相对底座中心 (±16.0, ±24.0) mm（左右 32 mm × 前后 48 mm）`,
    `- 顶部三区触控板：居中宽 ${K151_SPECS.topTouchPadMm.width} mm（两侧各留 ${K151_SPECS.topTouchPadMm.sideMargin} mm）`,
    '',
    '【结构约束、单向免胶装配与关键避让】',
    `- 内腔配合公差：单边 ${s.clearanceMm} mm，外壳壁厚 ${s.wallThicknessMm} mm；免拆机直套，优先利用机身两侧 6 孔与底座 4 孔做弹性分叉乐高插销（Φ${K151_SPECS.legoHolesMm.pinDiameter} mm + 1.1 mm 弹性槽 + 0.5 mm 导向倒角）及件间互锁。`,
    '- 装配运动学（核心）：每个分体零件只允许单一清晰直插路径，严禁在一体壳上做双向硬插销或细长跨轴悬臂连杆（参考仓库 EXO-01：头盔垂直 -Z 套入且后裙开 Φ5.05 mm 过孔，左右侧甲水平 ±X 插入 3 销并通过第 3 销串锁头盔，前下巴 U 框从正面 +Y 扣入，双脚甲平底直插底座 4 乐高孔）。',
    `- 正面避让：不得遮挡 2.0 寸 IPS 触控屏（约 ${K151_SPECS.screenOpeningMm.width}×${K151_SPECS.screenOpeningMm.height} mm）以及屏幕下方的 GC0308 摄像头、双麦克风与光感传感器。`,
    s.keepSideIo
      ? '- 屏幕侧边接口（核心）：前段 15mm（CoreS3 主机段）左右侧必须做大通道退让——正对屏幕左侧完整避让电源键、USB-C 插头空间与 PIN / 扩展口，右侧完整避让 M5 扬声器声孔。'
      : '- 屏幕侧边接口：若局部包覆前段侧面，须确保电源键、USB-C 线材插拔与 PIN 口不受阻。',
    s.keepTopTouch
      ? '- 顶部触控板：必须对中心 32mm 触控区完全开窗（或遮盖厚度严格 ≤ 1.4mm），确保摸头交互灵敏。'
      : '- 顶部触控板：如做封闭顶盖，请控制顶壁 ≤ 1.4mm 并提醒用户实机测试电容触控灵敏度。',
    s.keepBackGrove
      ? '- 敞开后背与底部：建议后背敞开（减重、不干涉 Y 轴俯仰并保留双 Grove 与底座 USB-C）；底部中心敞开，确保 Y 轴舵机 5~85° 俯仰运动不与底座干涉。'
      : '- 底部颈部：底部中心必须留出 Y 轴舵机 5~85° 摆动包络，严禁卡死舵机。',
    `- 重量与舵机安全：K151 使用 SCS0009 舵机，头部套壳预估重量建议 ≤ ${K151_SPECS.weightBudgetG.recommendedMax} g（硬警告线 ${K151_SPECS.weightBudgetG.hardWarningMax} g）。`,
    '',
    '【建模、水密校验与拓竹摆盘交付要求】',
    '- 建模实现：可参考本仓库 `scripts/blender/build_exo01_blender.py`（Blender 5.x `bpy` 实体建模）或扩展 `src/shell-geometry.js` 参数化代码，也可使用 OpenSCAD / CadQuery。',
    '- 实体水密铁律：每个可打印分体必须做真正的实体布尔并集（如 Blender `MANIFOLD` 布尔并集 + 清理退化边 + 重算朝外法线），严禁仅用 `join` 堆叠穿插网格；导出前核验每件 `非流形边 = 0`、`开放边 = 0`、`独立壳体 = 1`（无浮空小块）。',
    '- 拓竹 Bambu Studio 摆盘、分盘与支撑方案：',
    '  * 适配 `180×180 mm` 热床（兼容 A1 mini 及以上全机型），所有零件按最优朝向平贴 `Z = 0`、件间净距 ≥ 12 mm；乐高插销优先沿 XY 水平走线或平底垂直生长以防层间断裂。',
    '  * 单色打印优先合并为单盘 `.3mf` 并内嵌完整打印参数（推荐 0.20 mm 层高、3 层壁厚、15% Gyroid 填充）及逐件支撑/Brim 覆盖（平底脚甲免支撑，悬空件启用有机树状自动支撑）。',
    '  * 多色打印（AMS）按高度合理分盘（例如头部装甲第 1 盘、低矮免支撑脚甲第 2 盘）并用标准 3MF `<components>` 锁定分色子件，避免换料废料过高或自动排盘打散颜色。',
    '- 运行校验：`node scripts/validate-shell.mjs <产物.3mf或.stl>`，并导入本工作台「外观外壳 (`shell.html`)」在装配预览、爆炸拆解、干涉透视与打印摆盘视图下逐项确认，最终在 Bambu Studio 切片验证无红三角/悬空告警。',
    '',
    '【官方参考】',
    ...SHELL_DIY_SOURCES.map(item => `${item.label}：${item.url}`),
    '',
    '【关键避让区核对清单】',
    ...K151_KEEP_OUT_ZONES.map(z => `- [${z.required ? '必留' : '建议'}] ${z.label}`),
  ].join('\n');
}
