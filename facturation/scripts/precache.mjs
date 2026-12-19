// Après `next build` (lancé automatiquement par `npm run build`) : écrit dans
// out/sw.js la liste de tous les fichiers du site et un numéro de version.
// Le service worker les met en cache dès l'installation : toutes les pages
// (y compris l'éditeur de facture) et la création de PDF marchent hors ligne,
// même celles jamais ouvertes. Le numéro change à chaque nouveau contenu, donc
// le navigateur installe la nouvelle version et jette l'ancien cache.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const OUT = process.argv[2] ?? 'out';
const SKIP = [
  /^sw\.js$/, /^\.nojekyll$/, /^404(\.html|\/)/, /^_not-found\//, /\.map$/,
  /^fonts\/.*\.(txt|md)$/, // licences et notes : utiles dans le dépôt, pas hors ligne
];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = walk(OUT)
  .map((full) => relative(OUT, full).split(sep).join('/'))
  .filter((path) => !SKIP.some((re) => re.test(path)))
  .sort();

const hash = createHash('sha256');
for (const path of files) hash.update(path).update('\0').update(readFileSync(join(OUT, path)));
const version = hash.digest('hex').slice(0, 12);

// Une page « x/index.html » est demandée sous l'adresse « x/ ».
const urls = files.map((path) => (path === 'index.html' ? '' : path.replace(/(^|\/)index\.html$/, '$1')));

const swPath = join(OUT, 'sw.js');
const sw = readFileSync(swPath, 'utf8');
const VERSION_RE = /^const BUILD = '[^']*';$/m;
const LIST_RE = /^const PRECACHE = \[.*\];$/m;
if (!VERSION_RE.test(sw) || !LIST_RE.test(sw)) {
  console.error('precache: repères BUILD / PRECACHE introuvables dans sw.js');
  process.exit(1);
}
writeFileSync(swPath, sw
  .replace(VERSION_RE, `const BUILD = '${version}';`)
  .replace(LIST_RE, `const PRECACHE = ${JSON.stringify(urls)};`));

const size = files.reduce((n, path) => n + statSync(join(OUT, path)).size, 0);
console.log(`precache: ${files.length} fichiers (${(size / 1024 / 1024).toFixed(1)} Mo), version ${version}`);
