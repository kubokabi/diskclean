#!/usr/bin/env node
/**
 * diskclean — deteksi & pembersih cache/artifak build untuk macOS
 *
 * Penggunaan:
 *   diskclean                → laporan lengkap (scan default)
 *   diskclean scan           → laporan lengkap
 *   diskclean caches         → daftar folder cache + ukuran
 *   diskclean bigfiles [MB]  → file besar (> 200MB default)
 *   diskclean nodemodules    → node_modules besar (> 50MB)
 *   diskclean builds         → folder build (target/.next/dist/vendor)
 *   diskclean clean <nama>   → hapus item (selalu minta konfirmasi)
 *   diskclean clean --all-cache [--yes] → bersihkan semua cache aman
 *   diskclean clean --dry-run          → tampilkan yang akan dihapus tanpa menghapus
 *   diskclean --json         → output JSON (bisa dikombinasikan dgn di atas)
 *   diskclean help
 *
 * Tidak butuh dependency. Hanya Node.js (>= 16). Aman: SEMUA penghapusan
 * wajib konfirmasi kecuali dengan --yes untuk kategori cache.
 */

'use strict';

const { execFileSync, execSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');

const HOME = os.homedir();

// ---------- utilitas ----------
const RED = '\x1b[31m', GREEN = '\x1b[32m', YELLOW = '\x1b[33m', CYAN = '\x1b[36m';
const BOLD = '\x1b[1m', DIM = '\x1b[2m', RESET = '\x1b[0m';

function hr(bytes) {
  if (bytes === null || bytes === undefined) return '?';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function exists(p) { try { fs.statSync(p); return true; } catch { return false; } }

/** ukuran folder via `du -sk` (cepat) */
function duKB(dir) {
  try {
    const out = execFileSync('/usr/bin/du', ['-sk', dir], { timeout: 60000 });
    return parseInt(out.toString().trim().split('\t')[0], 10) * 1024;
  } catch { return null; }
}

async function duAll(paths) {
  const results = new Map();
  for (const p of paths) results.set(p, duKB(p));
  return results;
}

function pad(s, n) { s = String(s); return s.length >= n ? s : s + ' '.repeat(n - s.length); }

function printRow(name, size, extra = '') {
  const color = size >= 1024 ** 3 ? RED : size >= 200 * 1024 ** 2 ? YELLOW : GREEN;
  console.log(`  ${pad(name, 34)} ${color}${pad(hr(size || 0), 10)}${RESET} ${DIM}${extra}${RESET}`);
}

// ---------- definisi kategori ----------
const CACHE_DIRS = [
  // --- package manager caches ---
  { name: 'npm cache', path: `${HOME}/.npm/_cacache`, kind: 'cache' },
  { name: 'npm _npx', path: `${HOME}/.npm/_npx`, kind: 'cache' },
  { name: 'yarn cache', path: `${HOME}/Library/Caches/Yarn`, kind: 'cache' },
  { name: 'pnpm store', path: `${HOME}/.pnpm-store`, kind: 'cache' },
  { name: 'pnpm cache', path: `${HOME}/Library/Caches/pnpm`, kind: 'cache' },
  { name: 'bun cache', path: `${HOME}/.bun/install/cache`, kind: 'cache' },
  { name: 'pip cache', path: `${HOME}/Library/Caches/pip`, kind: 'cache' },
  { name: 'uv cache', path: `${HOME}/.cache/uv`, kind: 'cache' },
  { name: 'Composer cache', path: `${HOME}/Library/Caches/composer`, kind: 'cache' },
  { name: 'pub cache (dart)', path: `${HOME}/.pub-cache`, kind: 'cache' },
  { name: 'Maven cache', path: `${HOME}/.m2/repository`, kind: 'cache' },
  { name: 'Conda pkgs', path: `${HOME}/.conda/pkgs`, kind: 'cache' },

  // --- system/build caches ---
  { name: 'Homebrew cache', path: `${HOME}/Library/Caches/Homebrew`, kind: 'cache' },
  { name: 'Gradle caches', path: `${HOME}/.gradle/caches`, kind: 'cache' },
  { name: 'Gradle wrapper', path: `${HOME}/.gradle/wrapper`, kind: 'cache' },
  { name: 'Gradle JDKs', path: `${HOME}/.gradle/jdks`, kind: 'cache' },
  { name: 'Cargo registry', path: `${HOME}/.cargo/registry`, kind: 'cache' },
  { name: 'Go module cache', path: `${HOME}/go/pkg/mod`, kind: 'cache' },
  { name: 'Go build cache', path: `${HOME}/Library/Caches/go-build`, kind: 'cache' },
  { name: 'node-gyp cache', path: `${HOME}/Library/Caches/node-gyp`, kind: 'cache' },
  { name: 'Playwright browsers', path: `${HOME}/Library/Caches/ms-playwright`, kind: 'cache' },
  { name: 'Hardhat cache', path: `${HOME}/Library/Caches/hardhat-nodejs`, kind: 'cache' },
  { name: 'Siri TTS cache', path: `${HOME}/Library/Caches/SiriTTS`, kind: 'cache' },

  // --- browser caches ---
  { name: 'Chrome cache', path: `${HOME}/Library/Caches/Google`, kind: 'cache' },
  { name: 'Safari caches', path: `${HOME}/Library/Caches/com.apple.Safari`, kind: 'cache' },
  { name: 'Firefox cache', path: `${HOME}/Library/Caches/Firefox`, kind: 'cache' },
  { name: 'Edge cache', path: `${HOME}/Library/Caches/Microsoft Edge`, kind: 'cache' },

  // --- editor caches ---
  { name: 'VS Code CachedData', path: `${HOME}/Library/Application Support/Code/CachedData`, kind: 'cache' },
  { name: 'VSCode caches', path: `${HOME}/.vscode`, kind: 'cache' },

  // --- AI tools: session/history (data — hati-hati) ---
  { name: 'codex sessions', path: `${HOME}/.codex/sessions`, kind: 'data' },
  { name: 'codex logs', path: `${HOME}/.codex/logs_2.sqlite`, kind: 'data' },
  { name: 'claude data', path: `${HOME}/.claude`, kind: 'data' },
  { name: 'gemini data', path: `${HOME}/.gemini`, kind: 'data' },
  { name: 'aider data', path: `${HOME}/.aider`, kind: 'data' },
  { name: 'opencode db', path: `${HOME}/.local/share/opencode/opencode.db`, kind: 'data' },
  { name: 'opencode node_modules', path: `${HOME}/.opencode/node_modules`, kind: 'cache' },
  { name: 'config opencode nm', path: `${HOME}/.config/opencode/node_modules`, kind: 'cache' },

  // --- lainnya ---
  { name: 'Docker (app data)', path: `${HOME}/Library/Containers/com.docker.docker`, kind: 'data' },
  { name: 'Logs folder', path: `${HOME}/Library/Logs`, kind: 'data' },
  { name: 'Trash', path: `${HOME}/.Trash`, kind: 'user' },
];

// ---------- perintah ----------
function diskOverview() {
  console.log(`\n${BOLD}💾 Ringkasan Disk${RESET}`);
  try {
    const out = execSync('/bin/df -h /System/Volumes/Data').toString();
    const line = out.trim().split('\n')[1].split(/\s+/);
    const [ , total, used, avail, cap ] = line;
    console.log(`  Total: ${total}   Terpakai: ${used}   Tersisa: ${GREEN}${avail}${RESET}   (${cap})`);
    const availNum = parseFloat(avail);
    const warn = availNum < 10 ? ' ⚠️ disk menipis (< 10GB)!' : '';
  } catch { console.log('  (gagal membaca disk)'); }
}

async function scanCaches(opts) {
  const list = CACHE_DIRS.filter((c) => exists(c.path));
  const sizes = await duAll(list.map((c) => c.path));
  const rows = list
    .map((c) => ({ ...c, size: sizes.get(c.path) || 0 }))
    .sort((a, b) => b.size - a.size);

  const safe = rows.filter((r) => r.kind === 'cache' && r.size > 1024 ** 2);
  const data = rows.filter((r) => r.kind === 'data' && r.size > 1024 ** 2);
  const user = rows.filter((r) => r.kind === 'user' && r.size > 1024 ** 2);

  console.log(`\n${BOLD}🧹 Cache & Data (yang ditemukan > 1MB)${RESET}`);
  const show = (title, arr, warn) => {
    if (!arr.length) return;
    console.log(`\n  ${DIM}${title}${RESET}`);
    arr.forEach((r) => printRow(r.name, r.size, warn ? '⚠️  cek dulu' : ''));
  };
  show('— Cache aman —', safe);
  show('— Data (hati-hati) —', data, true);
  show('— Folder user —', user, true);

  const totalCache = safe.reduce((a, b) => a + b.size, 0);
  console.log(`\n  ${BOLD}Total cache aman yang bisa dibersihkan: ${GREEN}${hr(totalCache)}${RESET}`);
  return { rows, totalCache };
}

function findBigFiles(minBytes, root = HOME) {
  console.log(`\n${BOLD}🗜️ File besar (> ${hr(minBytes)})${RESET}`);
  try {
    const res = spawnSync('/usr/bin/find', [
      root, '-maxdepth', '4', '-type', 'f', '-size', `+${minBytes}c`,
      '-not', '-path', '*/node_modules/*', '-not', '-path', '*/.git/*',
    ], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
    const out = (res.stdout || '').toString();
    const files = out.split('\n').filter(Boolean)
      .map((f) => { try { return { path: f, size: fs.statSync(f).size }; } catch { return null; } })
      .filter(Boolean).sort((a, b) => b.size - a.size).slice(0, 25);
    if (!files.length) { console.log('  (tidak ada file besar)'); return []; }
    files.forEach((f) => {
      const name = f.path.replace(HOME + '/', '');
      const color = f.size >= 1024 ** 3 ? RED : YELLOW;
      console.log(`  ${color}${pad(hr(f.size), 10)}${RESET} ${DIM}${name}${RESET}`);
    });
    return files;
  } catch { console.log('  (scan gagal)'); return []; }
}

function findNodeModules(minBytes) {
  console.log(`\n${BOLD}📦 node_modules besar (> ${hr(minBytes)})${RESET}`);
  try {
    const out = execFileSync('/usr/bin/find', [
      `${HOME}/Downloads`, '-maxdepth', '4', '-type', 'd', '-name', 'node_modules',
      '-prune', '-exec', 'du', '-sk', '{}', '+',
    ], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 }).toString();
    const rows = out.split('\n').filter(Boolean)
      .map((l) => { const [kb, p] = l.split('\t'); return { path: p, size: parseInt(kb, 10) * 1024 }; })
      .filter((r) => r.size > minBytes && r.path)
      .sort((a, b) => b.size - a.size).slice(0, 20);
    if (!rows.length) { console.log('  (tidak ada node_modules besar)'); return []; }
    rows.forEach((r) => {
      const name = r.path.replace(HOME + '/', '');
      console.log(`  ${YELLOW}${pad(hr(r.size), 10)}${RESET} ${DIM}${name}${RESET}`);
    });
    return rows;
  } catch { console.log('  (scan gagal)'); return []; }
}

function findJunk() {
  console.log(`\n${BOLD}🗑️ Sampah file (.DS_Store / __MACOSX)${RESET}`);
  const roots = [`${HOME}/Downloads`, `${HOME}/Desktop`, `${HOME}/Documents`];
  let dsCount = 0, macosxCount = 0, bytes = 0;
  for (const root of roots) {
    if (!exists(root)) continue;
    try {
      const ds = execFileSync('/usr/bin/find', [root, '-name', '.DS_Store', '-type', 'f'], { timeout: 60000, maxBuffer: 16 * 1024 * 1024 }).toString();
      ds.split('\n').filter(Boolean).forEach((f) => { dsCount++; try { bytes += fs.statSync(f).size; } catch {} });
    } catch {}
    try {
      const mx = execFileSync('/usr/bin/find', [root, '-type', 'd', '-name', '__MACOSX'], { timeout: 60000, maxBuffer: 16 * 1024 * 1024 }).toString();
      macosxCount += mx.split('\n').filter(Boolean).length;
    } catch {}
  }
  console.log(`  ${dsCount} file .DS_Store + ${macosxCount} folder __MACOSX ditemukan (total ~${hr(bytes)} file metadata)`);
  if (dsCount || macosxCount) {
    console.log(`  ${YELLOW}  Hapus dengan: diskclean clean junk${RESET}`);
  } else {
    console.log('  (bersih)');
  }
  return { dsCount, macosxCount, bytes };
}

async function cleanJunk(opts) {
  const roots = [`${HOME}/Downloads`, `${HOME}/Desktop`, `${HOME}/Documents`];
  const files = [];
  for (const root of roots) {
    if (!exists(root)) continue;
    try {
      const ds = execFileSync('/usr/bin/find', [root, '-name', '.DS_Store', '-type', 'f'], { timeout: 60000, maxBuffer: 16 * 1024 * 1024 }).toString();
      ds.split('\n').filter(Boolean).forEach((f) => files.push(f));
    } catch {}
  }
  if (!files.length) { console.log('  Tidak ada .DS_Store ditemukan.'); return 0; }
  const size = files.reduce((a, f) => { try { return a + fs.statSync(f).size; } catch { return a; } }, 0);
  console.log(`  ${files.length} file .DS_Store (~${hr(size)})`);
  if (opts.dryRun) { console.log('  [DRY-RUN] akan menghapus file di atas.'); return 0; }
  if (!opts.yes) {
    const ans = await confirm('  Hapus semua .DS_Store? [y/N] ');
    if (!/^y/i.test(ans.trim())) { console.log('  dibatalkan.'); return 0; }
  }
  let ok = 0;
  for (const f of files) { try { fs.unlinkSync(f); ok++; } catch {} }
  console.log(`  ${GREEN}✔ ${ok}/${files.length} .DS_Store dihapus${RESET}`);
  return size;
}

function findBuildDirs(minBytes = 50 * 1024 ** 2) {
  console.log(`\n${BOLD}🛠️ Folder build/artifak (> ${hr(minBytes)})${RESET}`);
  const roots = [`${HOME}/Downloads`, `${HOME}/Documents`];
  const dirs = [];
  for (const root of roots) {
    if (!exists(root)) continue;
    try {
      const out = execFileSync('/usr/bin/find', [
        root, '-maxdepth', '4', '-type', 'd',
        '(', '-name', 'target', '-o', '-name', '.next', '-o', '-name', 'dist',
        '-o', '-name', 'build', '-o', '-name', 'vendor', ')',
        '-prune', '-exec', 'du', '-sk', '{}', '+',
      ], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 }).toString();
      out.split('\n').filter(Boolean).forEach((l) => {
        const [kb, p] = l.split('\t');
        const size = parseInt(kb, 10) * 1024;
        if (size > minBytes) dirs.push({ path: p, size });
      });
    } catch { /* skip */ }
  }
  const sorted = dirs.sort((a, b) => b.size - a.size).slice(0, 20);
  if (!sorted.length) { console.log('  (tidak ada folder build besar)'); return []; }
  sorted.forEach((r) => {
    const name = r.path.replace(HOME + '/', '');
    console.log(`  ${YELLOW}${pad(hr(r.size), 10)}${RESET} ${DIM}${name}${RESET}  ${DIM}(bisa ${'`'}rm -rf${'`'} / build ulang)${RESET}`);
  });
  return sorted;
}

// ---------- pembersihan ----------
function confirm(question) {
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (ans) => { rl.close(); resolve(ans); }));
}

function rmPath(p) {
  try {
    execFileSync('/bin/rm', ['-rf', p], { timeout: 120000 });
    return true;
  } catch (e) { return false; }
}

// ---------- opencode sessions (hapus riwayat chat saja, auth aman) ----------
const OPENCODE_DB = `${HOME}/.local/share/opencode/opencode.db`;

function findSqlite3() {
  // preferensi /usr/bin/sqlite3 (bawaan macOS); fallback ke PATH
  const candidates = ['/usr/bin/sqlite3', '/opt/homebrew/bin/sqlite3'];
  for (const c of candidates) { try { fs.accessSync(c); return c; } catch { /* lanjut */ } }
  try { return execFileSync('/usr/bin/which', ['sqlite3']).toString().trim() || '/usr/bin/sqlite3'; }
  catch { return '/usr/bin/sqlite3'; }
}

function opencodeRunning() {
  try { execFileSync('/usr/bin/pgrep', ['-f', 'opencode']); return true; }
  catch { return false; }
}

function countOpencodeSessions() {
  try {
    const out = execFileSync(findSqlite3(), [OPENCODE_DB, 'SELECT count(*) FROM session;'], { timeout: 30000 });
    return parseInt(out.toString().trim(), 10);
  } catch { return null; }
}

async function cleanOpencodeSessions(opts) {
  const db = OPENCODE_DB;
  if (!exists(db)) { console.log('  opencode.db tidak ditemukan.'); return 0; }
  const sqlite3 = findSqlite3();
  const count = countOpencodeSessions();
  const size = duKB(db) || 0;
  console.log(`\n${BOLD}🧾 Bersihkan riwayat sesi opencode (chat saja)${RESET}`);
  console.log(`  Database: ${DIM}${db}${RESET}`);
  console.log(`  Sesi saat ini: ${count ?? '?'} | Ukuran DB: ${hr(size)}`);
  console.log(`  ${GREEN}✓ auth.json, API key, dan config TIDAK tersentuh${RESET}`);

  if (opts.dryRun) {
    console.log(`  [DRY-RUN] akan menghapus ${count ?? '?'} sesi + VACUUM (bebas ~${hr(size)})`);
    if (opencodeRunning()) console.log(`  ${YELLOW}  (catatan: opencode sedang berjalan — tutup dulu sebelum eksekusi nyata)${RESET}`);
    return 0;
  }

  if (opencodeRunning()) {
    console.log(`  ${RED}⚠️  opencode sedang berjalan!${RESET} Tutup dulu aplikasi opencode agar aman.`);
    if (!opts.yes) {
      const ans = await confirm('  Lanjutkan tetap menghapus? [y/N] ');
      if (!/^y/i.test(ans.trim())) { console.log('  dibatalkan.'); return 0; }
    }
  }
  if (!opts.yes) {
    const ans = await confirm(`  Hapus ${count ?? '?'} sesi & kosongkan DB? [y/N] `);
    if (!/^y/i.test(ans.trim())) { console.log('  dibatalkan.'); return 0; }
  }

  const sql = [
    'PRAGMA foreign_keys=ON;',
    'DELETE FROM session;',            // cascade → message → part
    'DELETE FROM session_input;',
    'DELETE FROM session_message;',
    'DELETE FROM session_context_epoch;',
    'DELETE FROM session_share;',
    'DELETE FROM todo;',
    'DELETE FROM event;',
    'DELETE FROM event_sequence;',
    'VACUUM;',                          // kecilkan file DB
  ].join('\n');
  try {
    execFileSync(sqlite3, [db, sql], { timeout: 180000 });
    const after = duKB(db) || 0;
    console.log(`  ${GREEN}✔ riwayat sesi terhapus.${RESET} DB: ${hr(size)} → ${hr(after)} (bebas ~${hr(size - after)})`);
    return size - after;
  } catch (e) {
    console.log(`  ${RED}✘ gagal:${RESET} ${String(e.message).split('\n')[0]}`);
    return 0;
  }
}

async function cleanAllCaches(opts) {
  console.log(`\n${BOLD}🧹 Bersihkan SEMUA cache aman${RESET}`);
  const list = CACHE_DIRS.filter((c) => c.kind === 'cache' && exists(c.path));
  const sizes = await duAll(list.map((c) => c.path));
  const targets = list
    .map((c) => ({ ...c, size: sizes.get(c.path) || 0 }))
    .filter((c) => c.size > 1024 ** 2)
    .sort((a, b) => b.size - a.size);
  targets.forEach((t) => printRow(t.name, t.size));
  const total = targets.reduce((a, b) => a + b.size, 0);
  console.log(`\n  Total: ${GREEN}${hr(total)}${RESET}`);

  if (opts.dryRun) {
    console.log(`\n  [DRY-RUN] — tidak ada yang dihapus. Jalankan dengan ${CYAN}--yes${RESET} untuk eksekusi.`);
    return 0;
  }
  if (!opts.yes) {
    const ans = await confirm(`\n  Hapus semua cache di atas? [y/N] `);
    if (!/^y/i.test(ans.trim())) { console.log('  dibatalkan.'); return 0; }
  }
  let freed = 0;
  for (const t of targets) {
    if (rmPath(t.path)) { freed += t.size; console.log(`  ${GREEN}✔ ${t.name}${RESET}`); }
    else console.log(`  ${RED}✘ ${t.name} (dipakai)${RESET}`);
  }
  return freed;
}

// ---------- main ----------
const HELP = `
${BOLD}diskclean${RESET} — deteksi & pembersih cache/artifak build (macOS)

${BOLD}Penggunaan:${RESET}
  diskclean                    laporan lengkap (scan)
  diskclean scan               laporan lengkap
  diskclean caches             daftar cache + ukuran
  diskclean bigfiles [MB]      file besar (default 200)
  diskclean nodemodules [MB]   node_modules besar (default 50)
  diskclean builds [MB]        folder build (default 50)
  diskclean junk               cek sampah .DS_Store / __MACOSX
  diskclean clean <nama>       hapus 1 item (konfirmasi)
  diskclean clean --all-cache  bersihkan semua cache aman
  diskclean clean "opencode sessions"  hapus riwayat chat opencode (auth aman)
  diskclean clean junk         hapus semua .DS_Store
  diskclean clean --dry-run    preview tanpa hapus
  diskclean help               bantuan ini

${BOLD}Opsi global:${RESET}
  --json    output JSON
  --yes     langsung eksekusi tanpa konfirmasi (hati-hati!)
  --dry-run jangan benar-benar menghapus

${BOLD}Contoh:${RESET}
  diskclean caches
  diskclean bigfiles 500
  diskclean clean --all-cache --yes
  diskclean clean "npm cache"
  diskclean clean "opencode sessions" --dry-run
`;

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const yes = args.includes('--yes');
  const dryRun = args.includes('--dry-run');
  const opts = { json, yes, dryRun };
  const rest = args.filter((a) => !a.startsWith('--'));
  // mode JSON: senyapkan output teks, hanya tampilkan JSON di akhir
  let origLog = console.log;
  if (json) console.log = () => {};

  if (args.includes('--help') || args.includes('-h')) { console.log(HELP); return; }
  const cmd = rest[0] || 'scan';
  const allCache = args.includes('--all-cache');
  const numArg = (i, defMB) => {
    const v = parseFloat(rest[i]);
    return (isNaN(v) ? defMB : v) * 1024 ** 2;
  };

  const log = (o) => { if (json) origLog(JSON.stringify(o, null, 2)); };

  switch (cmd) {
    case 'help': case '-h': case '--help':
      console.log(HELP); break;

    case 'scan': {
      diskOverview();
      const cacheRes = await scanCaches(opts);
      findBigFiles(200 * 1024 ** 2);
      findNodeModules(50 * 1024 ** 2);
      findBuildDirs();
      findJunk();
      if (json) log({ overview: 'lihat teks', caches: cacheRes });
      break;
    }

    case 'caches': {
      const res = await scanCaches(opts);
      if (json) log(res);
      break;
    }

    case 'bigfiles': {
      const files = findBigFiles(numArg(1, 200));
      if (json) log(files);
      break;
    }

    case 'nodemodules': {
      const res = findNodeModules(numArg(1, 50));
      if (json) log(res);
      break;
    }

    case 'builds': {
      const res = findBuildDirs(numArg(1, 50));
      if (json) log(res);
      break;
    }

    case 'junk': {
      const res = findJunk();
      if (json) log(res);
      break;
    }

    case 'clean': {
      if (allCache) {
        await cleanAllCaches(opts);
        break;
      }
      const target = rest[1];
      if (!target) { console.log('Gunakan: diskclean clean <nama> | diskclean clean --all-cache'); break; }
      if (/^opencode.*session/i.test(target)) {
        await cleanOpencodeSessions(opts);
        break;
      }
      if (target.toLowerCase() === 'junk') {
        await cleanJunk(opts);
        break;
      }
      const item = CACHE_DIRS.find((c) => c.name.toLowerCase().includes(target.toLowerCase()));
      if (!item || !exists(item.path)) {
        console.log(`Tidak ditemukan item "${target}". Coba: ${CYAN}diskclean caches${RESET}`);
        break;
      }
      const size = duKB(item.path) || 0;
      if (size < 1024 ** 2) { console.log(`"${item.name}" kecil (${hr(size)}), lewati.`); break; }
      if (dryRun) { console.log(`[DRY-RUN] akan hapus "${item.name}" (${hr(size)})`); break; }
      if (!yes) {
        const ans = await confirm(`Hapus "${item.name}" (${hr(size)})? [y/N] `);
        if (!/^y/i.test(ans.trim())) { console.log('dibatalkan.'); break; }
      }
      const ok = rmPath(item.path);
      console.log(ok ? `${GREEN}✔ dihapus${RESET} ${item.name} (${hr(size)})` : `${RED}✘ gagal${RESET}`);
      break;
    }

    default:
      console.log(`Perintah tidak dikenal: "${cmd}"\n${HELP}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
