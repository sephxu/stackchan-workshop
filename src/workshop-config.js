export const ACTIVITY = Object.freeze({
  id: 'cores3-workshop-20261125-async',
  release: '2026-11-25-stackchan-async-vision',
  device: 'M5StackChan CoreS3 成品',
  host: '活动扩展 Host · 后台视觉版（2026-11-25）',
  sdk: '10.1.0', hostApi: 2, xs: '17.9.2',
  modBudget: 256 * 1024,
  yawDegrees: [-20, 20], pitchDegrees: [10, 30],
});

export const HOST_FIRMWARE = Object.freeze({
  manifestUrl: './downloads/host/2026-11-25/manifest.json',
  baseDir: './downloads/host/2026-11-25/',
  officialFlashUrl: 'https://stack-chan.github.io/stack-chan/web/flash/',
  officialDocsUrl: 'https://github.com/stack-chan/stack-chan/blob/v2.1.0/firmware/docs/flashing-firmware.md',
  extendedRepoUrl: 'https://github.com/sephxu/stackchan-workshop/tree/main/firmware/face-tracking',
  validationDocUrl: 'https://github.com/sephxu/stackchan-workshop/blob/main/docs/device-validation.md',
});

export const TEMPLATES = Object.freeze({
  grok: { name: 'Grok Bot', archive: `./downloads/grok/grok.xsa?release=${ACTIVITY.id}`, source: `./downloads/grok/grok-template.zip?release=${ACTIVITY.id}`, onboard: false,
    idea: '黑色正圆团，两只白色胶囊眼，无嘴。保留简洁轮廓，为四种心情设计不同眼神。' },
  owl: { name: '略懂鸮', archive: `./downloads/owl/owl.xsa?release=${ACTIVITY.id}`, source: `./downloads/owl/owl-template.zip?release=${ACTIVITY.id}`, onboard: true,
    idea: '沿用略懂鸮不对称的眼睛与小喙，保留辨识度，设计开心、被打扰和犯困的表情变化。' },
  kunkun: { name: '困困鱼', archive: './downloads/kunkun.xsa', source: './downloads/kunkun-template.zip', onboard: false },
});
