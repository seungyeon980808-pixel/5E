const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const FONT_NAME = 'HYHWPEQ.TTF';
const MAX_BYTES = 8 * 1024 * 1024;
function fontRoots(platform = process.platform, home = os.homedir(), env = process.env) {
  if (platform === 'darwin') return [path.join(home, 'Library/Fonts'), '/Library/Fonts', '/System/Library/Fonts', '/Applications', path.join(home, 'Applications')];
  if (platform === 'win32') return [
    path.join(env.WINDIR || 'C:\\Windows', 'Fonts'),
    ...(env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, 'Microsoft/Windows/Fonts')] : []),
    ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.CommonProgramFiles, env['CommonProgramFiles(x86)']].filter(Boolean).flatMap(root => ['Hancom', 'Hnc'].map(name => path.join(root, name))),
  ];
  return [path.join(home, '.local/share/fonts'), path.join(home, '.fonts'), '/usr/share/fonts'];
}
async function readFont(file) {
  let handle;
  try {
    // No symlinks, devices, unbounded reads, or filesystem paths returned to renderer.
    handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 12 || stat.size > MAX_BYTES) return null;
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const result = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!result.bytesRead) return null;
      offset += result.bytesRead;
    }
    if ((await handle.stat()).size !== stat.size || bytes.readUInt32BE(0) !== 0x00010000) return null;
    return { name: FONT_NAME, mimeType: 'font/ttf', bytes: new Uint8Array(bytes) };
  } catch { return null; }
  finally { await handle?.close(); }
}
async function discoverLocalMarkFont({ roots = fontRoots(), maxEntries = 20000, maxDepth = 12 } = {}) {
  let visited = 0;
  for (const root of roots) {
    const pending = [[root, 0]];
    while (pending.length && visited < maxEntries) {
      const [folder, depth] = pending.shift();
      let entries;
      try {
        if ((await fs.lstat(folder)).isSymbolicLink()) continue;
        entries = await fs.readdir(folder, { withFileTypes: true });
      } catch { continue; }
      for (const entry of entries) {
        if (++visited > maxEntries) break;
        const file = path.join(folder, entry.name);
        if (entry.isFile() && entry.name.toUpperCase() === FONT_NAME) {
          const result = await readFont(file);
          if (result) return result;
        }
        if (entry.isDirectory() && depth < maxDepth) {
          if (depth === 0 && path.basename(root) === 'Applications' && !/hancom|hangeul|hanword|hnc|한글|한컴/i.test(entry.name)) continue;
          pending.push([file, depth + 1]);
        }
      }
    }
  }
  return null;
}
function registerLocalMarkFontIpc({ handle, discover = discoverLocalMarkFont }) {
  let pending;
  handle('mark-font:load-local', (_event, ...args) => {
    if (args.length) throw new Error('Local mark font does not accept arguments.');
    // Coalesce concurrent requests; retry after a font is installed or replaced.
    if (!pending) pending = Promise.resolve().then(() => discover()).finally(() => { pending = null; });
    return pending;
  });
}
module.exports = { fontRoots, discoverLocalMarkFont, registerLocalMarkFontIpc };
