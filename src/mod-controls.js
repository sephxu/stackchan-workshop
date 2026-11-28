export function parseTraceJson(line, prefix) {
  const text = String(line);
  const start = text.lastIndexOf(prefix);
  if (start < 0) return null;

  const json = text.slice(start + prefix.length, start + prefix.length + 2048);
  if (json[0] !== '{') return null;

  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') quoted = false;
    } else if (c === '"') {
      quoted = true;
    } else if (c === '{') {
      depth++;
    } else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(json.slice(0, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function parseModMetadata(line) {
  const value = parseTraceJson(line, '[stackchan-mod] ');
  if (value?.version !== 1 || !value.buttons || typeof value.buttons !== 'object' || Array.isArray(value.buttons)) {
    return null;
  }

  const buttons = {};
  for (const key of ['a', 'b', 'c']) {
    const label = value.buttons[key];
    if (typeof label === 'string' && label.trim() && label.length <= 24 && !/[\x00-\x1f]/.test(label)) {
      buttons[key] = label.trim();
    }
  }

  return {
    name: typeof value.name === 'string' ? value.name.slice(0, 60) : '',
    buttons,
    states: value.states === 'workshop-v1' && ['a', 'b', 'c'].every(key => buttons[key]) ? 'workshop-v1' : null,
    gaze: value.gaze === 'touch-v1' ? 'touch-v1' : null,
  };
}
