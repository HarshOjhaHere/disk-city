// Copies the two pixel fonts (SIL Open Font License) from npm into disk-city/fonts, so the app works offline.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules', '@fontsource'), out = join(root, 'disk-city', 'fonts');
mkdirSync(out, { recursive: true });
const files = [
  ['dotgothic16', 'dotgothic16-latin-400-normal.woff2'],
  ['pixelify-sans', 'pixelify-sans-latin-500-normal.woff2'],
  ['pixelify-sans', 'pixelify-sans-latin-700-normal.woff2'],
];
for (const [pkg, f] of files) copyFileSync(join(nm, pkg, 'files', f), join(out, f));
copyFileSync(join(nm, 'dotgothic16', 'LICENSE'), join(out, 'OFL-DotGothic16.txt'));
copyFileSync(join(nm, 'pixelify-sans', 'LICENSE'), join(out, 'OFL-PixelifySans.txt'));
writeFileSync(join(root, 'disk-city', 'fonts.css'),
  "@font-face{font-family:'DotGothic16';font-weight:400;font-display:swap;src:url(fonts/dotgothic16-latin-400-normal.woff2) format('woff2')}\n" +
  "@font-face{font-family:'Pixelify Sans';font-weight:500;font-display:swap;src:url(fonts/pixelify-sans-latin-500-normal.woff2) format('woff2')}\n" +
  "@font-face{font-family:'Pixelify Sans';font-weight:700;font-display:swap;src:url(fonts/pixelify-sans-latin-700-normal.woff2) format('woff2')}\n");
console.log('fonts copied');
