// build.mjs — zero dipendenze. Inlina i 4 moduli src/ dentro il template
// producendo un index.html autonomo (nessuna richiesta di rete).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));

// Rimuove import/export mantenendo le dichiarazioni nello scope condiviso.
function stripModule(code) {
  // via le righe di import
  code = code.replace(/^[ \t]*import\s+[^\n]*\n/gm, '');
  // via le liste di export: `export { ... };`
  code = code.replace(/^[ \t]*export\s*\{[^}]*\}\s*;?[^\n]*\n/gm, '');
  // via il prefisso `export ` davanti a class/const/function/let
  code = code.replace(/^[ \t]*export\s+(?=(class|const|let|var|function|async)\b)/gm, '');
  return code.trim();
}

async function main() {
  const template = await readFile(join(root, 'templates', 'index.template.html'), 'utf8');
  const parts = {
    chess: await readFile(join(root, 'src', 'chess.mjs'), 'utf8'),
    clock: await readFile(join(root, 'src', 'clock.mjs'), 'utf8'),
    game: await readFile(join(root, 'src', 'game.mjs'), 'utf8'),
    i18n: await readFile(join(root, 'src', 'i18n.mjs'), 'utf8'),
    ui: await readFile(join(root, 'src', 'ui.mjs'), 'utf8'),
  };

  let out = template;
  for (const key of ['chess', 'clock', 'game', 'i18n', 'ui']) {
    out = out.replace('{{' + key + '}}', () => stripModule(parts[key]));
  }

  // Sanity check: nessun segnaposto residuo, nessun import/export superstite.
  const leftover = out.match(/\{\{\w+\}\}/g);
  if (leftover) throw new Error('Segnaposto non sostituiti: ' + leftover.join(', '));

  const scriptBody = out.slice(out.indexOf('<script type="module">'));
  if (/^[ \t]*import\s+[^\n]*from/m.test(scriptBody)) throw new Error('import residuo nel bundle');
  if (/^[ \t]*export\s+/m.test(scriptBody)) throw new Error('export residuo nel bundle');

  await writeFile(join(root, 'index.html'), out, 'utf8');
  console.log('index.html generato:', out.length, 'byte');
}

main().catch((e) => { console.error(e); process.exit(1); });
