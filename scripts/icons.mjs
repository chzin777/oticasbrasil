/* Fonte de ícones só com os ícones usados no site (a completa pesa quase 4 MB).
   node scripts/icons.mjs          gera src/fonts/icons.woff2 e icons.json de novo (precisa de internet)
   node scripts/icons.mjs --check  roda antes do build: falha se algum ícone usado não está na fonte */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const LIST = 'src/fonts/icons.json';
const FONT = 'src/fonts/icons.woff2';
const CODEPOINTS = 'https://raw.githubusercontent.com/google/material-design-icons/master/variablefont/MaterialSymbolsOutlined%5BFILL%2CGRAD%2Copsz%2Cwght%5D.codepoints';

const sources = ['src', 'app'].flatMap((folder) => readdirSync(folder, { recursive: true })
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => [path.join(folder, file), readFileSync(path.join(folder, file), 'utf8')]));

if (process.argv.includes('--check')) {
  const known = new Set(JSON.parse(readFileSync(LIST, 'utf8')));
  const missing = new Set();
  for (const [file, text] of sources) {
    // Texto direto dentro do ícone, opções do tipo {aberto ? 'a' : 'b'} e propriedades icon: 'nome' / icon="nome"
    for (const [, content] of text.matchAll(/material-symbols-outlined[^>]*>([^<]{1,200})</g)) {
      const names = /^\s*[a-z0-9_]+\s*$/.test(content)
        ? [content.trim()]
        : [...content.matchAll(/[?:]\s*'([a-z0-9_]+)'/g)].map((match) => match[1]);
      names.filter((name) => !known.has(name)).forEach((name) => missing.add(`${name} (${file})`));
    }
    for (const [, name] of text.matchAll(/\bicon(?::\s*|=)['"]([a-z0-9_]+)['"]/g)) {
      if (!known.has(name)) missing.add(`${name} (${file})`);
    }
  }
  if (missing.size) {
    console.error(`Ícones fora da fonte do site: ${[...missing].join(', ')}.\nRode: node scripts/icons.mjs`);
    process.exit(1);
  }
} else {
  const available = new Set((await (await fetch(CODEPOINTS)).text()).split('\n').map((line) => line.split(' ')[0]).filter(Boolean));
  const names = new Set();
  for (const [, text] of sources) {
    for (const [, a, b, c] of text.matchAll(/['"`]([a-z0-9_]{2,40})['"`]|>\s*([a-z0-9_]{2,40})\s*<|^\s*([a-z0-9_]{2,40})\s*$/gm)) {
      const name = a || b || c;
      if (available.has(name)) names.add(name);
    }
  }
  const sorted = [...names].sort();
  const css = await (await fetch(
    `https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,400,0..1,0&icon_names=${sorted.join(',')}`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' } },
  )).text();
  const url = css.match(/url\((https:[^)]+)\) format\('woff2'\)/)?.[1];
  if (!url) throw new Error('O Google Fonts não devolveu a fonte de ícones.');
  const font = Buffer.from(await (await fetch(url)).arrayBuffer());
  writeFileSync(FONT, font);
  writeFileSync(LIST, `${JSON.stringify(sorted, null, 1)}\n`);
  console.log(`${sorted.length} ícones, ${Math.round(font.length / 1024)} KB`);
}
