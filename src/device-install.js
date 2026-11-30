import { inspectModArchive } from './mod-archive.js';

export async function sha256(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function validateActivityDevice({ archive, profile, device, header }) {
  const info = inspectModArchive('role.xsa', archive);
  if (profile?.xs && info.version.join('.') !== profile.xs) {
    throw new Error(`请用兼容工具重建为 XS ${profile.xs}。`);
  }
  if (!/ESP32[- ]?S3/i.test(String(device.chip))) {
    throw new Error('连接的不是支持的 ESP32-S3 设备。');
  }
  if (device.firmware?.moddableVersion !== profile.sdk || device.firmware?.hostApiVersion !== profile.hostApi) {
    throw new Error(`设备基础固件不兼容（需要 SDK ${profile.sdk} / Host API ${profile.hostApi}）。`);
  }
  if (archive.byteLength > device.partition.size) {
    throw new Error(`MOD 超过可用容量（本次 ${archive.byteLength} 字节，设备分区 ${device.partition.size} 字节）。`);
  }
  const extendedHost = header instanceof Uint8Array
    && Boolean(profile?.appHeaderSha256)
    && await sha256(header) === profile.appHeaderSha256;
  return {
    ...info,
    partitionBytes: device.partition.size,
    profile: profile?.id ?? null,
    extendedHost,
  };
}

// Reuse the official installer, with compatibility preflight and observable
// stages. All dependencies are injectable so tests never need a real robot.
export async function installActivityMod({
  archive,
  profile,
  port,
  loaderFactory,
  installer,
  onStage = () => {},
  onDevice = () => {},
  onLog = () => {},
  onPrompt = () => {},
}) {
  let header;
  let loader;
  let resetAttempted = false;
  let written = false;

  const factory = async options => {
    loader = await loaderFactory(options);
    const wrapped = {
      ...loader,
      async main(...args) {
        onStage('connecting');
        return loader.main(...args);
      },
      async readFlash(address, size, ...args) {
        onStage(written ? 'verifying' : 'checking');
        const bytes = await loader.readFlash(address, size, ...args);
        if (!written && size === 256) header = bytes;
        return bytes;
      },
      async writeFlash(options) {
        written = true;
        onStage('writing', 0);
        return loader.writeFlash(options);
      },
      async resetToRunApp() {
        resetAttempted = true;
        onStage('restarting');
        return loader.resetToRunApp();
      },
      transport: {
        async disconnect() {
          // Even a rejected preflight entered the bootloader: attempt to return
          // the existing MOD to normal operation before releasing the port.
          if (!resetAttempted) {
            try {
              await wrapped.resetToRunApp();
            } catch {
              onPrompt('请按设备复位键恢复运行；没有自动更换基础固件。');
            }
          }
          await loader.transport?.disconnect?.();
        },
      },
    };
    return wrapped;
  };

  const result = await installer(factory, port, archive, {
    verify: true,
    onLog,
    onPrompt,
    onProgress(value) {
      onStage('writing', value);
    },
    async onPreflight(device) {
      const accepted = await validateActivityDevice({ archive, profile, device, header });
      if (!accepted.extendedHost) {
        onPrompt('检测到通用兼容 Host：普通形象 MOD 可正常运行；板载人脸跟随等原生扩展能力需配套扩展 Host。');
      }
      onDevice({ ...device, accepted });
      return true;
    },
  });

  if (result.status !== 'installed' || !result.verified) {
    throw new Error('安装未完成或未通过写入校验。');
  }
  onStage('awaiting-screen');
  return result;
}

export async function validateWorkshopHostBundle({ manifest, images, tools }) {
  if (!manifest?.parts?.length || manifest.parts.length !== 3) {
    throw new Error('扩展 Host 清单无效：必须包含 bootloader、partition-table 与 app 三段镜像。');
  }
  const byName = new Map();
  for (const part of manifest.parts) {
    const bytes = images[part.file];
    if (!(bytes instanceof Uint8Array) || bytes.byteLength !== part.bytes) {
      throw new Error(`镜像大小不匹配：${part.file}`);
    }
    if (await sha256(bytes) !== part.sha256) {
      throw new Error(`镜像 SHA-256 校验失败：${part.file}`);
    }
    byName.set(part.name, { ...part, bytes });
  }
  const boot = byName.get('bootloader');
  const pt = byName.get('partition-table');
  const app = byName.get('app');
  if (!boot || !pt || !app) {
    throw new Error('扩展 Host 缺少必需段（bootloader / partition-table / app）。');
  }
  if (boot.offset !== 0 || boot.bytes.byteLength > 0x8000) {
    throw new Error('bootloader 偏移或长度越界。');
  }
  if (pt.offset !== tools.PARTITION_TABLE_OFFSET || pt.bytes.byteLength > 0x1000) {
    throw new Error('分区表偏移或长度越界（不可覆盖 NVS）。');
  }
  const targetPartitions = tools.parsePartitionTable(pt.bytes);
  const appPartition = tools.findAppPartition(targetPartitions);
  const xsPartition = tools.findXsPartition(targetPartitions);
  if (app.offset !== appPartition.offset) {
    throw new Error(`应用写入偏移 (0x${app.offset.toString(16)}) 与分区表 factory (0x${appPartition.offset.toString(16)}) 不一致。`);
  }
  if (app.bytes.byteLength > appPartition.size) {
    throw new Error(`应用镜像 (${app.bytes.byteLength} B) 超过 factory 分区容量 (${appPartition.size} B)。`);
  }
  const appHeader = app.bytes.subarray(0, tools.ESP_APP_HEADER_SIZE);
  const targetFirmware = tools.parseEspAppDescriptor(appHeader);
  if (!targetFirmware || targetFirmware.moddableVersion !== manifest.sdk || targetFirmware.hostApiVersion !== manifest.hostApi) {
    throw new Error('扩展 Host 应用描述与预期 SDK / Host API 不一致。');
  }
  if (manifest.appHeaderSha256 && await sha256(appHeader) !== manifest.appHeaderSha256) {
    throw new Error('扩展 Host 应用头指纹与清单不匹配。');
  }
  return { boot, pt, app, targetPartitions, appPartition, xsPartition, targetFirmware };
}

// Flash ONLY the three Host segments (bootloader, partition-table, factory app)
// with eraseAll=false so NVS, phy_init, xs and storage partitions stay intact.
export async function installWorkshopHost({
  manifest,
  images,
  port,
  tools,
  onStage = () => {},
  onDevice = () => {},
  onLog = () => {},
}) {
  onStage('verifying-bundle');
  const validated = await validateWorkshopHostBundle({ manifest, images, tools });
  const { boot, pt, app, targetPartitions, xsPartition, targetFirmware } = validated;
  const segments = [boot, pt, app];
  const totalBytes = segments.reduce((sum, s) => sum + s.bytes.byteLength, 0);

  onStage('connecting');
  const esploader = await tools.createEsptoolLoader({ port, onLog });
  let written = false;
  let resetAttempted = false;

  try {
    onLog('[host-flash] 正在连接 ESP32-S3 Bootloader…');
    const chip = await esploader.main();
    onLog(`[host-flash] 已连接芯片: ${chip}`);
    if (!/ESP32[- ]?S3/i.test(String(chip))) {
      throw new Error(`连接的不是支持的 ESP32-S3 设备（检测到 ${chip}）。`);
    }

    onStage('checking');
    let currentFirmware = null;
    try {
      const livePtBytes = await esploader.readFlash(tools.PARTITION_TABLE_OFFSET, tools.PARTITION_TABLE_SIZE);
      const liveParts = tools.parsePartitionTable(livePtBytes);
      const liveApp = liveParts.find(p => p.type === 0x00 && p.subtype === 0x00) ?? liveParts.find(p => p.type === 0x00);
      if (liveApp) {
        const liveHead = await esploader.readFlash(liveApp.offset, tools.ESP_APP_HEADER_SIZE);
        currentFirmware = tools.parseEspAppDescriptor(liveHead);
      }
      onLog(`[host-flash] 当前设备固件: ${currentFirmware?.version || '出厂或未知固件'}，分区数=${liveParts.length}`);
    } catch (probeErr) {
      onLog(`[host-flash] 读取旧分区信息略过: ${probeErr.message}`);
    }

    onDevice({ chip, currentFirmware, targetFirmware, targetPartitions, xsPartition, totalBytes });

    onStage('writing', 0);
    onLog(`[host-flash] 仅写入 3 段 Host（0x0000 / 0x8000 / 0x${app.offset.toString(16)}，eraseAll=false，保留 NVS 与 xs 分区）…`);
    const prefixBytes = [0, boot.bytes.byteLength, boot.bytes.byteLength + pt.bytes.byteLength];
    written = true;
    await esploader.writeFlash({
      fileArray: segments.map(s => ({
        address: s.offset,
        data: tools.bytesToBinaryString(s.bytes),
      })),
      flashSize: 'keep',
      flashMode: 'keep',
      flashFreq: 'keep',
      eraseAll: false,
      compress: true,
      reportProgress(fileIndex, writtenInFile) {
        const done = (prefixBytes[fileIndex] || 0) + writtenInFile;
        onStage('writing', Math.min(1, done / totalBytes));
      },
    });

    onStage('verifying');
    onLog('[host-flash] 正在读回校验 bootloader 头、分区表与 factory 应用头…');
    const [readBoot, readPt, readApp] = [
      await esploader.readFlash(boot.offset, Math.min(tools.ESP_APP_HEADER_SIZE, boot.bytes.byteLength)),
      await esploader.readFlash(pt.offset, pt.bytes.byteLength),
      await esploader.readFlash(app.offset, tools.ESP_APP_HEADER_SIZE),
    ];
    if (!tools.equalBytes(readBoot, boot.bytes.subarray(0, readBoot.length))) {
      throw new Error('bootloader 读回校验不一致，请重新刷入或交维护人员处理。');
    }
    if (!tools.equalBytes(readPt, pt.bytes)) {
      throw new Error('分区表读回校验不一致，请重新刷入或交维护人员处理。');
    }
    if (!tools.equalBytes(readApp, app.bytes.subarray(0, tools.ESP_APP_HEADER_SIZE))) {
      throw new Error('factory 应用头读回校验不一致，请重新刷入或交维护人员处理。');
    }
    onLog(`[host-flash] 读回校验通过 (${targetFirmware.version} · ${manifest.appHeaderSha256.slice(0, 12)}…)`);

    onStage('restarting');
    resetAttempted = true;
    await esploader.resetToRunApp();
    onStage('host-ready');
    return {
      status: 'installed',
      operation: 'host-install',
      verified: true,
      chip,
      version: targetFirmware.version,
      appHeaderSha256: manifest.appHeaderSha256,
    };
  } finally {
    if (!written && !resetAttempted) {
      try {
        await esploader.resetToRunApp();
      } catch {
        // Ignore reset failures when disconnecting after preflight abort.
      }
    }
    await esploader.transport?.disconnect?.();
  }
}
