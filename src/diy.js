import { DIY_DEFAULTS, DIY_SOURCES, makeDiyPrompt } from './diy-guide.js';
import {
  SHELL_DIY_DEFAULTS,
  SHELL_DIY_SOURCES,
  makeShellDiyPrompt,
} from './shell-diy-guide.js';
import { TEMPLATES } from './workshop-config.js';

const $ = id => document.getElementById(id);
const draftKey = 'stackchan-diy-draft-v2';

function setActiveTab(tab) {
  const isShell = tab === 'shell';
  $('diy-tab-mod').classList.toggle('active', !isShell);
  $('diy-tab-mod').setAttribute('aria-selected', String(!isShell));
  $('diy-tab-shell').classList.toggle('active', isShell);
  $('diy-tab-shell').setAttribute('aria-selected', String(isShell));
  $('diy-mod-panel').hidden = isShell;
  $('diy-shell-panel').hidden = !isShell;
}

$('diy-tab-mod').addEventListener('click', () => setActiveTab('mod'));
$('diy-tab-shell').addEventListener('click', () => setActiveTab('shell'));

// --- Character MOD DIY ---
let saved = {};
try {
  saved = JSON.parse(sessionStorage.getItem(draftKey) || '{}') || {};
} catch {}

for (const [key, fallback] of Object.entries(DIY_DEFAULTS)) {
  const value = typeof saved[key] === typeof fallback ? saved[key] : fallback;
  if (typeof fallback === 'boolean') $(key).checked = value;
  else $(key).value = value;
}

function fields() {
  return Object.fromEntries(
    Object.entries(DIY_DEFAULTS).map(([key, value]) => [
      key,
      typeof value === 'boolean' ? $(key).checked : $(key).value,
    ]),
  );
}

function update() {
  const activity = $('environment').value === 'activity';
  for (const key of ['deviceModel', 'hostVersion']) {
    $(key).readOnly = activity;
    if (activity) $(key).value = DIY_DEFAULTS[key];
  }
  const input = fields();
  $('agent-prompt').value = makeDiyPrompt(input);
  try {
    sessionStorage.setItem(draftKey, JSON.stringify(input));
  } catch {}
  $('copy-label').textContent = '复制给我的 Agent';
  $('copy-status').textContent = '';
  $('copy-error').hidden = true;
}

$('environment').addEventListener('change', () => {
  for (const key of ['deviceModel', 'hostVersion']) {
    $(key).value = $('environment').value === 'activity' ? DIY_DEFAULTS[key] : '';
  }
  update();
});

let previousTemplate = $('template').value;
$('template').addEventListener('change', () => {
  const next = $('template').value;
  if (!$('idea').value.trim() || $('idea').value === TEMPLATES[previousTemplate]?.idea) {
    $('idea').value = TEMPLATES[next].idea;
  }
  previousTemplate = next;
  $('onboardFollow').checked = next === 'owl';
  update();
});

$('diy-form').addEventListener('input', update);
$('diy-form').addEventListener('submit', event => event.preventDefault());

function showPrompt(value) {
  $('prompt-preview').hidden = !value;
  $('toggle-prompt').setAttribute('aria-expanded', String(value));
  $('toggle-prompt').textContent = value ? '收起说明' : '查看任务说明';
}

$('toggle-prompt').addEventListener('click', () => showPrompt($('prompt-preview').hidden));

let copyTimer;
$('copy-prompt').addEventListener('click', async () => {
  clearTimeout(copyTimer);
  const text = $('agent-prompt').value;
  try {
    await navigator.clipboard.writeText(text);
    $('copy-label').textContent = '已复制';
    $('copy-status').textContent = '已复制完整任务说明。';
    $('copy-error').hidden = true;
    copyTimer = setTimeout(() => {
      $('copy-label').textContent = '复制给我的 Agent';
    }, 2500);
  } catch {
    showPrompt(true);
    $('agent-prompt').focus();
    $('agent-prompt').select();
    $('copy-error').hidden = false;
    $('copy-label').textContent = '重试复制';
  }
});

// --- 3D Shell DIY ---
$('shell-idea').value = SHELL_DIY_DEFAULTS.idea;

function updateShellPrompt() {
  $('shell-agent-prompt').value = makeShellDiyPrompt({
    preset: $('shell-preset-ref').value || 'exo-01',
    idea: $('shell-idea').value,
    references: $('shell-refs').value,
  });
}

$('shell-diy-form').addEventListener('input', updateShellPrompt);
$('shell-diy-form').addEventListener('change', updateShellPrompt);
$('shell-diy-form').addEventListener('submit', event => event.preventDefault());

function showShellPrompt(show) {
  $('shell-prompt-preview').hidden = !show;
  $('toggle-shell-prompt').setAttribute('aria-expanded', String(show));
  $('toggle-shell-prompt').textContent = show ? '收起说明' : '查看任务说明';
}
$('toggle-shell-prompt').addEventListener('click', () => showShellPrompt($('shell-prompt-preview').hidden));

let shellCopyTimer;
$('copy-shell-prompt').addEventListener('click', async () => {
  clearTimeout(shellCopyTimer);
  try {
    await navigator.clipboard.writeText($('shell-agent-prompt').value);
    $('copy-shell-label').textContent = '已复制';
    $('copy-shell-status').textContent = '已复制外壳 DIY 任务说明。';
    $('copy-shell-error').hidden = true;
    shellCopyTimer = setTimeout(() => {
      $('copy-shell-label').textContent = '复制外观任务给 Agent';
    }, 2500);
  } catch {
    showShellPrompt(true);
    $('shell-agent-prompt').focus();
    $('shell-agent-prompt').select();
    $('copy-shell-error').hidden = false;
    $('copy-shell-label').textContent = '重试复制';
  }
});

function appendSources(containerId, list) {
  const host = $(containerId);
  if (!host) return;
  for (const source of list) {
    const link = document.createElement('a');
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';

    const title = document.createElement('span');
    title.textContent = source.label;

    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrow.setAttribute('class', 'icon');
    arrow.setAttribute('viewBox', '0 0 24 24');
    arrow.setAttribute('aria-hidden', 'true');

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M6 18 18 6M6 6h12v12');
    arrow.append(path);

    link.append(title, arrow);
    host.append(link);
  }
}

appendSources('source-list', DIY_SOURCES);
appendSources('shell-source-list', SHELL_DIY_SOURCES);

const urlTab = new URLSearchParams(location.search).get('tab');
setActiveTab(urlTab === 'shell' ? 'shell' : 'mod');
update();
updateShellPrompt();
