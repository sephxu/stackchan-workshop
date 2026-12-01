// Official M5Stack K151 StackChan structural dimensions & keep-out zones for slip-on DIY shells.
// Verified against https://docs.m5stack.com/zh_CN/StackChan, Model_Size.pdf,
// and m5stack/M5_Hardware/Products/K151_StackChan/Structures/*.stl.
//
// Coordinate convention in workshop 3D scene (mm, origin at head center):
//   X: left (-27) to right (+27) when facing Stack-chan's screen
//   Y: bottom (-27) to top (+27)
//   Z: back (-30.75 at 2.0 mm top-rear lip; -28.75 at main rear wall) to front screen (+30.75)
//   CoreS3 front module occupies Z in [+15.25, +30.75] (visible outer depth 15.5 mm)
//   MainBody rear shell occupies Z in [-30.75, +15.25] (44.0 mm main outer wall + 2.0 mm top-rear lip + 0.7 mm inner front rabbet = 46.7 mm STL)

export const K151_SPECS = Object.freeze({
  productName: 'M5Stack StackChan (SKU: K151)',
  docsUrl: 'https://docs.m5stack.com/zh_CN/StackChan',
  sizePdfUrl: 'https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1205/Model_Size.pdf',
  structuresRepoUrl: 'https://github.com/m5stack/M5_Hardware/tree/master/Products/K151_StackChan/Structures',
  overallMm: Object.freeze({ width: 54.0, height: 70.5, depth: 61.5 }),
  headMm: Object.freeze({ width: 54.0, height: 54.0, depth: 61.5, rearTopLipMm: 2.0, cornerRadius: 4.0 }),
  mainBodyStlMm: Object.freeze({ width: 54.0, height: 54.0, depth: 46.7, outerWallDepth: 44.0, rearLipDepth: 2.0, frontRabbetDepth: 0.7 }),
  coreS3FrontMm: Object.freeze({ width: 54.0, height: 54.0, depth: 15.5, bezelProtrusion: 2.0 }),
  baseMm: Object.freeze({ width: 48.0, height: 11.1, footHeight: 8.0, depth: 56.0, centerZOffset: 1.35 }),
  // Verified directly from official StackChan-Base.stl & StackChan-BaseCover.stl:
  // 4 vertical through-hole LEGO Technic bores at (±16.0, ±24.0) from base center
  // (32.0mm X spacing = 4 LEGO studs, 48.0mm Z/Y spacing = 6 LEGO studs), Ø4.85mm bore, 8.0mm deep, open top & bottom.
  baseLegoHolesMm: Object.freeze({
    count: 4,
    diameter: 4.85,
    countersinkDiameter: 6.2,
    countersinkDepth: 1.0,
    pinDiameter: 4.83,
    pinFlatWidth: 4.46,
    pinSnapDiameter: 4.83,
    flangeLatchInterferenceMm: 0.76,
    depth: 8.0,
    xOffsets: Object.freeze([-16.0, 16.0]),
    zOffsets: Object.freeze([-24.0, 24.0]),
  }),
  neckClearanceMm: Object.freeze({ height: 5.4, pitchSafeDeg: [5, 85] }),
  screenOpeningMm: Object.freeze({ width: 43.0, height: 34.0, centerYOffset: 4.5 }),
  cameraSensorZoneMm: Object.freeze({ width: 32.0, height: 10.0, centerYOffset: -16.5 }),
  topTouchPadMm: Object.freeze({ width: 32.0, depth: 44.0, sideMargin: 11.0, maxCoverThickness: 1.4 }),
  // CoreS3 left-side IO when facing screen (-X side, front 15.5 mm band, Z from +15.25 to +30.75):
  // Power button (upper), USB-C port (middle), 16-pin / Grove IO header (lower, bottom at Y=-19.2).
  coreS3SideIoMm: Object.freeze({
    side: 'left',
    zMin: 15.0,
    zMax: 30.75,
    powerButtonY: 11.8,
    usbCY: 0.0,
    pinHeaderY: -14.0,
    clearYMin: -20.5,
    clearYMax: 19.8,
  }),
  // CoreS3 right-side speaker grille when facing screen (+X side, front 15.5 mm band)
  coreS3SpeakerMm: Object.freeze({
    side: 'right',
    zMin: 15.5,
    zMax: 29.0,
    clearYMin: -18.0,
    clearYMax: 14.0,
  }),
  // Verified directly against Model_Size.pdf 1:1 vector CAD ("16.9 | 8 | 8", "2", "61.5") & StackChan-MainBody.stl:
  // MainBody raw STL Y_max (-305.313) is the 2.0 mm top-rear lip (Z=-30.75); main vertical rear wall is at Z=-28.75;
  // raw STL Y_min (-352.013) is the front 0.7 mm internal rabbet into CoreS3 (outer seam at Z=+15.25).
  // 3 symmetric LEGO Technic through-bores per side: Ø6.10mm x 1.0mm outer countersink + Ø4.85mm x 6.0mm bore
  // (7.0mm total wall depth), 10.00mm below top edge:
  //   - 16.9 / 24.9 / 32.9 mm forward from MainBody main vertical rear wall (annotated "16.9, 8, 8" on Model_Size.pdf)
  //   - 18.9 / 26.9 / 34.9 mm forward from the 61.5 mm rear envelope (including the 2.0 mm top-rear lip)
  //   - 26.6 / 34.6 / 42.6 mm behind CoreS3 front screen face (+30.75)
  legoHolesMm: Object.freeze({
    countPerSide: 3,
    diameter: 4.85,
    countersinkDiameter: 6.1,
    countersinkDepth: 1.0,
    boreDepth: 7.0,
    pinDiameter: 4.68,
    pinSnapDiameter: 4.92,
    slotWidth: 1.30,
    flatHeight: 3.60,
    fromTop: 10.0,
    fromRearWall: 16.9,
    fromRearWallList: Object.freeze([16.9, 24.9, 32.9]),
    fromBack: 18.9,
    fromBackList: Object.freeze([18.9, 26.9, 34.9]),
    fromFrontList: Object.freeze([26.6, 34.6, 42.6]),
    pitch: 8.0,
  }),
  weightBudgetG: Object.freeze({
    recommendedMax: 45,
    hardWarningMax: 60,
    stockDeviceG: 187.2,
    plaDensityGPerCm3: 1.24,
  }),
});

export const K151_KEEP_OUT_ZONES = Object.freeze([
  { id: 'front-screen', label: '正面 2.0 寸屏与电容触控', face: 'front', required: true },
  { id: 'front-camera', label: '前置 GC0308 摄像头、双麦与光感', face: 'front', required: true },
  { id: 'left-cores3-io', label: '屏幕左侧电源键、USB-C 口与 PIN / 扩展口（前段 15mm 全退让）', face: 'left', required: true },
  { id: 'right-speaker', label: '屏幕右侧 M5 扬声器声孔（前段 15mm 开窗）', face: 'right', required: true },
  { id: 'top-touch', label: '顶部 32mm 三区电容触控板 (Si12T)', face: 'top', required: true },
  { id: 'back-grove', label: '背面双 Grove 与底座 USB-C 口', face: 'back', required: true },
  { id: 'bottom-neck', label: '底部颈部与 Y 轴 5~85° 舵机摆动包络', face: 'bottom', required: true },
]);

export const OFFICIAL_STL_PARTS = Object.freeze([
  { name: 'StackChan-MainBody.stl', role: '头部原生外壳（套壳贴合基准）', sizeMm: [54.0, 46.7, 54.0] },
  { name: 'StackChan-Base.stl', role: '底座外壳', sizeMm: [48.0, 56.0, 11.1] },
  { name: 'StackChan-BaseCover.stl', role: '底座盖板', sizeMm: [44.4, 52.4, 3.15] },
  { name: 'StackChan-ServoBody.stl', role: '内部舵机支架', sizeMm: [46.5, 46.0, 35.8] },
  { name: 'StackChan-ServoArm.stl', role: '舵机摆臂', sizeMm: [4.5, 24.0, 14.0] },
].map(item => Object.freeze({
  ...item,
  url: `https://cdn.jsdelivr.net/gh/m5stack/M5_Hardware@master/Products/K151_StackChan/Structures/${item.name}`,
  rawUrl: `https://raw.githubusercontent.com/m5stack/M5_Hardware/master/Products/K151_StackChan/Structures/${item.name}`,
})));

const WORKSHOP_RAW_CDN = 'https://cdn.jsdelivr.net/gh/sephxu/stackchan-workshop@main';
export const WORKSHOP_SHELL_RESOURCES = Object.freeze({
  repoUrl: 'https://github.com/sephxu/stackchan-workshop',
  onlineShellWorkbenchUrl: 'https://sephxu.github.io/stackchan-workshop/shell.html',
  files: Object.freeze([
    { path: 'src/shell-spec.js', role: 'K151 实测基准尺寸、乐高孔坐标与避让区常量' },
    { path: 'scripts/blender/build_exo01_blender.py', role: 'Blender 5.x EXO-01 实体建模、自动拉取原厂 STL 与 3D BVH 碰撞/扫掠审计范例' },
    { path: 'scripts/pack-blender-3mf.mjs', role: '单色一盘（含拓竹 P1S 逐件支撑）与多色双盘 3MF 1.2 打包脚本' },
    { path: 'scripts/bambu-p1s-preset.json', role: 'Bambu Lab P1S (0.4mm / PLA / 3壁 / 15% Gyroid / 树状支撑) 完整工程参数基准' },
    { path: 'scripts/validate-shell.mjs', role: '命令行 STL/3MF 水密拓扑、毫米包络与侧边 IO 避让校验器' },
    { path: 'src/shell-codec.js', role: '纯 JS 标准 3MF 1.2 与拓竹 BambuStudio:3mfVersion 编码/解析库' },
    { path: 'src/shell-validator.js', role: '水密流形、浮空壳体、摆盘间距与接口避让几何校验核心' },
  ].map(item => Object.freeze({
    ...item,
    url: `${WORKSHOP_RAW_CDN}/${item.path}`,
  }))),
});

export const SHELL_MODE_INFO = Object.freeze({
  id: 'slip-on',
  label: '原生壳叠加套壳',
  summary: '免拆机直接套在 K151 原生外壳外，后段通过公差间隙与两侧 LEGO 孔定位销固定，前段完整避让屏幕侧边电源键、USB-C 与 PIN 口。',
  defaultClearanceMm: 0.4,
  defaultWallMm: 2.0,
});
