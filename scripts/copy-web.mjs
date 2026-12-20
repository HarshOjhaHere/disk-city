// Copies the viewer into dist/ for the desktop app. Your own scan (data.js) and the sample are left out on purpose.
import { cpSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'disk-city'), out = join(root, 'dist');
const keep = ['index.html', 'style.css', 'fonts.css', 'boot.js', 'settings.js', 'life.js', 'islands.js', 'planes.js', 'tour.js', 'qol.js', 'battle.js', 'city.js', 'apps.js', 'ui.js', 'sound.js', 'fonts'];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of keep) cpSync(join(src, f), join(out, f), { recursive: true });
console.log('dist/ ready:', readdirSync(out).join(', '));
