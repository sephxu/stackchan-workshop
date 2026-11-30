import { installActivityMod } from './device-install.js';
import { ACTIVITY, TEMPLATES } from './workshop-config.js';

export function mountDeviceInstall({ getRecord }) {
  const $ = id => document.getElementById(id);
  let busy = false, snapshot, profile, installed = false;
  const stages = { connecting: '正在连接设备…', checking: '正在检查固件与分区…', writing: '正在写入 MOD…', verifying: '正在读回校验…', restarting: '正在重启设备…', 'awaiting-screen': '写入已校验，等待屏幕显示角色。' };
  function setBusy(value) {
    busy = value;
    $('device-close').disabled = value;
    $('device-install').disabled = value || !navigator.serial;
    $('device-dialog').setAttribute('aria-busy', String(value));
  }
  function stage(name, progress) {
    $('device-status').dataset.stage = name;
    $('device-status').textContent = stages[name] ?? name;
    $('device-progress').hidden = !busy;
    if (name === 'writing' && Number.isFinite(progress)) $('device-progress').value = progress;
    else $('device-progress').removeAttribute('value');
  }
  $('open-device').addEventListener('click', () => {
    const current = getRecord();
    if (!current?.ready || !current.record) return;
    snapshot = { ...current, record: { ...current.record, bytes: current.record.bytes.slice() } };
    installed = false;
    $('device-title').textContent = '刷入 ' + (TEMPLATES[current.character]?.name ?? current.record.name);
    $('device-custom-review').hidden = current.character !== 'custom';
    $('device-review').checked = false;
    $('device-confirm').hidden = true;
    $('device-checks').hidden = true;
    for (const check of $('device-checks').querySelectorAll('input')) check.checked = false;
    $('device-follow-check').hidden = !TEMPLATES[current.character]?.onboard;
    $('device-info').textContent = `ESP32-S3 · SDK ${ACTIVITY.sdk} / Host API ${ACTIVITY.hostApi} · XS ${ACTIVITY.xs}`;
    $('device-log').textContent = '';
    if ($('device-host-bar')) $('device-host-bar').dataset.highlight = 'false';
    $('device-install').textContent = '连接并刷入';
    setBusy(false);
    stage(navigator.serial ? '等待连接兼容的 Stack-chan 设备。仅刷入当前 MOD，刷写期间设备暂不可交互。' : '请在桌面 Chrome / Edge 中连接设备。');
    $('device-progress').hidden = true;
    $('device-dialog').showModal();
  });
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
      const port = await navigator.serial.requestPort({ filters: [{usbVendorId:0x303a,usbProductId:0x1001}] });
      const [tools, response] = await Promise.all([
        import(/* @vite-ignore */ new URL('./tools/editor/esptool-installer.mjs', document.baseURI).href),
        fetch('./downloads/activity/profile.json',{cache:'no-store'}),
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
          $('device-info').textContent = `${firmware.version} · xs ${(partition.size/1024).toFixed(0)} KiB · ${hostNote}`;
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
  $('device-confirm').addEventListener('click', () => {
    if (!installed) return;
    stage('设备已就绪（屏幕由你确认）。');
    $('device-status').dataset.stage = 'ready';
    $('device-confirm').hidden = true;
    $('device-checks').hidden = false;
  });
}
