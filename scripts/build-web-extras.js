/**
 * Vercel build'inden sonra çalışır (vercel.json → buildCommand). Release gerektirmeyen iki çıktı üretir:
 *
 * 1) dist/kasa-shell/  — kasa kabuğu (electron/ klasörü). Kasadaki yükleyici (electron/boot.js)
 *    manifest.json'u okur, dosyaları SHA-256 ile doğrulayıp indirir. electron/ altında yapılan her
 *    değişiklik push → Vercel deploy ile kasalara gider; GitHub release gerekmez.
 *
 * 2) dist/patron/      — patron paneli (public/index.html). Firebase Hosting'deki küçük yükleyici
 *    (public/patron-loader.html) paneli buradan çeker; panel değişiklikleri de yalnızca push ile yayına çıkar.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { builtinModules } = require('module');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const BOOT_MIN = 1;

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walk(dir, base = dir) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) out.push(...walk(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

function buildKasaShell() {
  const srcDir = path.join(ROOT, 'electron');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const deps = new Set(Object.keys(pkg.dependencies || {}));
  const builtins = new Set(builtinModules);

  // boot.js kabuğun parçası değildir (yalnızca release ile değişir)
  const files = walk(srcDir).filter((rel) => rel !== 'boot.js');
  const hashes = {};
  const requires = new Set();
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(srcDir, rel));
    hashes[rel] = sha256(buf);
    if (!rel.endsWith('.js')) continue;
    const text = buf.toString('utf8');
    for (const m of text.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const spec = m[1];
      if (spec.startsWith('.') || spec.startsWith('/')) continue;
      const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (name === 'electron' || builtins.has(name) || name.startsWith('node:')) continue;
      // package.json'da olmayan (try/catch içindeki isteğe bağlı) modüller şart sayılmaz
      if (deps.has(name)) requires.add(spec);
    }
  }
  const id = sha256(Buffer.from(JSON.stringify(hashes))).slice(0, 16);
  const commit = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7);
  const manifest = {
    id,
    version: commit ? `${pkg.version}+${commit}` : `${pkg.version}+${id.slice(0, 7)}`,
    createdAt: new Date().toISOString(),
    minBoot: BOOT_MIN,
    requires: [...requires].sort(),
    files: hashes
  };

  const outBase = path.join(DIST, 'kasa-shell');
  fs.rmSync(outBase, { recursive: true, force: true });
  for (const rel of files) {
    const out = path.join(outBase, id, rel);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(path.join(srcDir, rel), out);
  }
  fs.writeFileSync(path.join(outBase, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`[kasa-shell] ${id} (${files.length} dosya, modüller: ${manifest.requires.join(', ')})`);
}

function buildPatron() {
  const src = path.join(ROOT, 'public', 'index.html');
  let html = fs.readFileSync(src, 'utf8');
  const build = sha256(Buffer.from(html)).slice(0, 16);
  html = html.replace(/<head>/i, `<head>\n  <meta name="patron-build" content="${build}">`);
  const outDir = path.join(DIST, 'patron');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  fs.writeFileSync(path.join(outDir, 'version.json'), JSON.stringify({ build, createdAt: new Date().toISOString() }));
  console.log(`[patron] dist/patron/index.html (${build}, ${(html.length / 1024).toFixed(0)} KB)`);
}

buildKasaShell();
buildPatron();
