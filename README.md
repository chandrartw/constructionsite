# Ridgeline Works

An open-world 3D construction site in the hills, played in the browser. Walk the site as a worker, climb into any machine, dig, haul, grade and lift.

**Machines:** excavator (bucket and rock breaker), bulldozer, 6×4 dump truck, 50 t crane. **Hand tools:** shovel, sledgehammer, jackhammer, bare hands.

## Run

No build step. Serve the folder and open it:

```
npx http-server .        # or: python3 -m http.server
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

## How it is made

Plain ES modules, three.js and Rapier. The ground is a live 25 cm height field, so digging, tipping and grading move real volume. `tools/` holds the offline bakers for terrain, forest density, far shadows and the cloud panorama.

## Credits

- three.js (MIT), Rapier (Apache 2.0), Barlow typeface (SIL OFL, see `assets/font/OFL.txt`)
- Ground, rock and bark textures: CC0, from ambientCG / cc0textures by way of the Terrain3D and godot_hterrain_demo projects
