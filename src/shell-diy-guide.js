import { K151_KEEP_OUT_ZONES, K151_SPECS, OFFICIAL_STL_PARTS, SHELL_MODE_INFO, WORKSHOP_SHELL_RESOURCES } from './shell-spec.js';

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
  { label: '工坊开源仓库（EXO-01 建模 / 3MF 打包 / 校验器源码）', url: WORKSHOP_SHELL_RESOURCES.repoUrl },
  ...WORKSHOP_SHELL_RESOURCES.files.slice(0, 4).map(f => ({
    label: `${f.path.split('/').pop()} · ${f.role}`,
    url: f.url,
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
    '【官方权威文档、工程图、原厂 STL 与工坊公开依赖直链（空目录可直接 curl 下载或 git clone）】',
    `- 官方产品文档：${K151_SPECS.docsUrl}`,
    `- 整机工程尺寸图 PDF：${K151_SPECS.sizePdfUrl}`,
    `- 官方 3D 结构仓库：${K151_SPECS.structuresRepoUrl}`,
    ...OFFICIAL_STL_PARTS.map(p => `- 原厂 STL｜${p.name}（${p.role}，尺寸 ${p.sizeMm.join(' × ')} mm）：${p.url} （GitHub 备链：${p.rawUrl}）`),
    `- 工坊套壳参考源码与校验工具仓库（若本地不在该仓库内，请优先 \`git clone --depth 1 ${WORKSHOP_SHELL_RESOURCES.repoUrl}\` 或按需拉取以下单文件直链）：`,
    ...WORKSHOP_SHELL_RESOURCES.files.map(f => `  * ${f.path}（${f.role}）：${f.url}`),
    '',
    '【M5Stack K151 实测基准尺寸与坐标系约定（单位：mm，以头部中心为原点）】',
    '- 防镜像与防前后翻转铁律（必读）：`Model_Size.pdf` 为第一角投影，且 `StackChan-MainBody.stl` 原始坐标 `Y_max (-305.313)` 为顶部后沿 2.0 mm 凸唇、`Y_min (-352.013)` 为前段与 CoreS3 止口台阶（切勿前后翻转 `-p.y`，否则会导致整顶头盔前移 7.1 mm）！请一律以「实物正对屏幕」为基准：',
    '  * 左侧（-X）：CoreS3 前段 15.5 mm 内从上到下依次为 电源键（Y≈+11.8）、USB-C 口（Y≈0.0）、4-PIN 红色扩展口（Y≈-14.0，底边 -19.2）',
    '  * 右侧（+X）：CoreS3 前段 15.5 mm 内为 M5 扬声器声孔阵列',
    `- 整机外形：宽 ${K151_SPECS.overallMm.width} × 高 ${K151_SPECS.overallMm.height} × 深 ${K151_SPECS.overallMm.depth} mm（总重 ${K151_SPECS.weightBudgetG.stockDeviceG} g）`,
    `- 头部整体（前段 CoreS3 外露深 ${K151_SPECS.coreS3FrontMm.depth} mm + 后段 MainBody 主侧壁深 ${K151_SPECS.mainBodyStlMm.outerWallDepth} mm + 顶部后沿凸唇 ${K151_SPECS.mainBodyStlMm.rearLipDepth} mm = 61.5 mm；MainBody 另含 0.7 mm 前内嵌止口，STL 总深 ${K151_SPECS.mainBodyStlMm.depth} mm）：${K151_SPECS.headMm.width} × ${K151_SPECS.headMm.height} × ${K151_SPECS.headMm.depth} mm（圆角 R${K151_SPECS.headMm.cornerRadius}）`,
    `- 正面屏幕与摄像头：2.0 寸 IPS 屏开窗 ${K151_SPECS.screenOpeningMm.width} × ${K151_SPECS.screenOpeningMm.height} mm（中心偏上 Y=+${K151_SPECS.screenOpeningMm.centerYOffset} mm）；下方 GC0308 摄像头/双麦/光感中心在 Y=${K151_SPECS.cameraSensorZoneMm.centerYOffset} mm（距头部底边约 10.5 mm）`,
    `- 顶部三区触控板 (Si12T)：居中宽 ${K151_SPECS.topTouchPadMm.width} × 深 ${K151_SPECS.topTouchPadMm.depth} mm（左右各留 ${K151_SPECS.topTouchPadMm.sideMargin} mm）`,
    `- 底座外轮廓（Model_Size.pdf & Base STL 实测）：宽 ${K151_SPECS.baseMm.width} × 深 ${K151_SPECS.baseMm.depth} × 总高 ${K151_SPECS.baseMm.height} mm（四周乐高凸耳厚 ${K151_SPECS.baseMm.footHeight} mm），中立朝向前沿退后屏幕 1.4 mm、后沿内缩于 MainBody 后壁 2.1 mm（中心偏前 +${K151_SPECS.baseMm.centerZOffset} mm）`,
    '',
    '【全机 10 枚可利用的官方 LEGO® Technic 兼容孔与社区成熟 3D 打印防断插销方案】',
    `- 机身两侧共 6 孔（Model_Size.pdf 标注 & StackChan-MainBody.stl 实测一致）：每侧 3 孔，外沉孔 Φ${K151_SPECS.legoHolesMm.countersinkDiameter}×${K151_SPECS.legoHolesMm.countersinkDepth} mm + 内孔 Φ${K151_SPECS.legoHolesMm.diameter}×6.0 mm（总深 ${K151_SPECS.legoHolesMm.boreDepth} mm 通孔），距机身顶边 ${K151_SPECS.legoHolesMm.fromTop} mm，距 MainBody 垂直后壁 ${K151_SPECS.legoHolesMm.fromRearWallList.join(' / ')} mm（距 61.5 mm 后包络面 ${K151_SPECS.legoHolesMm.fromBackList.join(' / ')} mm，孔距 ${K151_SPECS.legoHolesMm.pitch} mm）`,
    `- 底座四角共 4 孔（StackChan-Base.stl & BaseCover.stl 实测）：4 枚竖向贯通孔，上下双面 Φ${K151_SPECS.baseLegoHolesMm.countersinkDiameter}×${K151_SPECS.baseLegoHolesMm.countersinkDepth} mm 沉孔 + 中段 Φ${K151_SPECS.baseLegoHolesMm.diameter}×6.0 mm 内孔（总深 ${K151_SPECS.baseLegoHolesMm.depth} mm，底盖四角避让），相对底座中心 (±16.0, ±24.0) mm（32 × 48 mm）`,
    `- 社区成熟 FDM 乐高插销与底座防松方案（丝滑插入、零层间折断、锁紧不晃）：`,
    `  * 横向侧销（机身两侧 6 孔）：采用「上下双扁平弦切面（高 ${K151_SPECS.legoHolesMm.flatHeight} mm，内缩 0.625 mm 彻底避开底面树状支撑疤痕）+ 轴径 Φ${K151_SPECS.legoHolesMm.pinDiameter} mm / 20° 缓坡涨紧节 Φ${K151_SPECS.legoHolesMm.pinSnapDiameter} mm + ${K151_SPECS.legoHolesMm.slotWidth}×5.8 mm 长槽配 Φ1.68 mm 圆形钥匙孔止裂根 + R0.85 根部圆角」（最大 PLA 弯曲应变仅 0.49%）。`,
    `  * 竖向底座销与脚甲锁扣（底座四角 4 孔）：平底竖向打印销严禁开槽或做横向脆性悬臂（防 Z 向层间剥离折断）！因 StackChan-Base.stl 实测外宽 47.96×55.96 mm 且在 Z_rel=8.0 mm 台阶上方内缩至 |X|≤22.47 mm，须三者协同消除松动：① 0.14 mm/边紧配底座落槽 + ② 实心八棱微筋销（外接圆 Φ${K151_SPECS.baseLegoHolesMm.pinDiameter} mm / 对边 ${K151_SPECS.baseLegoHolesMm.pinFlatWidth} mm + R0.85 沉孔圆角 + 25° 导向锥，8 棱微触消隙且抗剪强度提升 5 倍）+ ③ 鞋帮厚壁内藏顶开盲槽（宽 1.3 mm 免支撑不破外观）构成连续 XY 水平板簧侧扣，45° 卡脊探入 |X|=23.22 mm（单边过盈 ${K151_SPECS.baseLegoHolesMm.flangeLatchInterferenceMm} mm）咔哒扣住底座 8.0 mm 台阶。`,
    '',
    '【结构约束、单向免胶装配与关键避让】',
    `- 内腔配合公差：单边 ${s.clearanceMm} mm（圆角切刀 ≤ R2.0 避免边角顶撞 MainBody），外壳壁厚 ${s.wallThicknessMm} mm；免拆机直套，优先利用机身 6 孔与底座 4 孔机械定位。`,
    '- 单向装配运动学（核心）：每个分体零件只允许单一清晰直插路径，零件之间预留 ≥ 0.55 mm 间隙；参考仓库 EXO-01 v5：头盔垂直 -Z 套入（顶内壁 +27.18 mm 贴合防下沉，侧檐严控 Z≥+21.6 避让肩甲，后侧内缩平耳居中于第 3 孔开 Φ5.55 mm 过孔），左右侧甲一体化肩甲穹顶（内藏全部 3 枚双扁平钥匙孔弹性销，前缘停在 StackChan 侧贴纸后方），前下巴面罩框正面贴床免支撑打印、顶部以 8.2 mm 深近零旷量眉榫（0.18 mm 导向间隙）+ 双 13.5 mm 预紧卡钩锁入头盔，底部以 15.3 mm 深 L 型下角抱夹（0.14 mm 紧配，严控 Z≤-20.8 避让红色 4-pin 口）消除下巴前后摆动与松垮，双脚甲以 4 枚实心八棱导向销 + 鞋帮 XY 侧扣稳固扣合底座。',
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
    '- 无头 / 沙箱防崩溃铁律（macOS / Agent 终端必读）：',
    '  * Blender 必须使用 `--background --factory-startup` 运行；沙箱内无 Metal/OpenGL GPU 上下文，渲染检查图与剖面图时严禁使用 `BLENDER_EEVEE` / `BLENDER_WORKBENCH`（否则触发 `no default Metal device` → SIGSEGV 139），一律使用 `CYCLES` + `CPU`（`scene.render.engine = "CYCLES"`, `scene.cycles.device = "CPU"`, 低采样如 `16~24`）。',
    '  * Bambu Studio CLI 在沙箱/无头环境下严禁调用 `--export-3mf` 或 `--export-png`（二者都会调用 `glfwInit()` → `NSApplication` → `HIServices::_RegisterApplication`，在沙箱中直接 `SIGABRT` 崩溃）；请用纯脚本生成标准 3MF 1.2（参考 `src/shell-codec.js` 的 `exportStandardPlate3MF` / `exportBambu3MF`），CLI 侧仅使用不初始化 GUI 的 `BambuStudio --info <file>` 或 `BambuStudio --slice 0 --outputdir <dir> <file.3mf>`（读取 `result.json` 检查 `return_code` 与 `warning_message`），完整可视化切片复核交由用户在本机桌面 Bambu Studio 打开。',
    '- 实体水密与真实官方 STL 装配校验铁律：',
    '  * 每个可打印分体必须做真正的实体布尔并集（如 Blender `MANIFOLD` 布尔并集 + 清理退化边 + 重算朝外法线），严禁仅用 `join` 堆叠穿插网格；导出前核验每件 `非流形边 = 0`、`开放边 = 0`、`独立壳体 = 1`（无浮空小块）。',
    '  * 必须将官方 `StackChan-MainBody.stl`、`StackChan-Base.stl`、`StackChan-BaseCover.stl` 导入建模环境做 **3D 网格碰撞检测（BVH / 布尔交集）** 与 **沿拆装轴线的扫掠干涉检查**：所有外壳分体两两之间 = `0` 碰撞、插入路径全程 = `0` 碰撞、非卡扣本体与官方机身/底座 = `0` 碰撞，并渲染横/纵剖面图核验插销卡扣与孔位对齐。',
    '- 拓竹 Bambu Studio 摆盘、展示面朝上与内嵌支撑激活规范：',
    '  * 展示面朝上防拉丝铁律（必读）：严禁将正面/外侧主视觉面朝下悬空摆放！例如左右侧甲必须以「后沿齐平面贴床（`rotX = -90°`，`+Y_rear -> Z=0`）」使正面/外侧/顶面全部朝上光洁成形（树状支撑仅落热床托住背面小臂，且肩甲内部不留封闭悬空空腔）；头盔后背切面贴床时，帽檐/前眉内侧必须做 `~45°` 自支撑斜坡倒角，消除 `90°` 悬空台阶拉丝。',
    '  * 默认面向 Bambu Lab P1S / X1 / A1（`256×256 mm` 热床居中排布），单盘总占地尽量控制在 `180×180 mm` 内以向下兼容 A1 mini；所有零件按最优朝向平贴 `Z = 0`、件间净距 ≥ 12 mm；乐高插销优先沿 XY 水平走线或平底实心垂直生长以防层间断裂。',
    '  * 单色一盘 `.3mf` 支撑激活铁律：纯脚本生成内嵌打印参数的 `.3mf` 时，必须在 `3D/3dmodel.model` 根节点声明 `xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"` 与 `<metadata name="BambuStudio:3mfVersion">1</metadata>`，同时写入完整 P1S `Metadata/project_settings.config`（含 `from: "project"`、`wall_loops: "3"`、`sparse_infill_density: "15%"`、`enable_support: "1"`、`support_type: "tree(auto)"`、`support_on_build_plate_only: "1"`，可直接复用上方 `bambu-p1s-preset.json` 直链）、`Metadata/model_settings.config`（逐件支撑/Brim 覆盖）与 `Metadata/slice_info.config`——否则 Bambu Studio 打开时会忽略支撑与壁厚配置退回默认无支撑！',
    '  * 多色打印（AMS）按高度合理分盘（如头部装甲第 1 盘、低矮免支撑双脚第 2 盘）并用纯标准 3MF 1.2 `<components>` 锁定分色子件，避免换料废料过高或自动排盘打散颜色。',
    '- 运行校验：执行 `node scripts/validate-shell.mjs <产物.3mf或.stl>`（空目录可先拉取仓库或对应模块并 `npm i three`），并提示用户上传到工作台「外观外壳 (`shell.html`)」执行自动水密/浮空/接口避让校验；若本机装有 Bambu Studio，运行 `BambuStudio --slice 0 --outputdir <临时目录> <单色.3mf>`（禁止加 `--export-3mf`/`--export-png`）核对 `result.json` 中 `return_code == 0`、`wall_loops == 3`、`support_tree_generate_time > 0` 且 `warning_message == ""`。',
    '',
    '【关键避让区核对清单】',
    ...K151_KEEP_OUT_ZONES.map(z => `- [${z.required ? '必留' : '建议'}] ${z.label}`),
  ].join('\n');
}
