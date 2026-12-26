// Renders the distant-tree atlas (6 tree types x 8 directions) from the live tree models and writes it as raw RGBA.
// usage: node tools/bake_trees.mjs <url of the site, e.g. http://localhost:8000> <out dir>; then tools/pack_load.py <out dir>
import { createRequire } from 'module'; import { writeFileSync } from 'fs';
const { chromium } = createRequire('/opt/')('playwright'); const [, , url, dir] = process.argv;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 320, height: 200 } });
await p.goto(url + '/dev.html?manual&q=0'); await p.waitForFunction(() => window.G && G.ready, null, { timeout: 90000 });
const s = await p.evaluate(async () => { const { bakeImpostors } = await import(new URL('js/bake.js', location.href).href), { W, H, out } = bakeImpostors.call(G.world.forest, G.r); const b64 = a => { let t = ''; for (let i = 0; i < a.length; i += 32768) t += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(t); }; return { W, H, out: out.map(b64) }; });
writeFileSync(dir + '/imp_c.raw', Buffer.from(s.out[0], 'base64')); writeFileSync(dir + '/imp_n.raw', Buffer.from(s.out[1], 'base64')); console.log(s.W, s.H); await b.close();
