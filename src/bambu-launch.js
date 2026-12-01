export const BAMBU_DIRECT_CDN_BASE = 'https://cdn.jsdelivr.net/gh/sephxu/stackchan-workshop@main/public/';

export function isMacPlatform(platform = '', userAgent = '') {
  return /mac/i.test(platform) || /macintosh|mac os x/i.test(userAgent);
}

/**
 * Build the official Bambu Studio protocol URI verified against BambuStudio GUI_App.cpp:
 * - macOS (`MacOpenURL`, Info.plist CFBundleURLSchemes = ["bambustudioopen"]):
 *     `bambustudioopen://${encodeURIComponent(fileUrl)}`
 * - Windows / Linux (`init_params->input_files`, prefix "bambustudio://open"):
 *     `bambustudio://open?file=${encodeURIComponent(fileUrl)}`
 */
export function buildBambuStudioUrl(fileUrl, { platform, userAgent } = {}) {
  if (!fileUrl || !/^https?:\/\//i.test(fileUrl)) {
    throw new Error('Bambu Studio 一键导入需要 HTTP(S) .3mf 链接。');
  }
  const encoded = encodeURIComponent(fileUrl);
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const mac = isMacPlatform(platform ?? nav.platform ?? '', userAgent ?? nav.userAgent ?? '');
  return mac
    ? `bambustudioopen://${encoded}`
    : `bambustudio://open?file=${encoded}`;
}

function isLoopbackHost(urlString) {
  try {
    const { hostname } = new URL(urlString);
    return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
  } catch {
    return false;
  }
}

export function resolveExo01BambuTarget({ printMode = 'multicolor', activePlate = 1, baseHref = 'https://stackchan-workshop.vercel.app/shell.html' } = {}) {
  let file = 'downloads/shells/stackchan-k151-exo01-plate1-head-multicolor.3mf';
  let badge = '第 1 盘';
  if (printMode === 'monochrome') {
    file = 'downloads/shells/stackchan-k151-exo01-monochrome.3mf';
    badge = '单色一盘';
  } else if (Number(activePlate) === 2) {
    file = 'downloads/shells/stackchan-k151-exo01-plate2-boots-multicolor.3mf';
    badge = '第 2 盘';
  }
  // Bambu Studio's internal libcurl ignores browser/system proxy on macOS & Windows,
  // causing *.vercel.app downloads to stall at 0% on direct networks; use direct-reachable jsDelivr CDN!
  const base = isLoopbackHost(baseHref) ? baseHref : BAMBU_DIRECT_CDN_BASE;
  const fileUrl = new URL(file, base).href;
  return { file, badge, fileUrl };
}
