[日本語](README.md) | **English**

# SKY ROLL — a lab for rolling sprite stacks in full 3D

Sprite stacking piles up flat pixel-art slices until they look solid. This demo extends it so the stack **never disappears, whatever angle you roll it to**. It includes a game built on the technique and a lab where you can look inside each rendering step.

### ▶ [Play in your browser](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/?lang=en)

[![Gameplay: a biplane tips onto its side and slips between stone towers](docs/images/gameplay.gif)](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/?lang=en)

| [Play](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/?lang=en#/play) | [Lab](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/?lang=en#/lab) | [How it works](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/?lang=en#/how) |
|---|---|---|
| Tip a biplane onto its side and fly it through narrow gaps | Spin the models, view depth and samples, load your own slice strip | The steps in this README as live animations |

There are no libraries and no WebGL: plain JavaScript fills every pixel. The models are sculpted in code too, so there are no art files.

<table>
<tr>
<td><img src="docs/images/model-biplane.gif" width="138" alt="Biplane"></td>
<td><img src="docs/images/model-dragon.gif" width="138" alt="Dragon"></td>
<td><img src="docs/images/model-helicopter.gif" width="138" alt="Helicopter"></td>
<td><img src="docs/images/model-island.gif" width="138" alt="Floating island"></td>
<td><img src="docs/images/model-car.gif" width="138" alt="Car"></td>
</tr>
</table>

## The problem and the fix

A slice has no thickness. Seen edge-on it has zero area, so every layer vanishes at once. Here is the same car at the same angles, drawn both ways.

![Flat slices on the left vanish edge-on; voxels on the right stay solid](docs/images/flat-vs-solid.gif)

**Left:** flat slices. **Right:** every pixel gets a thickness of 1. These are the pixels actually filled, looking straight down while the car rolls around its nose axis:

| Roll | Flat slices | Solid voxels |
|---:|---:|---:|
| 0° | 1,318 | 1,318 |
| 30° | 1,290 | 1,296 |
| 60° | 1,005 | 1,029 |
| 80° | 692 | 730 |
| **90°** | **0** | **583** |

The game shows the same failure. Press `F` to draw with flat slices: as the plane goes sideways between the towers it disappears, leaving only the propeller, which is turning at a different angle.

![The game drawn with flat slices: the plane is gone and only its propeller is left](docs/images/gameplay-flat.gif)

## Rendering pipeline

```mermaid
flowchart LR
  A[Slice strip] --> B[Voxel grid]
  B --> C[Keep outer faces]
  C --> D[Rotate part, then model, then camera]
  D --> E[Fill 4×4 samples<br>with depth test]
  E --> F[16 samples vote on one color]
  F --> G[1 px outline]
  subgraph Once at load
    A
    B
    C
  end
  subgraph Every frame
    D
    E
    F
    G
  end
```

## The techniques, one at a time

### 1. Stack the slices

Start with horizontal cuts of the model. These are all 18 layers of the car, from the wheels and floor at top left to the roof in the last filled tile. The bottom-right layer is empty padding.

![The car's 18 slices](docs/images/slices.png)

<table>
<tr>
<td width="50%"><img src="docs/images/layers.gif" width="360" alt="The car's layers spreading apart and closing"></td>
<td width="50%"><img src="docs/images/classic.gif" width="360" alt="The car turning with the classic method"></td>
</tr>
<tr>
<td>Spread the layers and the stack of cuts becomes visible.</td>
<td>The classic method: rotate each layer and lift it 1 px above the last. It looks solid, but it can only turn around the vertical axis.</td>
</tr>
</table>

When loading, alpha of 128 or more counts as filled. Colors are stored as `value + 1` so that opaque black is never mistaken for empty space.

→ [`gridFromSheet`](src/engine.js)

### 2. Keep only the faces you can see

Treat each filled pixel as a 1×1×1 cube and it has six faces. Faces that touch a neighboring cube can't be seen from outside, so they are removed once at load time.

<img src="docs/images/faces.gif" width="360" alt="The car colored by face direction">

Colors show which way each face points. Every frame, whole directions that point away from the camera are skipped as well. At most three of the six can be visible at once.

| Model | Parts | Voxels | All faces | Kept | Removed |
|---|---:|---:|---:|---:|---:|
| Biplane | 2 | 3,401 | 20,406 | 4,260 | 79% |
| Dragon | 3 | 6,750 | 40,500 | 7,486 | 82% |
| Helicopter | 4 | 6,005 | 36,030 | 4,778 | 87% |
| Floating island | 2 | 35,945 | 215,670 | 13,268 | 94% |
| Car | 1 | 11,568 | 69,408 | 5,414 | 92% |

Hidden top and bottom faces between layers are marked instead of discarded. They close the cuts when you spread the layers apart.

→ [`compile`](src/engine.js)

### 3. Rotate around three axes

<table>
<tr>
<td><img src="docs/images/axis-roll.gif" width="230" alt="Roll"></td>
<td><img src="docs/images/axis-pitch.gif" width="230" alt="Pitch"></td>
<td><img src="docs/images/axis-yaw.gif" width="230" alt="Yaw"></td>
</tr>
<tr>
<td><b>Roll</b> around the nose axis</td>
<td><b>Pitch</b> around the left-right axis</td>
<td><b>Yaw</b> around the vertical axis</td>
</tr>
</table>

X points right, −Y toward the nose and Z up. The model is rolled, then pitched, then yawed. In any other order, a banked turn stops looking like one.

```
world    = Rz(yaw) · Rx(pitch) · Ry(roll)
screen x = X
screen y = Y·sin(elevation) − Z·cos(elevation)
nearness = Y·cos(elevation) + Z·sin(elevation)
```

The camera is orthographic, so distance doesn't change size. A voxel always covers about one pixel, which keeps the pixel density even.

→ [`orient`](src/engine.js), [`rasterize`](src/engine.js)

### 4. Remember the nearest surface

An upright stack can be drawn from the bottom layer up. Once it rotates, layer order no longer matches what is in front. Each sample therefore stores the nearest distance so far and is overwritten only by something nearer.

<table>
<tr>
<td width="50%"><img src="docs/images/heli-color.png" width="360" alt="Finished helicopter"></td>
<td width="50%"><img src="docs/images/heli-depth.png" width="360" alt="Helicopter depth buffer"></td>
</tr>
<tr>
<td>Finished image</td>
<td>Depth buffer; brighter is nearer</td>
</tr>
</table>

On screen, a cube face is a parallelogram. Convert the sample center back to face coordinates `(a, b)`: if both are within ±0.5, the sample is inside.

```js
const a = (dx * vy - dy * vx) * inv, b = (dy * ux - dx * uy) * inv;
if (a > 0.500001 || a < -0.500001 || b > 0.500001 || b < -0.500001) continue;
const dist = cz + a * uz + b * vz;   // depth on the face
if (dist <= depth[k]) continue;      // something nearer is already there
```

The rotor, cabin and skids are separate parts but share one depth buffer, so they overlap correctly in any drawing order.

→ [`drawFaces`](src/engine.js)

### 5. Let 16 samples vote

Tilted faces straddle pixel boundaries. Checking a single point makes edges flicker during rotation, so each pixel is split into 4×4 samples. That leaves the question of how to turn 16 colors into one.

<table>
<tr>
<td><img src="docs/images/vote-samples.png" width="260" alt="The 4×4 samples"></td>
<td><img src="docs/images/vote-majority.png" width="260" alt="Majority vote result"></td>
<td><img src="docs/images/vote-average.png" width="260" alt="Average result"></td>
</tr>
<tr>
<td>The samples. One grid cell becomes one final pixel</td>
<td><b>Majority vote</b> uses the most common color as is</td>
<td><b>Averaging</b> adds in-between colors and blurs the result</td>
</tr>
</table>

In one frame of the biplane, voting used **48 colors** and averaging used **442**. Ties go to the lowest RGB value, so the same pose always gives the same image.

The silhouette is decided separately from color. A pixel is inside when at least 8 of its 16 samples are filled. That rule alone breaks up thin shapes such as rotor blades, so a pixel with at least 4 is also kept if it is denser than its neighbors on both sides.

→ [`resolve`](src/engine.js)

### 6. Light with a staircase of colors

The crisp mode in the original article is unlit. This demo adds lighting while keeping the color count low. Each color gets a seven-step ramp in advance, and the angle between a face and the light picks the step. Dark steps lean toward violet and light steps toward yellow.

<img src="docs/images/ramps.png" width="450" alt="Seven-step ramps for six colors">

<table>
<tr>
<td width="50%"><img src="docs/images/light-off.png" width="360" alt="Floating island without lighting"></td>
<td width="50%"><img src="docs/images/light-on.png" width="360" alt="Floating island with lighting"></td>
</tr>
<tr>
<td>Lighting off</td>
<td>Lighting on</td>
</tr>
</table>

Crevices are darkened by ambient occlusion. At load time, the eight cells around the space in front of each face are counted, and the face drops by zero to two steps. The light is fixed in the world, so the bright side changes as the model rolls. Windows and crystals are marked as glowing and always keep their original color.

→ [`makeRamp`](src/engine.js)

### 7. Outline once, at the end

<table>
<tr>
<td width="50%"><img src="docs/images/outline-off.png" width="360" alt="Dragon without an outline"></td>
<td width="50%"><img src="docs/images/outline-on.png" width="360" alt="Dragon with an outline"></td>
</tr>
<tr>
<td>Outline off</td>
<td>Outline on</td>
</tr>
</table>

Outlining each slice would fill the interior with lines. Instead, once every part is drawn and the silhouette is final, only the empty pixels touching it are painted.

→ [`resolve`](src/engine.js)

### 8. Move parts separately

<img src="docs/images/parts.gif" width="400" alt="A dragon flapping its wings">

The dragon's wings turn at the shoulder and the propeller turns at its hub. After that, each part follows the whole model. Every part has its own grid, so gaps such as the space between the helicopter's cabin and skids stay empty.

→ [`pose`](src/models.js); all models are in [`src/models.js`](src/models.js)

### 9. Put it in a game

![Towers lined up over the sea at dusk](docs/images/scene-dusk.png)

| Piece | What it does |
|---|---|
| Sprite cache | Only the plane and its shadow are redrawn every frame. Towers, islands, stars and mines are drawn once per angle and reused |
| Matching shadow | The plane is drawn again from straight above, turned into one color and laid on the sea. Bank the plane and its shadow narrows |
| Hitbox that follows the roll | Wing width is <code>abs(cos(roll))·18 + abs(sin(roll))·7</code>, so the plane fits through gaps only on its side |
| Water | Twelve frames made at startup, with wave periods chosen to tile in both directions and loop in time |
| Reflections and time of day | Towers are flipped and drawn faintly, and day, sunset and dusk tints are multiplied over the scene |

→ [`src/game.js`](src/game.js)

## Controls

| Input | Action |
|---|---|
| Arrow keys, `WASD` or drag | Fly |
| Hold `Space` (Roll button on phones) | Stay on your side. Passing through a gap scores +300. You roll back when the lift gauge runs out |
| Tap `Space` | Barrel roll. Bounces shots back and pulls in nearby stars |
| `F` | Switch between flat slices and voxels |
| `M` | Mute |

## Rendering speed

Median time to draw one frame (Apple M2, Node.js 24, 4×4 samples, outline and lighting on, 120 frames):

| Biplane | Dragon | Helicopter | Floating island | Car |
|---:|---:|---:|---:|---:|
| 0.35 ms | 0.79 ms | 0.51 ms | 1.06 ms | 0.44 ms |

## Run it locally

With Node.js there is nothing to install.

```bash
npm start
```

Then open `http://localhost:5178`.

```bash
npm test
```

This runs ten checks, including face counts, edge-on area, staying visible through all 360°, depth order and palette.

```bash
npm run docs
```

This redraws the diagrams in this README with the same renderer as the demo. The four game images were captured in a browser. `node tools/measure.mjs` reproduces the numbers in the tables.

### Use your own art

Make a PNG with equal-sized slices in one row, **bottom layer at the far left**, nose pointing up. In the lab, choose "Load your own strip" and set the number of layers. To try it out, use [`examples/car-18layers.png`](examples/car-18layers.png) (18 layers). Images are processed inside your browser and never sent anywhere.

From code:

```js
import { Target, compile, gridFromSheet, render, toRGBA } from './src/engine.js';

const mesh = compile(gridFromSheet(imageData, 18)); // once, at load
const target = new Target(80);                      // 80×80 pixels
render(target, [{ mesh }], { yaw: -35, roll: 90, elev: 36 });
ctx.putImageData(new ImageData(toRGBA(target.out), 80, 80), 0, 0);
```

## Files

| Path | Contents |
|---|---|
| [`src/engine.js`](src/engine.js) | The renderer. Depends on neither the browser nor Node.js |
| [`src/models.js`](src/models.js) | Models sculpted in code |
| [`src/game.js`](src/game.js) | The game |
| [`src/lab.js`](src/lab.js), [`src/how.js`](src/how.js) | The lab and How it works pages |
| [`tests/`](tests) | Automated tests |
| [`tools/`](tools) | Diagram generator (with its own PNG and GIF writers), measurements, local server |

## Credits

Based on the ideas in SpriteCook's article [Sprite stacking with full 3D rotation](https://www.spritecook.ai/blog/sprite-stacking-3d-rotation). The code, models and images here were made for this repository and include none of the article's code or pictures. The lighting ramps, ambient occlusion and game are additions of this project.
