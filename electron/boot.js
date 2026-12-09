/**
 * MAKARA kasa yükleyicisi (paketin giriş noktası).
 *
 * Bu dosya YALNIZCA release ile değişir. electron/ altındaki her şey (main.js, preload.js,
 * remoteUi.js, mobil personel HTML'i …) Vercel'den sıcak gelir:
 *   Makara-APP main'e push → Vercel build (scripts/build-web-extras.js) → /kasa-shell/manifest.json
 *   → kasa açılışta (ve çalışırken 2 dk'da bir) yeni kabuğu indirir, SHA-256 ile doğrular, kullanır.
 *
 * Güvenlik ağları:
 *  - İnternet yoksa / Vercel cevap vermezse: son sağlam kabuk, o da yoksa paketteki kabuk açılır.
 *  - Yeni kabuk açılışta çökerse (sağlam işareti gelmeden kapanırsa) "bozuk" sayılır, bir daha denenmez.
 *  - Kabuk pakette olmayan bir npm modülü isterse kullanılmaz (o durumda release gerekir, CI kendisi çıkarır).
 */
const { app, net } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Module = require('module');

const BOOT_VERSION = 1;
const APP_ROOT = path.join(__dirname, '..');
const SHELL_BASE = (process.env.MAKARA_SHELL_URL || 'https://makaraapp.vercel.app/kasa-shell/').replace(/\/?$/, '/');
const MANIFEST_TIMEOUT_MS = 4500;
const DOWNLOAD_TIMEOUT_MS = 25000;
const CHECK_INTERVAL_MS = 2 * 60 * 1000;
const HEALTHY_AFTER_MS = 25000;

global.__MAKARA_APP_ROOT = APP_ROOT;

let shellRoot = null;
let statePath = null;
let logPath = null;
let activeShell = { id: 'bundled', dir: __dirname, hot: false };
const stagedListeners = new Set();
let stagedInfo = null;

function log(msg) {
  try {
    if (logPath) fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${msg}\n`);
  } catch (_) {}
  try { console.log(`[kasa-boot] ${msg}`); } catch (_) {}
}

function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    return { good: s.good || null, staged: s.staged || null, trying: s.trying || null, bad: Array.isArray(s.bad) ? s.bad.slice(-30) : [] };
  } catch (_) {
    return { good: null, staged: null, trying: null, bad: [] };
  }
}

function writeState(state) {
  try {
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');
  } catch (error) {
    log(`Durum yazılamadı: ${error.message}`);
  }
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function shellDir(id) {
  return path.join(shellRoot, String(id).replace(/[^\w.-]/g, '_'));
}

function isShellComplete(id) {
  try {
    const dir = shellDir(id);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, '.manifest.json'), 'utf8'));
    for (const [rel, hash] of Object.entries(manifest.files || {})) {
      const file = path.join(dir, rel);
      if (!fs.existsSync(file)) return false;
      if (sha256(fs.readFileSync(file)) !== hash) return false;
    }
    return fs.existsSync(path.join(dir, 'main.js'));
  } catch (_) {
    return false;
  }
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}: zaman aşımı`)), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

async function fetchBuffer(url) {
  const res = await net.fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Kabuğun istediği npm modülleri bu pakette var mı (yoksa release gerekir) */
function missingRequires(manifest) {
  const builtins = new Set(Module.builtinModules);
  const missing = [];
  for (const name of manifest.requires || []) {
    if (!name || name === 'electron' || builtins.has(name) || builtins.has(name.replace(/^node:/, ''))) continue;
    try {
      require.resolve(name, { paths: [APP_ROOT] });
    } catch (_) {
      missing.push(name);
    }
  }
  return missing;
}

async function fetchManifest(timeoutMs) {
  const buf = await withTimeout(fetchBuffer(`${SHELL_BASE}manifest.json?t=${Date.now()}`), timeoutMs, 'kabuk manifest');
  const manifest = JSON.parse(buf.toString('utf8'));
  if (!manifest || !manifest.id || !manifest.files || !manifest.files['main.js']) throw new Error('manifest geçersiz');
  return manifest;
}

/** Kabuğu indirir, doğrular, klasörüne yazar. Kullanılabilirse true. */
async function downloadShell(manifest) {
  const state = readState();
  if (state.bad.includes(manifest.id)) return false;
  if ((Number(manifest.minBoot) || 1) > BOOT_VERSION) {
    log(`Kabuk ${manifest.id} daha yeni bir yükleyici istiyor (${manifest.minBoot}); release bekleniyor`);
    return false;
  }
  const missing = missingRequires(manifest);
  if (missing.length) {
    log(`Kabuk ${manifest.id} pakette olmayan modül istiyor (${missing.join(', ')}); release bekleniyor`);
    return false;
  }
  if (isShellComplete(manifest.id)) return true;

  const dir = shellDir(manifest.id);
  const tmp = `${dir}.tmp-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const base = `${SHELL_BASE}${encodeURIComponent(manifest.id)}/`;
  const entries = Object.entries(manifest.files);
  await withTimeout(Promise.all(entries.map(async ([rel, hash]) => {
    const urlPath = rel.split('/').map(encodeURIComponent).join('/');
    const buf = await fetchBuffer(`${base}${urlPath}`);
    if (sha256(buf) !== hash) throw new Error(`doğrulama hatası: ${rel}`);
    const out = path.join(tmp, rel);
    if (!out.startsWith(tmp)) throw new Error(`geçersiz yol: ${rel}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, buf);
  })), DOWNLOAD_TIMEOUT_MS, 'kabuk indirme');
  fs.writeFileSync(path.join(tmp, '.manifest.json'), JSON.stringify(manifest), 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);
  log(`Kabuk indirildi: ${manifest.id} (${entries.length} dosya)`);
  return true;
}

function pruneOldShells(keep) {
  try {
    for (const name of fs.readdirSync(shellRoot)) {
      const full = path.join(shellRoot, name);
      if (!fs.statSync(full).isDirectory()) continue;
      if (keep.has(name)) continue;
      fs.rmSync(full, { recursive: true, force: true });
    }
  } catch (_) {}
}

/** Sıcak kabuktaki dosyalar paket içindeki node_modules'ü bulabilsin */
function installModuleFallback(hotDir) {
  const anchor = new Module(path.join(APP_ROOT, 'package.json'), null);
  anchor.filename = path.join(APP_ROOT, 'package.json');
  anchor.paths = Module._nodeModulePaths(APP_ROOT);
  const original = Module._resolveFilename;
  Module._resolveFilename = function resolveWithAppFallback(request, parent, isMain, options) {
    try {
      return original.call(this, request, parent, isMain, options);
    } catch (error) {
      const fromHot = parent && typeof parent.filename === 'string' && parent.filename.startsWith(hotDir);
      if (fromHot && typeof request === 'string' && !request.startsWith('.') && !path.isAbsolute(request)) {
        return original.call(this, request, anchor, isMain, options);
      }
      throw error;
    }
  };
}

function markHealthy() {
  if (!activeShell.hot) return;
  const state = readState();
  if (state.good === activeShell.id && !state.trying) return;
  state.good = activeShell.id;
  state.trying = null;
  if (state.staged === activeShell.id) state.staged = null;
  writeState(state);
  const keep = new Set([path.basename(shellDir(activeShell.id))]);
  if (stagedInfo) keep.add(path.basename(shellDir(stagedInfo.id)));
  pruneOldShells(keep);
  log(`Kabuk sağlam işaretlendi: ${activeShell.id}`);
}

function notifyStaged(info) {
  stagedInfo = info;
  for (const fn of stagedListeners) {
    try { fn(info); } catch (_) {}
  }
}

async function backgroundCheck() {
  try {
    const manifest = await fetchManifest(15000);
    if (manifest.id === activeShell.id) return;
    if (stagedInfo && stagedInfo.id === manifest.id) return;
    if (!(await downloadShell(manifest))) return;
    const st = readState();
    st.staged = manifest.id;
    writeState(st);
    log(`Yeni kabuk hazır, yeniden başlatınca açılacak: ${manifest.id}`);
    notifyStaged({ id: manifest.id, version: manifest.version || manifest.id, hot: true });
  } catch (error) {
    log(`Kabuk kontrolü: ${error.message}`);
  }
}

/** main.js'in kullandığı küçük arayüz */
global.__MAKARA_BOOT = {
  version: BOOT_VERSION,
  appRoot: APP_ROOT,
  get shell() { return { ...activeShell }; },
  markHealthy,
  onShellStaged(fn) {
    stagedListeners.add(fn);
    if (stagedInfo) {
      try { fn(stagedInfo); } catch (_) {}
    }
    return () => stagedListeners.delete(fn);
  },
  getStagedShell: () => stagedInfo,
  /** İndirilen kabuğu uygulamak için: uygulama yeniden açılır, yükleyici yeni kabuğu seçer */
  relaunchIntoStaged() {
    log(`Yeni kabuk için yeniden başlatılıyor: ${stagedInfo?.id || '-'}`);
    app.relaunch();
    app.exit(0);
  },
  checkNow: backgroundCheck
};

function loadShell(chosen) {
  activeShell = chosen;
  if (chosen.hot) {
    installModuleFallback(chosen.dir);
    const state = readState();
    if (state.good !== chosen.id) {
      state.trying = chosen.id;
      writeState(state);
    }
  }
  log(`Kabuk açılıyor: ${chosen.id}${chosen.hot ? '' : ' (paketteki)'}`);
  require(path.join(chosen.dir, 'main.js'));
  setTimeout(markHealthy, HEALTHY_AFTER_MS);
  setInterval(backgroundCheck, CHECK_INTERVAL_MS);
}

async function start() {
  try {
    shellRoot = path.join(app.getPath('userData'), 'kasa-shell');
    fs.mkdirSync(shellRoot, { recursive: true });
    statePath = path.join(shellRoot, 'state.json');
    logPath = path.join(app.getPath('userData'), 'kasa-kabuk.log');
  } catch (error) {
    console.error('Kabuk klasörü hazırlanamadı:', error);
  }

  const bundled = { id: 'bundled', dir: __dirname, hot: false };
  const hotAllowed = app.isPackaged || process.env.MAKARA_SHELL_FORCE === '1';
  if (!hotAllowed || process.env.MAKARA_SHELL_DISABLE === '1' || !shellRoot) {
    return loadShell(bundled);
  }

  const state = readState();
  // Önceki açılışta denenen kabuk "sağlam" işaretini almadan kapandıysa bozuk say
  if (state.trying && state.trying !== state.good) {
    log(`Kabuk ${state.trying} önceki açılışta tamamlanamadı; bozuk sayıldı`);
    state.bad.push(state.trying);
    state.trying = null;
    writeState(state);
  }

  const usable = (id) => id && !state.bad.includes(id) && isShellComplete(id);
  // İnternet yoksa: indirilmiş en yeni kabuk (staged) → son sağlam kabuk → paketteki kabuk
  let candidate = usable(state.staged)
    ? { id: state.staged, dir: shellDir(state.staged), hot: true }
    : usable(state.good)
      ? { id: state.good, dir: shellDir(state.good), hot: true }
      : bundled;

  try {
    await app.whenReady();
    const manifest = await fetchManifest(MANIFEST_TIMEOUT_MS);
    if (manifest.id !== candidate.id && (await downloadShell(manifest))) {
      candidate = { id: manifest.id, dir: shellDir(manifest.id), hot: true };
    }
  } catch (error) {
    log(`Güncel kabuk alınamadı (${error.message}); ${candidate.id} kullanılıyor`);
  }

  try {
    loadShell(candidate);
  } catch (error) {
    log(`Kabuk ${candidate.id} yüklenemedi: ${error.stack || error.message}`);
    if (candidate.hot) {
      const s = readState();
      s.bad.push(candidate.id);
      s.trying = null;
      if (s.good === candidate.id) s.good = null;
      writeState(s);
      // Yarım kalan kayıtlar (IPC vb.) karışmasın: temiz başlat, yükleyici bu kabuğu atlar
      app.relaunch();
      app.exit(0);
      return;
    }
    throw error;
  }
}

start().catch((error) => {
  log(`Yükleyici hatası: ${error.stack || error.message}`);
  try {
    require('./main.js');
  } catch (e) {
    console.error(e);
  }
});
