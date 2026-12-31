// Saves the game's Google Fonts into the built copy so it looks the same offline.
// Only edits dist/, never the source files.
import fs from 'node:fs';

const htmlPath = 'dist/index.html';
let html = fs.readFileSync(htmlPath, 'utf8');
const link = html.match(/<link[^>]+href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"[^>]*>/);
if (!link) throw new Error('Google Fonts link not found in ' + htmlPath);

async function get(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36' },
  });
  if (!res.ok) throw new Error(res.status + ' ' + url);
  return res;
}

let css = await (await get(link[1].replaceAll('&amp;', '&'))).text();
fs.mkdirSync('dist/fonts', { recursive: true });
const urls = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]))];
if (!urls.length) throw new Error('No font files found');
for (const [i, url] of urls.entries()) {
  const name = `font-${i}.woff2`;
  fs.writeFileSync(`dist/fonts/${name}`, Buffer.from(await (await get(url)).arrayBuffer()));
  css = css.replaceAll(url, `./${name}`);
}
fs.writeFileSync('dist/fonts/fonts.css', css);
html = html
  .replace(link[0], '<link rel="stylesheet" href="./fonts/fonts.css" />')
  .replace(/\s*<link rel="preconnect"[^>]*>/g, '');
fs.writeFileSync(htmlPath, html);
console.log(`Saved ${urls.length} font files`);
