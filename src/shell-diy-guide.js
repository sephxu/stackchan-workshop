import { K151_KEEP_OUT_ZONES, K151_SPECS, OFFICIAL_STL_PARTS, SHELL_MODE_INFO } from './shell-spec.js';

const SHELL_PRESET_LABELS = Object.freeze({
  'exo-01': { id: 'exo-01', name: 'EXO-01 机甲外骨骼' },
  'cat-slipon': { id: 'cat-slipon', name: '猫耳套壳' },
  'owl-crest': { id: 'owl-crest', name: '略懂鸮羽冠' },
  'retro-tv': { id: 'retro-tv', name: '复古小电视' },
  'bear-headphones': { id: 'bear-headphones', name: '圆耳耳机壳' },
});

export const SHELL_DIY_DEFAULTS = Object.freeze({
  preset: 'exo-01',
  idea: '在 K151 原生外壳外叠加一层可拆卸的模块化外观套壳，利用机身两侧 6 枚乐高孔与底座 4 枚乐高孔免胶固定，正面不挡屏幕与摄像头，正对屏幕左侧前段 15mm 完整退让电源键、USB-C 口与 PIN 扩展口，顶部保留 32mm 触控开窗，敞开后背。',
  wallThicknessMm: 2.0,
  clearanceMm: 0.4,
  keepTopTouch: true,
  keepSideIo: true,
  keepBackGrove: true,
  references: '',
});

export const SHELL_DIY_SOURCES = Object.freeze([
  { label: 'M5Stack StackChan (K151) 官方文档', url: K151_SPECS.docsUrl },
  { label: 'K151 整机工程尺寸图 PDF（第一角投影）', url: K151_SPECS.sizePdfUrl },
  { label: 'K151 官方 3D 结构仓库 (GitHub)', url: K151_SPECS.structuresRepoUrl },
  ...OFFICIAL_STL_PARTS.map(part => ({
    label: `${part.name} · ${part.role}（${part.sizeMm.join('×')} mm）`,
    url: part.url,
  })),
]);

export function makeShellDiyPrompt(input = {}) {
  const s = { ...SHELL_DIY_DEFAULTS, ...input };
  const presetInfo = SHELL_PRESET_LABELS[s.preset] ?? SHELL_PRESET_LABELS['exo-01'];

  return [
    '你是我的 Stack-chan (M5Stack K151) 外观套壳 DIY 设计与 3D 建模 Agent。请基于 K151 原生外壳设计一套免拆机叠加套壳，产出可直接导入本工作台预览验证并交由拓竹 Bambu Studio 切片打印的模型文件（.3mf 与 .stl）及可复现源码，不要只给概念描述或渲染图。',
    '',
    '【设计目标与路线】',
    (Object.hasOwn(input, 'idea') ? String(s.idea || '').trim() : SHELL_DIY_DEFAULTS.idea) || SHELL_DIY_DEFAULTS.idea,
    `结构路线：${SHELL_MODE_INFO.label} — ${SHELL_MODE_INFO.summary}`,
    `参考起点：${presetInfo.name}（预设 ID：${presetInfo.id}）。`,
    `参考素材：${String(s.references || '').trim() || '暂无，按文字描述与 K151 原厂结构文件设计。'}`,
    '',
    '【官方权威文档、工程图与原厂 STL 结构文件（建模前请优先下载对照）】',
    `- 官方产品文档：${K151_SPECS.docsUrl}`,
    `- 整机工程尺寸图 PDF：${K151_SPECS.sizePdfUrl}`,
    `- 官方 3D 结构仓库：${K151_SPECS.structuresRepoUrl}`,
    ...OFFICIAL_STL_PARTS.map(p => `- 原厂 STL｜${p.name}（${p.role}，尺寸 ${p.sizeMm.join(' × ')} mm）：${p.url}`),
    '',
    '【M5Stack K151 实测基准尺寸与坐标系约定（单位：mm，以头部中心为原点）】',
    '- 防镜像铁律（必读）：`Model_Size.pdf` 为第一角投影，极易看反左右！请一律以「实物正对屏幕」为基准：',
    '  * 左侧（-X）：CoreS3 前段 14.8 mm 内从上到下依次为 电源键（Y≈+13.0）、USB-C 口（Y≈+1.5）、16-PIN 扩展口（Y≈-12.5）',
    '  * 右侧（+X）：CoreS3 前段 14.8 mm 内为 M5 扬声器声孔阵列',
    `- 整机外形：宽 ${K151_SPECS.overallMm.width} × 高 ${K151_SPECS.overallMm.height} × 深 ${K151_SPECS.overallMm.depth} mm（总重 ${K151_SPECS.weightBudgetG.stockDeviceG} g）`,
    `- 头部整体（前段 CoreS3 深 ${K151_SPECS.coreS3FrontMm.depth} mm + 后段 MainBody 深 ${K151_SPECS.mainBodyStlMm.depth} mm）：${K151_SPECS.headMm.width} × ${K151_SPECS.headMm.height} × ${K151_SPECS.headMm.depth} mm（圆角 R${K151_SPECS.headMm.cornerRadius}）`,
    `- 正面屏幕与摄像头：2.0 寸 IPS 屏开窗 ${K151_SPECS.screenOpeningMm.width} × ${K151_SPECS.screenOpeningMm.height} mm（中心偏上 Y=+${K151_SPECS.screenOpeningMm.centerYOffset} mm）；下方 GC0308 摄像头/双麦/光感中心在 Y=${K151_SPECS.cameraSensorZoneMm.centerYOffset} mm（距头部底边约 10.2 mm）`,
    `- 顶部三区触控板 (Si12T)：居中宽 ${K151_SPECS.topTouchPadMm.width} × 深 ${K151_SPECS.topTouchPadMm.depth} mm（左右各留 ${K151_SPECS.topTouchPadMm.sideMargin} mm）`,
    `- 底座外轮廓（Base STL 实测）：宽 ${K151_SPECS.baseMm.width} × 深 ${K151_SPECS.baseMm.depth} × 总高 ${K151_SPECS.baseMm.height} mm（四周乐高凸耳厚 ${K151_SPECS.baseMm.footHeight} mm），底座中心相对头部偏后 3.3 mm（背面基本齐平 MainBody 后壁）`,
    '',
    '【全机 10 枚可利用的官方 LEGO® Technic 兼容孔（官方 STL 逐层剖切实测精确坐标）】',
    `- 机身两侧共 6 孔（StackChan-MainBody.stl 实测）：每侧 3 孔，外沉孔 Φ${K151_SPECS.legoHolesMm.countersinkDiameter}×${K151_SPECS.legoHolesMm.countersinkDepth} mm + 内孔 Φ${K151_SPECS.legoHolesMm.diameter}×6.0 mm（总深 ${K151_SPECS.legoHolesMm.boreDepth} mm 通孔，完全高于内部舵机 Z≤+4.2），距机身顶边 ${K151_SPECS.legoHolesMm.fromTop} mm，距机身背面 ${K151_SPECS.legoHolesMm.fromBackList.join(' / ')} mm（标准 ${K151_SPECS.legoHolesMm.pitch} mm 乐高孔距）`,
    `- 底座四角共 4 孔（StackChan-Base.stl & BaseCover.stl 实测）：4 枚竖向贯通孔，上下双面 Φ${K151_SPECS.baseLegoHolesMm.countersinkDiameter}×${K151_SPECS.baseLegoHolesMm.countersinkDepth} mm 沉孔 + 中段 Φ${K151_SPECS.baseLegoHolesMm.diameter}×6.0 mm 内孔（总深 ${K151_SPECS.baseLegoHolesMm.depth} mm，底盖四角避让），相对底座中心 (±16.0, ±24.0) mm（32 × 48 mm）`,
    `- 推荐打印卡紧销公差（避免实机偏松）：紧配轴径 Φ${K151_SPECS.legoHolesMm.pinDiameter} mm + 1.15 mm 弹性开口槽 + 45° 端部导向倒角；机身侧销带 Φ${K151_SPECS.legoHolesMm.pinSnapDiameter} mm 弹性涨紧节（深入 5.6 mm）；底座竖销在 Z=7.20~7.65 mm 处带 Φ${K151_SPECS.baseLegoHolesMm.pinSnapDiameter} mm LEGO 倒扣卡环（扣入底座顶部沉孔防脱！），鞋底顶面比底座底面低 0.15 mm。`,
    '',
    '【结构约束、单向免胶装配与关键避让】',
    `- 内腔配合公差：单边 ${s.clearanceMm} mm（圆角切刀 ≤ R2.0 避免边角顶撞 MainBody），外壳壁厚 ${s.wallThicknessMm} mm；免拆机直套，优先利用机身 6 孔与底座 4 孔机械定位。`,
    '- 单向装配运动学（核心）：每个分体零件只允许单一清晰直插路径，零件之间预留 ≥ 0.55 mm 间隙；参考仓库 EXO-01 v4：头盔垂直 -Z 套入且侧檐严控 Z≥+21.6 避让肩甲，后侧内缩平耳开 Φ5.35 mm 过孔，左右侧甲一体化肩甲穹顶内藏全部 3 枚插销并退让 0.60 mm 隐藏头盔锁耳，前下巴面罩框正面贴床免支撑打印、沿屏框垂直 +Z 推入使顶部双 15 mm 弹性卡钩咔哒锁入头盔前眉卡槽（底部双托沿避让脖颈、下角夹耳严控 Z≤-21.0 避让红色 4-pin 口，100% 免胶），双脚甲平底直插底座 4 乐高孔自锁。',
    `- 正面避让：不得遮挡 2.0 寸 IPS 触控屏（${K151_SPECS.screenOpeningMm.width}×${K151_SPECS.screenOpeningMm.height} mm）以及屏幕下方的 GC0308 摄像头、双麦克风与光感传感器。`,
    s.keepSideIo
      ? '- 屏幕侧边接口（核心）：前段 15mm（CoreS3 主机段）左右侧必须做大通道退让——正对屏幕左侧完整避让电源键、USB-C 插头空间与 PIN / 扩展口，右侧完整避让 M5 扬声器声孔。'
      : '- 屏幕侧边接口：若局部包覆前段侧面，须确保电源键、USB-C 线材插拔与 PIN 口不受阻。',
    s.keepTopTouch
      ? '- 顶部触控板：必须对中心 32 mm 触控区完全开窗（或遮盖厚度严格 ≤ 1.4 mm），确保摸头交互灵敏。'
      : '- 顶部触控板：如做封闭顶盖，请控制顶壁 ≤ 1.4mm 并提醒用户实机测试电容触控灵敏度。',
    s.keepBackGrove
      ? '- 敞开后背与底部：建议后背敞开（减重、不干涉 Y 轴俯仰并保留背面双 Grove 与底座后侧 USB-C）；底部中心敞开，确保 Y 轴舵机 5~85° 俯仰运动不与底座干涉。'
      : '- 底部颈部：底部中心必须留出 Y 轴舵机 5~85° 摆动包络，严禁卡死舵机。',
    `- 重量与舵机安全：K151 使用 SCS0009 舵机，头部套壳预估重量建议 ≤ ${K151_SPECS.weightBudgetG.recommendedMax} g（硬警告线 ${K151_SPECS.weightBudgetG.hardWarningMax} g）。`,
    '',
    '【建模、水密校验与拓竹摆盘交付要求】',
    '- 建模实现：可参考本仓库 `scripts/blender/build_exo01_blender.py`（Blender 5.x `bpy` 实体建模）与 `scripts/pack-blender-3mf.mjs`，或扩展 `src/shell-geometry.js` 参数化代码，也可使用 OpenSCAD / CadQuery。',
    '- 无界面复现：`blender --background --factory-startup --python scripts/blender/build_exo01_blender.py`。预览渲染用 BLENDER_EEVEE，需要光追静帧时改为 CYCLES。拓竹工程由 Bambu Studio 以 `--export-3mf` 导出；这一步不切片时加上 `--slice 0`。',
    '- 实体水密与真实官方 STL 装配校验铁律：',
    '  * 每个可打印分体必须做真正的实体布尔并集（如 Blender `MANIFOLD` 布尔并集 + 清理退化边 + 重算朝外法线），严禁仅用 `join` 堆叠穿插网格；导出前核验每件 `非流形边 = 0`、`开放边 = 0`、`独立壳体 = 1`（无浮空小块）。',
    '  * 必须将官方 `StackChan-MainBody.stl`、`StackChan-Base.stl`、`StackChan-BaseCover.stl` 导入建模环境做 **3D 网格碰撞检测（BVH / 布尔交集）** 与 **沿拆装轴线的扫掠干涉检查**：所有外壳分体两两之间 = `0` 碰撞、插入路径全程 = `0` 碰撞、非卡扣本体与官方机身/底座 = `0` 碰撞，并渲染横/纵剖面图核验插销卡扣与孔位对齐。',
    '- 拓竹 Bambu Studio 摆盘、分盘与支撑方案：',
    '  * 默认面向 Bambu Lab P1S / X1 / A1（`256×256 mm` 热床居中排布），单盘总占地尽量控制在 `180×180 mm` 内以向下兼容 A1 mini；所有零件按最优朝向平贴 `Z = 0`、件间净距 ≥ 12 mm；乐高插销优先沿 XY 水平走线或平底垂直生长以防层间断裂。',
    '  * 单色打印优先合并为单盘 `.3mf` 并内嵌完整打印参数（默认 P1S 0.4 mm 喷嘴、0.20 mm 层高、3 层壁厚、15% Gyroid 填充）及逐件支撑/Brim 覆盖（平底脚甲免支撑，悬空件启用有机树状自动支撑）。',
    '  * 多色打印（AMS）按高度合理分盘（如头部装甲第 1 盘、低矮免支撑双脚第 2 盘）并用标准 3MF `<components>` 锁定分色子件，避免换料废料过高或自动排盘打散颜色。',
    '- 运行校验：`node scripts/validate-shell.mjs <产物.3mf或.stl>`，并上传到本工作台「外观外壳 (`shell.html`)」执行自动水密/浮空/接口避让校验，在装配预览、干涉透视与打印摆盘视图下逐项确认，最终在 Bambu Studio 切片验证无红三角/悬空告警。',
    '',
    '【关键避让区核对清单】',
    ...K151_KEEP_OUT_ZONES.map(z => `- [${z.required ? '必留' : '建议'}] ${z.label}`),
  ].join('\n');
}
