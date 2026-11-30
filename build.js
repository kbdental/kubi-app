// build.js — compiles src/*.jsx to plain JS and bundles everything into
// a single self-contained KuBi.html. Run: node build.js
//
// It also writes index.html, the same file, because index.html is what
// GitHub Pages serves at https://kbdental.github.io/kubi-app/. The page
// template used to live in index.html itself, so the site's front door was
// the bare template — "Loading KuBi…" with no app behind it, for ever. The
// template is template.html now; never edit index.html or KuBi.html.
const babel = require('@babel/core');
const fs = require('fs');
const path = require('path');

const FILES = require('./build-files.js');

let out = '';
for (const f of FILES) {
  const code = fs.readFileSync(f, 'utf8');
  // runtime:'classic' emits React.createElement — no imports, so the
  // bundle runs as a plain script with no module loader.
  const res = babel.transformSync(code, {
    presets: [[require.resolve('@babel/preset-react'), { runtime: 'classic', development: false }]],
    filename: f,
  });
  out += `\n// ---- ${f} ----\n` + res.code + '\n';
}

const stamp = 'Build: ' + new Date().toLocaleString('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

let html = fs.readFileSync('template.html', 'utf8').replace('__BUILD_STAMP__', function () { return stamp; });
// The production builds: about a ninth of the development ones' size, and
// without their dev-only checks, so the page opens noticeably faster —
// most on a phone. The journey test still loads the development builds,
// whose warnings are worth having while testing.
const vendor = ['vendor/react.production.min.js', 'vendor/react-dom.production.min.js']
  .map(v => '<script>\n' + fs.readFileSync(v, 'utf8') + '\n</script>')
  .join('\n');

// NOTE: a function replacer is REQUIRED here. With a string replacement,
// JS treats `$$` as an escape for a literal `$`, which silently corrupts
// React's internal `$$typeof` markers and breaks the bundle.
const payload = vendor + '\n<script>\n' + out + '\n</script>\n</body>';
html = html.replace('</body>', function () { return payload; });
fs.writeFileSync('KuBi.html', html);
fs.writeFileSync('index.html', html);

console.log('Built KuBi.html  (' + (fs.statSync('KuBi.html').size / 1e6).toFixed(2) + ' MB)  ' + stamp);
