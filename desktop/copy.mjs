/* Copies the editor (the folder above) into app/, for packing into an installer (npm run dist). */
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), out = path.join(here, 'app');
const KEEP = ['index.html', 'manifest.webmanifest', 'sw.js', 'LICENSE', 'llms.txt', 'AGENTS.md', 'assets', 'css', 'js', 'vendor', 'examples', 'tutorials', 'docs', 'ai'];
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
for (const k of KEEP) { const f = path.join(root, k); if (fs.existsSync(f)) fs.cpSync(f, path.join(out, k), { recursive: true }); }
console.log('Copied the editor into desktop/app/.');
