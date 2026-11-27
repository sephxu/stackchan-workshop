import { inspectModArchive } from './mod-archive.js';

export async function sha256(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function validateActivityDevice({ archive, profile, device, header }) {
  const info = inspectModArchive('role.xsa', archive);
  if (info.version.join('.') !== profile.xs) throw new Error(`请用活动工具重建为 XS ${profile.xs}。`);
  if (!/ESP32[- ]?S3/i.test(String(device.chip))) throw new Error('连接的不是活动使用的 ESP32-S3 设备。');
  if (device.firmware?.moddableVersion !== profile.sdk || device.firmware?.hostApiVersion !== profile.hostApi)
    throw new Error('设备基础固件不匹配，请交由维护人员准备活动固件。');
  if (!(header instanceof Uint8Array) || await sha256(header) !== profile.appHeaderSha256)
    throw new Error('未识别为已准备的活动固件，不能确认原生模块；请交由维护人员处理。');
  if (archive.byteLength > Math.min(profile.modBudget, device.partition.size))
    throw new Error(`MOD 超过可用容量（本次 ${archive.byteLength} 字节，设备分区 ${device.partition.size} 字节）。`);
  return { ...info, partitionBytes: device.partition.size, profile: profile.id };
}

// Reuse the official installer, with activity-specific preflight and observable
// stages. All dependencies are injectable so tests never need a real robot.
export async function installActivityMod({ archive, profile, port, loaderFactory, installer,
  onStage = () => {}, onDevice = () => {}, onLog = () => {}, onPrompt = () => {} }) {
  let header, loader, resetAttempted = false, written = false;
  const factory = async options => {
    loader = await loaderFactory(options);
    const wrapped = {
      ...loader,
      async main(...args) { onStage('connecting'); return loader.main(...args); },
      async readFlash(address, size, ...args) {
        onStage(written ? 'verifying' : 'checking');
        const bytes = await loader.readFlash(address, size, ...args);
        if (!written && size === 256) header = bytes;
        return bytes;
      },
      async writeFlash(options) {
        written = true; onStage('writing', 0);
        return loader.writeFlash(options);
      },
      async resetToRunApp() {
        resetAttempted = true; onStage('restarting');
        return loader.resetToRunApp();
      },
      transport: { async disconnect() {
        // Even a rejected preflight entered the bootloader: attempt to return
        // the existing MOD to normal operation before releasing the port.
        if (!resetAttempted) {
          try { await wrapped.resetToRunApp(); }
          catch { onPrompt('请按设备复位键恢复运行；没有自动更换基础固件。'); }
        }
        await loader.transport?.disconnect?.();
      } },
    };
    return wrapped;
  };
  const result = await installer(factory, port, archive, {
    verify: true, onLog, onPrompt,
    onProgress(value) { onStage('writing', value); },
    async onPreflight(device) {
      const accepted = await validateActivityDevice({ archive, profile, device, header });
      onDevice({ ...device, accepted });
      return true;
    },
  });
  if (result.status !== 'installed' || !result.verified) throw new Error('安装未完成或未通过写入校验。');
  onStage('awaiting-screen');
  return result;
}
