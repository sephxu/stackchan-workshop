import { installActivityMod, installWorkshopHost } from './device-install.js';
import { ACTIVITY, HOST_FIRMWARE, TEMPLATES } from './workshop-config.js';

export function mountDeviceInstall({ getRecord }) {
  const $ = id => document.getElementById(id);
  let busy = false, mode = 'mod', snapshot = null, profile = null, installed = false;
  const stages = {
    downloading: '正在下载定制 Host 镜像（约 8.6 MB）…',
    'verifying-bundle': '正在校验三段镜像 SHA-256 与分区表…',
    connecting: '正在连接设备…',
    checking: '正在检查固件与分区…',
    writing: '正在写入设备…',
    verifying: '正在读回校验…',
    restarting: '正在重启设备…',
    'awaiting-screen': '写入已校验，等待屏幕显示角色。',
    'host-ready': '定制 Host 写入已校验并重启。待屏幕点亮后，可直接切回「刷入角色 MOD」安装略懂鸮、虚空旅人或 Grok Bot。',
  };

  function setBusy(value) {
    busy = value;
    $('device-close').disabled = value;
    $('device-install').disabled = value || !navigator.serial || !snapshot;
    if ($('device-host-install')) $('device-host-install').disabled = value || !navigator.serial;
    if ($('device-tab-mod')) $('device-tab-mod').disabled = value || !snapshot;
    if ($('device-tab-host')) $('device-tab-host').disabled = value;
    $('device-dialog').setAttribute('aria-busy', String(value));
  }

  function stage(name, progress) {
    $('device-status').dataset.stage = name;
    const label = name === 'writing'
      ? (mode === 'host' ? '正在写入定制 Host（约 8.6 MB，请勿断开 USB）…' : '正在写入 MOD…')
      : (stages[name] ?? name);
    $('device-status').textContent = label;
    $('device-progress').hidden = !busy;
    if (name === 'writing' && Number.isFinite(progress)) $('device-progress').value = progress;
    else $('device-progress').removeAttribute('value');
  }

  function setMode(nextMode) {
    if (busy) return;
    mode = nextMode === 'host' ? 'host' : 'mod';
    const isHost = mode === 'host';
    $('device-tab-mod').classList.toggle('active', !isHost);
    $('device-tab-mod').setAttribute('aria-selected', String(!isHost));
    $('device-tab-host').classList.toggle('active', isHost);
    $('device-tab-host').setAttribute('aria-selected', String(isHost));
    $('device-mod-pane').hidden = isHost;
    $('device-host-pane').hidden = !isHost;
    if (isHost) {
      $('device-title').textContent = '刷入工坊定制 Host';
      $('device-info').textContent = `${ACTIVITY.host} · ESP32-S3 · SDK ${ACTIVITY.sdk} / Host API ${ACTIVITY.hostApi} · XS ${ACTIVITY.xs}`;
      stage(navigator.serial
        ? '仅写入 bootloader / 分区表 / factory 应用（约 8.6 MB，不清空 NVS），让新机具备板载人脸跟随与交互优化。'
        : '请在桌面 Chrome / Edge 中连接设备。');
    } else {
      const roleName = snapshot ? (TEMPLATES[snapshot.character]?.name ?? snapshot.record.name) : '当前 MOD';
      $('device-title').textContent = '刷入 ' + roleName;
      $('device-info').textContent = `ESP32-S3 · SDK ${ACTIVITY.sdk} / Host API ${ACTIVITY.hostApi} · XS ${ACTIVITY.xs}`;
      stage(navigator.serial
        ? '等待连接兼容的 Stack-chan 设备。仅刷入当前 MOD，刷写期间设备暂不可交互。'
        : '请在桌面 Chrome / Edge 中连接设备。');
    }
    $('device-progress').hidden = true;
    setBusy(false);
  }

  function openDialog(initialMode = 'mod') {
    const current = getRecord();
    if (initialMode === 'mod' && (!current?.ready || !current.record)) return;
    snapshot = current?.ready && current.record
      ? { ...current, record: { ...current.record, bytes: current.record.bytes.slice() } }
      : null;
    installed = false;
    $('device-custom-review').hidden = !snapshot || snapshot.character !== 'custom';
    $('device-review').checked = false;
    $('device-confirm').hidden = true;
    $('device-checks').hidden = true;
    for (const check of $('device-checks').querySelectorAll('input')) check.checked = false;
    $('device-follow-check').hidden = !snapshot || !TEMPLATES[snapshot.character]?.onboard;
    $('device-log').textContent = '';
    if ($('device-host-bar')) $('device-host-bar').dataset.highlight = 'false';
    $('device-install').textContent = '连接并刷入';
    if ($('device-host-install')) $('device-host-install').textContent = '连接并刷入定制 Host';
    if ($('device-host-confirm')) $('device-host-confirm').checked = false;
    if ($('device-host-next-mod')) $('device-host-next-mod').hidden = true;
    setMode(initialMode);
    $('device-dialog').showModal();
  }

  $('open-device').addEventListener('click', () => openDialog('mod'));
  $('open-host-flash')?.addEventListener('click', () => openDialog('host'));
  $('device-tab-mod')?.addEventListener('click', () => { if (snapshot) setMode('mod'); });
  $('device-tab-host')?.addEventListener('click', () => setMode('host'));
  $('device-switch-host')?.addEventListener('click', () => setMode('host'));
  $('device-host-next-mod')?.addEventListener('click', () => { if (snapshot) setMode('mod'); });

  $('device-close').addEventListener('click', () => $('device-dialog').close());
  $('device-dialog').addEventListener('cancel', event => { if (busy) event.preventDefault(); });

  $('device-install').addEventListener('click', async () => {
    if (busy || !snapshot || !navigator.serial) return;
    if (snapshot.character === 'custom' && !$('device-review').checked) {
      stage('请先核对自定义 MOD 的依赖与动作范围。'); return;
    }
    setBusy(true); installed = false;
    $('device-confirm').hidden = true; $('device-checks').hidden = true;
    stage('connecting');
    try {
      // Request from this click, before network awaits lose user activation.
      const port = await navigator.serial.requestPort({ filters: [{ usbVendorId: 0x303a, usbProductId: 0x1001 }] });
      const [tools, response] = await Promise.all([
        import(/* @vite-ignore */ new URL('./tools/editor/esptool-installer.mjs', document.baseURI).href),
        fetch('./downloads/activity/profile.json', { cache: 'no-store' }),
      ]);
      if (!response.ok) throw new Error('活动固件配置加载失败，请重新打开页面。');
      profile = await response.json();
      await installActivityMod({ archive: snapshot.record.bytes, profile, port,
        loaderFactory: tools.createEsptoolLoader, installer: tools.installModToDevice,
        onStage: stage,
        onDevice({ partition, firmware, accepted }) {
          const hostNote = accepted.extendedHost
            ? profile.nativeModules.join(', ')
            : '通用兼容 Host（无原生跟随扩展）';
          $('device-info').textContent = `${firmware.version} · xs ${(partition.size / 1024).toFixed(0)} KiB · ${hostNote}`;
          $('device-follow-check').hidden = !(TEMPLATES[snapshot.character]?.onboard && accepted.extendedHost);
          if ($('device-host-bar') && !accepted.extendedHost) $('device-host-bar').dataset.highlight = 'true';
        },
        onLog(line) { $('device-log').textContent = ($('device-log').textContent + line + '\n').split('\n').slice(-50).join('\n'); },
        onPrompt(message) { $('device-log').textContent += message + '\n'; },
      });
      installed = true;
      $('device-confirm').hidden = false;
      $('device-install').textContent = '重新连接刷入';
    } catch (error) {
      const message = /Failed to fetch|dynamically imported|NetworkError/.test(error.message)
        ? '安装工具加载失败，请刷新页面后重试。'
        : /大きすぎ|パーティション.*小さ/.test(error.message)
          ? 'MOD 超过设备的实际分区容量，请缩小运行包。'
          : /[\u4e00-\u9fff]/.test(error.message) ? error.message : '连接或写入失败，请重试或交维护人员处理。';
      stage(error.name === 'NotFoundError' ? '已取消连接，未写入 MOD。' : '安装未完成：' + message);
      $('device-status').dataset.stage = 'error';
      if ($('device-host-bar') && /基础固件|パーティション|Host/.test(error.message)) {
        $('device-host-bar').dataset.highlight = 'true';
      }
      $('device-log').textContent += '\n' + error.message + '\n未自动更新基础固件。若屏幕没有恢复，请按设备复位键后重试，或交维护人员处理。';
    } finally {
      setBusy(false); $('device-progress').hidden = true;
    }
  });

  $('device-host-install')?.addEventListener('click', async () => {
    if (busy || !navigator.serial) return;
    if (!$('device-host-confirm')?.checked) {
      stage('请先勾选确认设备为 M5StackChan CoreS3 成品（3.3V 启动板）。');
      return;
    }
    setBusy(true);
    if ($('device-host-next-mod')) $('device-host-next-mod').hidden = true;
    stage('connecting');
    try {
      // Request WebSerial port synchronously on click before fetching binaries!
      const port = await navigator.serial.requestPort({ filters: [{ usbVendorId: 0x303a, usbProductId: 0x1001 }] });
      stage('downloading');
      const [tools, manifestRes] = await Promise.all([
        import(/* @vite-ignore */ new URL('./tools/editor/esptool-installer.mjs', document.baseURI).href),
        fetch(HOST_FIRMWARE.manifestUrl, { cache: 'no-store' }),
      ]);
      if (!manifestRes.ok) throw new Error('定制 Host 清单加载失败，请刷新重试。');
      const manifest = await manifestRes.json();
      const images = {};
      await Promise.all(manifest.parts.map(async part => {
        const res = await fetch(HOST_FIRMWARE.baseDir + part.file, { cache: 'no-store' });
        if (!res.ok) throw new Error(`定制 Host 镜像下载失败：${part.file}`);
        images[part.file] = new Uint8Array(await res.arrayBuffer());
      }));

      await installWorkshopHost({
        manifest,
        images,
        port,
        tools,
        onStage: stage,
        onDevice({ chip, currentFirmware, targetFirmware, xsPartition }) {
          $('device-info').textContent = `${chip} · ${currentFirmware?.version || '出厂/未知'} → ${targetFirmware.version} · xs ${(xsPartition.size / 1024).toFixed(0)} KiB`;
        },
        onLog(line) { $('device-log').textContent = ($('device-log').textContent + line + '\n').split('\n').slice(-60).join('\n'); },
      });

      $('device-status').dataset.stage = 'ready';
      $('device-host-install').textContent = '重新连接刷入定制 Host';
      if (snapshot && $('device-host-next-mod')) $('device-host-next-mod').hidden = false;
    } catch (error) {
      const message = /Failed to fetch|dynamically imported|NetworkError/.test(error.message)
        ? '安装工具或镜像加载失败，请刷新页面后重试。'
        : /[\u4e00-\u9fff]/.test(error.message) ? error.message : '连接或写入失败，请重试或交维护人员处理。';
      stage(error.name === 'NotFoundError' ? '已取消连接，未写入 Host。' : '刷入未完成：' + message);
      $('device-status').dataset.stage = 'error';
      $('device-log').textContent += '\n' + error.message + '\n若设备尚未恢复显示，请按复位键后重试，或用官方标准 Host 恢复。';
    } finally {
      setBusy(false); $('device-progress').hidden = true;
    }
  });

  $('device-confirm').addEventListener('click', () => {
    if (!installed) return;
    stage('设备已就绪（屏幕由你确认）。');
    $('device-status').dataset.stage = 'ready';
    $('device-confirm').hidden = true;
    $('device-checks').hidden = false;
  });
}
