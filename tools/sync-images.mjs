// Copies the OpenMoji SVG of every emoji used in src/ into public/images/emoji/.
// File names are the emoji code points without variation selectors (see src/content/pictures.ts).
// OpenMoji — https://openmoji.org — CC BY-SA 4.0.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'node_modules', 'openmoji', 'color', 'svg');
const target = join(root, 'public', 'images', 'emoji');

const hex = char => char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
export const emojiKey = emoji => [...emoji].map(hex).filter(code => code !== 'FE0F').join('-');

function files(directory) {
  return readdirSync(directory).flatMap(name => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? files(path) : /\.(tsx?|json)$/.test(name) ? [path] : [];
  });
}

function openmojiFile(emoji) {
  const full = [...emoji].map(hex).join('-');
  for (const name of [full, emojiKey(emoji)]) {
    const path = join(source, `${name}.svg`);
    if (existsSync(path)) return path;
  }
  return undefined;
}

if (!existsSync(source)) {
  console.error('openmoji is not installed: run npm install first.');
  process.exit(1);
}
const emojis = new Set();
for (const file of files(join(root, 'src'))) {
  for (const match of readFileSync(file, 'utf8').matchAll(/\p{RGI_Emoji}/gv)) emojis.add(match[0]);
}
// Country flags are computed from their ISO code (src/content/geo), not written in the sources.
for (const [code] of JSON.parse(readFileSync(join(root, 'src', 'content', 'geo', 'countries.json'), 'utf8'))) {
  emojis.add(String.fromCodePoint(...[...code].map(letter => 0x1f1e6 + letter.charCodeAt(0) - 65)));
}
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
const missing = [];
for (const emoji of emojis) {
  const file = openmojiFile(emoji);
  if (file) copyFileSync(file, join(target, `${emojiKey(emoji)}.svg`));
  else missing.push(emoji);
}
console.log(`OpenMoji: ${emojis.size - missing.length}/${emojis.size} images copied to public/images/emoji`);
if (missing.length) console.log(`Without OpenMoji image (system emoji used instead): ${missing.join(' ')}`);
