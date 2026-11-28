export const MAX_MOD_BYTES = 8 * 1024 * 1024; // Browser preview policy, not device flash capacity.

export function inspectModArchive(name, input, { maxBytes = MAX_MOD_BYTES } = {}) {
  if (!/\.xsa$/i.test(name)) throw new Error('请选择 .xsa MOD 文件。');
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength > maxBytes) throw new Error('文件超过浏览器预览的 8 MB 限制。');

  const text = (a, b) => String.fromCharCode(...bytes.subarray(a, b));
  if (bytes.length < 20 || text(4, 8) !== 'XS_A') throw new Error('这不是有效的 XS 归档。');

  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.getUint32(0, false) !== bytes.length) throw new Error('归档长度不完整，请重新导出。');

  const atoms = new Set();
  let position = 8;
  let version;
  while (position < bytes.length) {
    if (position + 8 > bytes.length) throw new Error('归档结构不完整。');
    const size = data.getUint32(position, false);
    const kind = text(position + 4, position + 8);
    if (size < 8 || size > bytes.length - position || atoms.has(kind)) {
      throw new Error('归档结构损坏。');
    }
    atoms.add(kind);
    if (kind === 'VERS') {
      if (size !== 12) throw new Error('归档版本结构不正确。');
      version = Array.from(bytes.subarray(position + 8, position + 11));
    }
    position += size;
  }

  if (!version || !atoms.has('SYMB') || !atoms.has('MODS')) {
    throw new Error('归档缺少必要的模块结构。');
  }
  if (version[0] !== 17 || version[1] < 7 || version[1] > 9) {
    throw new Error(`XS ${version.join('.')} 与当前模拟器不兼容（支持 17.7–17.9）。`);
  }
  return { name, size: bytes.length, version, executed: false };
}
