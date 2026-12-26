# Ridgeline Works

An open-world 3D construction site in the hills, played in the browser. Walk the site as a worker, climb into any machine, dig, haul, grade and lift.

**Machines:** excavator (bucket and rock breaker), bulldozer, 6×4 dump truck, 50 t crane. **Hand tools:** shovel, sledgehammer, jackhammer, bare hands.

## Run

Double-click `Play.bat` on Windows or `Play.command` on a Mac (on Linux, run `./Play.command`). It starts a small server that only your computer can reach and opens the game in your browser. Keep its window open while you play.

Any static server works too:

```
npx http-server .        # or: python3 -m http.server
```

`index.html` loads the bundle in `dist/`. After changing anything in `js/`, open `dev.html` to try it straight from the sources, then rebuild the bundle:

```
npm i --no-save esbuild
node tools/build.mjs
```

## Controls

| Key | On foot | In a machine |
|---|---|---|
| W A S D | move | drive |
| Mouse | look | look |
| E | enter the nearest machine | get out |
| Left click / F | use tool | main action (dig and load, hook) |
| 1–4 | switch tool | |
| Shift / Space | run (swim faster) / jump | |
| V, X, G, R, H | | camera, attachment or outriggers, laser grade, ripper, horn |
| C, P | hide controls, pause | same |
| Ctrl+Shift+Enter | open the code box | |

Gamepads and touch screens work too. Wade into the lake and you swim.

## Breaking the quarry face

Fit the breaker (X), press F to set the chisel, push with I until the outer arc is in its green band, and hold Space. Each blow (3.5 kJ, 8 per second) is computed separately in `js/breaker.js`: energy enters by the square of the cosine of the chisel angle, needs 16–36 kN of push (limited by what would tip a 21 t machine), and only the part above a Griffith-style threshold grows the crack. Free edges break more easily than hemmed-in rock, and rock dust cushions a chisel that stays in one place. The fracture energy is that of well jointed rock, so blocks take well under a minute instead of several. The ground retreats and about the same volume falls as loose rock, which counts toward the job once it comes to rest. Only the south wall lies inside the site.

## Music and nature

The score is an original piece written for the game (`js/music.js`): felt piano, wooden flute and slow strings with a valley echo, synthesised live, about three minutes per pass with the lead and the key changing each time. It drops back while a machine is running and has its own slider on the pause screen; N turns it on and off. `js/nature.js` makes the wind, pines, lake and birds. They follow the listener's surroundings, and the gusts use the same formula that bends the trees.

## How it is made

Plain ES modules, three.js and Rapier, bundled with esbuild. The ground is a live 25 cm height field, so digging, tipping and grading move real volume. `tools/` holds the offline bakers for terrain, forest density, far shadows, the cloud panorama and the distant trees. After `tools/pack.py`, run `tools/pack_load.py`; after changing the tree models, run `tools/bake_trees.mjs` first.

## Credits

- three.js (MIT), Rapier (Apache 2.0), Barlow typeface (SIL OFL, see `assets/font/OFL.txt`)
- Ground, rock and bark textures: CC0, from ambientCG / cc0textures by way of the Terrain3D and godot_hterrain_demo projects
