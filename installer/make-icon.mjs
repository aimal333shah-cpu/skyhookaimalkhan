import fs from 'node:fs';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const encoded = fs.readFileSync(new URL('./khan-logo.webp.b64', import.meta.url), 'utf8').trim();
const webp = Buffer.from(encoded, 'base64');
const png = await sharp(webp).resize(256, 256, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
const ico = await pngToIco(png);
fs.writeFileSync(new URL('./icon.ico', import.meta.url), ico);
console.log('Created 256px KHAN lion Windows icon');
