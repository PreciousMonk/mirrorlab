import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const MODULE_ORDER = [
  'src/engine/experiments.js',
  'src/engine/profiler.js',
  'src/audio/synth.js',
  'src/ui/nativeBridge.js',
  'src/ui/charts.js',
  'src/ui/experimentsUi.js',
  'src/ui/app.js',
];

function stripModuleSyntax(source, filePath) {
  let code = source.replace(/^\s*import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/gm, '');
  code = code.replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '');
  code = code.replace(/^\s*export\s+default\s+/gm, '');
  code = code.replace(/^\s*export\s+(?=(const|let|var|function|class|async)\b)/gm, '');
  return `// --- ${filePath} ---\n${code.trim()}\n`;
}

function build() {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(rootDir, 'styles/main.css'), 'utf8');

  const chunks = MODULE_ORDER.map((relPath) => {
    const src = fs.readFileSync(path.join(rootDir, relPath), 'utf8');
    return stripModuleSyntax(src, relPath);
  });

  const bundledJs = `(() => {\n'use strict';\n\n${chunks.join('\n')}\n})();\n`;
  new vm.Script(bundledJs, { filename: 'dist/mirrorlab-bundle.js' });

  let outputHtml = html.replace(
    /<link\s+rel="stylesheet"\s+href="\.\/styles\/main\.css"\s*\/?>/i,
    () => `<style>\n${css}\n</style>`,
  );
  outputHtml = outputHtml.replace(
    /<script\s+type="module"\s+src="\.\/src\/ui\/app\.js"\s*><\/script>/i,
    () => `<script>\n${bundledJs}\n</script>`,
  );

  if (/https?:\/\//i.test(outputHtml)) {
    throw new Error('Standalone bundle contains external http(s):// reference!');
  }

  const distDir = path.join(rootDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const outPath = path.join(distDir, 'mirrorlab-offline.html');
  fs.writeFileSync(outPath, outputHtml, 'utf8');

  const androidAssetsDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets');
  fs.mkdirSync(androidAssetsDir, { recursive: true });
  const androidAssetPath = path.join(androidAssetsDir, 'mirrorlab.html');
  fs.writeFileSync(androidAssetPath, outputHtml, 'utf8');

  const bytes = Buffer.byteLength(outputHtml, 'utf8');
  console.log(`Built ${outPath} & ${androidAssetPath} (${(bytes / 1024).toFixed(1)} KB) — syntax valid, zero external URLs.`);
}

build();
