// Official M5Stack K151 StackChan structural dimensions for DIY shell design.
// Verified against https://docs.m5stack.com/zh_CN/StackChan, Model_Size.pdf,
// and m5stack/M5_Hardware/Products/K151_StackChan/Structures/*.stl.

export const K151_SPECS = Object.freeze({
  productName: 'M5Stack StackChan (SKU: K151)',
  docsUrl: 'https://docs.m5stack.com/zh_CN/StackChan',
  sizePdfUrl: 'https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1205/Model_Size.pdf',
  structuresRepoUrl: 'https://github.com/m5stack/M5_Hardware/tree/master/Products/K151_StackChan/Structures',
  overallMm: Object.freeze({ width: 54.0, height: 70.5, depth: 61.5 }),
  headMm: Object.freeze({ width: 54.0, height: 54.0, depth: 61.5, cornerRadius: 4.0 }),
  mainBodyStlMm: Object.freeze({ width: 54.0, height: 54.0, depth: 46.7 }),
  coreS3FrontMm: Object.freeze({ width: 54.0, height: 54.0, depth: 14.8, bezelProtrusion: 2.0 }),
  baseMm: Object.freeze({ width: 48.0, height: 11.1, footHeight: 8.0, depth: 56.0 }),
  neckClearanceMm: Object.freeze({ height: 5.4, pitchSafeDeg: [5, 85] }),
  screenOpeningMm: Object.freeze({ width: 43.0, height: 34.0, centerYOffset: 4.5 }),
  cameraSensorZoneMm: Object.freeze({ width: 32.0, height: 10.0, centerYOffset: -16.5 }),
  topTouchPadMm: Object.freeze({ width: 32.0, depth: 44.0, sideMargin: 11.0, maxCoverThickness: 1.5 }),
  legoHolesMm: Object.freeze({
    countPerSide: 3,
    diameter: 4.8,
    pinDiameter: 4.65,
    fromTop: 10.0,
    fromBack: 16.9,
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
  { id: 'top-touch', label: '顶部 32mm 三区电容触控板 (Si12T)', face: 'top', required: true },
  { id: 'right-io', label: '右侧电源键、USB-C 与 microSD 槽', face: 'right', required: true },
  { id: 'left-speaker', label: '左侧扬声器声孔与散热', face: 'left', required: false },
  { id: 'back-grove', label: '背面双 Grove 与底座 USB-C 口', face: 'back', required: true },
  { id: 'bottom-neck', label: '底部颈部与 Y 轴 5~85° 舵机摆动包络', face: 'bottom', required: true },
]);

export const OFFICIAL_STL_PARTS = Object.freeze([
  { name: 'StackChan-MainBody.stl', role: '头部主体外壳（替换壳基准）', sizeMm: [54.0, 46.7, 54.0] },
  { name: 'StackChan-Base.stl', role: '底座外壳', sizeMm: [48.0, 56.0, 11.1] },
  { name: 'StackChan-BaseCover.stl', role: '底座盖板', sizeMm: [44.4, 52.4, 3.15] },
  { name: 'StackChan-ServoBody.stl', role: '内部舵机支架', sizeMm: [46.5, 46.0, 35.8] },
  { name: 'StackChan-ServoArm.stl', role: '舵机摆臂', sizeMm: [4.5, 24.0, 14.0] },
  { name: 'StackChan-LightGuideBar-A.stl', role: '侧边 RGB 导光条 A', sizeMm: [5.0, 31.0, 5.32] },
  { name: 'StackChan-LightGuideBar-B.stl', role: '侧边 RGB 导光条 B', sizeMm: [5.0, 31.0, 5.32] },
].map(item => Object.freeze({
  ...item,
  url: `https://raw.githubusercontent.com/m5stack/M5_Hardware/master/Products/K151_StackChan/Structures/${item.name}`,
})));

export const SHELL_MODES = Object.freeze({
  'slip-on': Object.freeze({
    id: 'slip-on',
    label: '套壳外观',
    summary: '免拆机直接套在 K151 原装外壳外部，靠公差间隙与侧边定位销贴合。',
    defaultClearanceMm: 0.4,
    defaultWallMm: 2.0,
  }),
  replacement: Object.freeze({
    id: 'replacement',
    label: '兼容替换外壳',
    summary: '替换官方 StackChan-MainBody.stl (54×46.7×54mm)，保留 CoreS3 嵌槽与舵机避让。',
    defaultClearanceMm: 0.25,
    defaultWallMm: 2.2,
  }),
});
