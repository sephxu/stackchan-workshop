import { ACTIVITY, HOST_FIRMWARE, TEMPLATES } from './workshop-config.js';
import { TEMPLATE_REPOSITORY, TEMPLATE_VERSION, TEMPLATE_DOWNLOADS } from './template-resources.js';

function downloads(key, label) {
  const d = TEMPLATE_DOWNLOADS[key] ?? TEMPLATE_DOWNLOADS.grok;
  return [label + '源码 ZIP：' + d.sourceUrl, '源码 SHA-256：' + d.sourceSha256,
    '源码备用直链：' + d.sourceFallbackUrl, '原始运行包：' + d.archiveUrl,
    '运行包 SHA-256：' + d.archiveSha256, '运行包备用直链：' + d.archiveFallbackUrl];
}

export const DIY_DEFAULTS = {
  template: 'grok', environment: 'activity',
  idea: TEMPLATES.grok.idea,
  deviceModel: ACTIVITY.device, hostVersion: ACTIVITY.host,
  references: '', fourStates: true, followGaze: true, onboardFollow: false,
};
export const DIY_SOURCES = [
  {label:'官方项目 · v2.1.0',url:'https://github.com/stack-chan/stack-chan/tree/v2.1.0'},
  {label:'MOD 接口与坐标约定',url:'https://github.com/stack-chan/stack-chan/blob/v2.1.0/firmware/docs/api.md'},
  {label:'能力接口类型定义',url:'https://github.com/stack-chan/stack-chan/blob/v2.1.0/firmware/host/app/capabilities.ts'},
  {label:'浏览器构建、兼容与安装',url:'https://github.com/stack-chan/stack-chan/blob/v2.1.0/web/editor/README.md'},
  {label:'官方编译器与模拟器',url:'https://stack-chan.github.io/stack-chan/web/'},
  {label:'官方 Host 一键网页刷入（v2.1.0）',url:HOST_FIRMWARE.officialFlashUrl},
  {label:'工坊扩展 Host（人脸跟随 / 轻晃 / 短触）',url:HOST_FIRMWARE.extendedRepoUrl},
  {label:'Host / MOD 与设备安装',url:HOST_FIRMWARE.officialDocsUrl},
  {label:'图片角色与精灵分层',url:'https://github.com/stack-chan/stack-chan/blob/v2.1.0/firmware/docs/0002-image-face.md'},
];

export function makeDiyPrompt(input = {}) {
  const s = { ...DIY_DEFAULTS, ...input };
  const template = TEMPLATES[s.template] ?? TEMPLATES.grok;
  const activity = s.environment === 'activity';
  const capabilities = { version: 1, buttons: s.fourStates ? {a:'摸摸头',b:'轻晃一下',c:'打个盹'} : {},
    ...(s.fourStates ? {states:'workshop-v1'} : {}), ...(s.followGaze ? {gaze:'touch-v1'} : {}) };
  return [
    '你是我的 Stack-chan MOD 开发 Agent。请实际修改、构建并运行角色，交付 .xsa 与完整源码；不要只交设计稿或网页动画。',
    '', '【角色与模板】', (Object.hasOwn(input, 'idea') ? s.idea.trim() : template.idea) || template.idea,
    `起点：${template.name}。模板版本：${TEMPLATE_VERSION}；仓库：${TEMPLATE_REPOSITORY}。`,
    ...downloads(s.template, template.name + '：'),
    ...(s.onboardFollow && s.template !== 'owl' ? downloads('owl', '板载跟随依赖（只复用调度，保留当前角色形象）：') : []),
    '优先读取我已提供的源码。未附源码时主动下载上述源码 ZIP，校验 SHA-256 后解压，先读 README.md、manifest.json 和构建入口，再开始修改。原始 .xsa 用作基线预览，不能代替源码。',
    '主下载失败时尝试备用直链；两者都不可访问时说明原因并请我提供源码包，不假装已读取、不凭空替换模板。保留工程中已有修改。',
    '参考素材：' + (s.references.trim() || '暂无，按文字描述制作。'),
    '素材路径不会自动附带文件；需要的图片/GIF由我另外提供。',
    '', '【运行环境】',
    activity
      ? `活动设备：${ACTIVITY.device}；${ACTIVITY.host}（基于社区 v2.1.0，SDK ${ACTIVITY.sdk} / Host API ${ACTIVITY.hostApi} / XS ${ACTIVITY.xs}）。这是准备好的活动配置，不代表连接设备已经匹配。`
      : `其他设备：${s.deviceModel.trim() || 'Stack-chan 成品，具体主控未确认'}；基础固件：${s.hostVersion.trim() || '未确认'}。先完成模拟器版，列出实机缺口，不套用活动设备容量、限位或启动修正。`,
    '出厂固件、社区 Host、MOD、SDK/XS 是不同层次。普通 .xsa 不能增加 C/C++ 原生模块，也不能直接装进任意出厂固件。',
    '', '【允许修改与限制】',
    '本期只做形象、表情、动画和本地交互；不接机器人 LLM / Agent 服务、云端推理、API Key 或远程账号。',
    activity
      ? '活动包体预算不超过256 KiB（262144字节），编译为XS 17.9.2。浏览器预览8 MB不是实机容量；安装仍要读取真实xs分区及活动固件标识。不通过整片擦除或扩大分区解决包体问题。'
      : '实机包体预算以实际分区表为准；浏览器8 MB只适用于预览。核对芯片、Host API、SDK/XS及模块依赖后再判断兼容。',
    '不修改基础固件、bootloader、Flash电压、eFuse、舵机EEPROM或校准。环境不符交给活动维护人员，不自动刷写或升级设备。',
    '优先只改形象和表情层，保留输入、状态机、资源释放及通信调度。图片/GIF是包内素材；GIF需明确转帧、内存、帧率和包体预算，整图不会自动获得独立眼神。',
    '', '【交互规则】',
    s.fourStates
      ? '沿用四状态模板：idle待机、happy开心、disturbed被打扰、sleepy犯困。摸头开心3.5秒；清醒时点脸或轻晃被打扰3秒；犯困时点脸唤醒。连续事件重置计时，避免旧定时器覆盖新状态。A=pet、B=shake、C=sleep仅是模拟输入，不是三个实体按键。'
      : '四状态不是平台硬性格式。先列出角色状态与事件映射，再实现；按钮按实际功能命名。',
    '顶部触摸、屏幕、IMU和按钮绑定前判空；拖动不误触点脸，屏幕外释放只结束跟随。持续看到人脸计为活动时不自动犯困，保留手动睡眠入口。',
    s.followGaze
      ? '实现鼠标/触屏方向跟随、平滑与回正，眼睛需可独立控制。网页方向范围-1..1，对应屏幕(160+x*110,132+y*70)；这是模拟输入，不能当作摄像头验收。'
      : s.onboardFollow ? '不声明鼠标跟随，保留板载方向输入接口。' : '不要求眼神跟随，不声明gaze:touch-v1，也不自动实现鼠标跟随。',
    ...(s.onboardFollow ? [
      '', '【板载人脸跟随】',
      '复用略懂鸮模板的camera-follow、face-follow、状态机及通信/绘制调度。若起点是Grok Bot，保留它的形象并接到该调度；该组合需独立验收，不继承略懂鸮的实测结论。',
      '先确认Host有原生face-detector和摄像头能力；活动Host另有可选input.imu.configure。缺失时明确手动降级，不在MOD中假造模块或擅自重建Host。',
      '仅检测人脸位置，不识别人物身份；影像只在设备临时内存中处理，不保存、不上传、不写入共享日志。官方MediaPipe BLE是浏览器侧方案，不能替代板载验收。',
      activity
        ? '保留模板水平±20°、物理俯仰10–30°、水平速度上限22°/秒和丢失1.4秒后缓慢回中；不扩大范围、不盲扫。API用弧度，俯仰符号按模板映射，不直接照抄物理角。'
        : '其他/未知设备不能套用活动板角度与引脚；先用合成输入预演，再由维护人员确认限幅、方向与环境。',
      '沿用后台begin/poll：复制到原生私有快照后释放相机帧，后台线程不持有JS缓冲或调用XS，禁止并发提交，关闭等待任务结束再释放。取景与检测分开，原生copyPixels转换RGB565；旧Host只有同步detect时明确降级，不称为后台版。',
      '直接camera.capture在取图后恢复TouchPanel，不用整段camera.start会话让摸头一直暂停。等待舵机ACK时暂缓新任务与重绘；状态变化先绘制并留刷新窗口，再派发新动作。保留超时、失败停头和关闭释放，不取消ACK掩盖错误。',
      '使用原生遮罩、缓存和局部刷新，不逐帧做昂贵JS多边形裁剪。Piu纹理用固定地址缓冲区（如SharedArrayBuffer）并核对RGB565字节序。晃动配置只用Host现有接口，关闭时恢复；验证自主转头不误触晃动。',
      '官方WASM缺少原生模块时只验证手动状态及降级。真实人脸框、眼睛/头部方向、丢失回中和多输入共存须单独在设备验收；另测短触、菜单和取景退出。调度间隔、推理耗时与绘制回调不等于LCD帧率；不承诺手机视频级取景。',
    ] : ['本次不默认加入板载人脸跟随；鼠标/触屏跟随不等于已经具备板载人物跟随。']),
    '', '【实现与验收】',
    '活动页在预览区提供“刷入设备”：点击“连接并刷入”后只更新当前MOD，等待校验和重启，确认实物屏幕已显示后再体验；页面预览按钮不直接控制实物。',
    '通过onContextCreated(robot)获得robot.ui、robot.face、robot.motion和robot.input能力。关闭MOD时恢复处理器与传感器配置，释放计时器、相机帧和动作控制。',
    '先读README和manifest.json，使用固定版本官方Moddable编译链、浏览器编译器或mod-builder构建。最终.xsa装入真实官方WASM Host，检查原生画面、事件、持续表情、重复输入、闲置/唤醒及关闭；HTTP 200或文件头合法不等于运行通过。',
    ...(template === TEMPLATES.grok ? [
      '每次修改后在模板目录运行 `node build.mjs && node preview.mjs`（先 `npm install`；依赖只有 playwright-core，不带浏览器）。查看 preview.png 和终端里的检查结果，全部通过再交卷。六宫格依次是待机、开心、被打扰、犯困、向左看、向右看。轮廓检查是颜色和距离启发式，仍须目视图片。只有 Safari 的 Mac 无法这样无界面运行，需安装 Chrome / Edge，或允许下载 Chromium。',
    ] : []),
    '设备分开验收摸头、戳脸、轻晃，以及它们与跟随共存；记录Host/MOD哈希及已测/未测项。没有实物就写实机待验收。安装和物理动作需得到我针对该设备的明确授权；不为预览擅自连接USB。',
    '', '【活动网站声明】',
    "在onContextCreated输出：trace('[stackchan-mod] '+JSON.stringify(" + JSON.stringify(capabilities) + ")+ '\\n'); buttons按真实功能填，未绑定的按键省略；这是活动约定，声明不会自动实现行为。",
    ...(s.fourStates ? ['states:"workshop-v1"对应A=pet（摸头开心）、B=shake（被打扰）、C=sleep（犯困）；变化输出[workshop]后接含state/enteredAt/lastActivity的JSON；动画可输出[workshop-tick]后接含state/time/gaze的JSON。'] : []),
    ...(s.followGaze ? ['gaze:"touch-v1"只声明已实现的触摸方向跟随，不代表人脸检测。'] : []),
    '', '【交付】',
    '角色名.xsa；完整源码/素材、manifest.json及可复现构建方式；包体和SHA-256；Host/SDK/XS及模块依赖；操作说明、素材来源许可；模拟器证据与实机待验收项。参与者只交MOD，基础固件和恢复包由主办方维护。',
    ...(template === TEMPLATES.grok ? [
      'Grok 模板还要有一次通过的本地预览。设计稿、网页动画，或 preview.png 和检查没有通过的包，都不算交付。',
    ] : []),
    '', '【官方参考】', ...DIY_SOURCES.map(item => item.label + '：' + item.url),
  ].join('\n');
}
