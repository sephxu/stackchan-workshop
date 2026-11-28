import { DIY_DEFAULTS, DIY_SOURCES, makeDiyPrompt } from './diy-guide.js';
import { TEMPLATES } from './workshop-config.js';

const $ = id => document.getElementById(id);
const draftKey = 'stackchan-diy-draft-v2';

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

for (const source of DIY_SOURCES) {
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
  $('source-list').append(link);
}

update();
