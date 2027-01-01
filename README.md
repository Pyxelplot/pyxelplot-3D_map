# Pyxelplot 3D viewer (`pyxelplot-3D_map`)

View a Pyxelplot floor plan in 3D, one floor at a time. Served at https://pyxelplot.github.io/3D/ and opened from the planner's **3D view** button.

Built with [three.js](https://threejs.org/) 0.170.0, loaded from jsDelivr through an import map. There is no build step.

## Features

- Floor switching, rotate, zoom and pan
- Top view, reset view, show or hide room names
- Walls with door and window openings, glass, open door leaves
- Columns, stairs, balcony railings and floor openings above stairs
- Soft shadows and the planner's light or dark theme

## Controls

| Action | Mouse | Touch |
|---|---|---|
| Rotate | Drag | One finger |
| Zoom | Scroll | Pinch |
| Pan | Right-drag | Two fingers |

## Data source

The viewer reads the design the planner saved in `localStorage` under `pyxelplot:design:v6`. If there is none, it loads the sample `/map-genre/output.json`. It redraws when the planner saves a new design in another tab.

It uses `rooms`, `walls`, `pillars`, `summary` and `input` from the planner's JSON.

## Geometry

**Axes.** Plan `(x, y)` becomes world `(x, height, -y)`, because three.js treats Y as up. Feet are converted with `k = 0.3048`.

**Walls.** For a wall from `p1` to `p2` with unit direction `u`, each opening end `h` is projected onto the wall:

```
t = (h - p1) · u                   position along the wall
d = |(h - p1) × u|                 distance from the wall line
```

Openings with `d ≤ thickness/2 + 0.08 m` belong to that wall. The wall is then built from boxes around each gap: a lintel above 2.1 m, and for windows a sill up to 0.9 m with a glass pane between.

**Stairs.** Treads and landings are ordered by their distance along the climb arrow. The rise per step is floor height divided by the number of steps, counting one extra riser if the last step is a tread. The footprint is shrunk where it would block a door or window, so the 3D stair can differ slightly from the 2D drawing.

**Camera.** The view is centred on the floor's bounding box. The distance scales with the larger plan dimension and increases on narrow screens.

## Files

| File | Purpose |
|---|---|
| `index.html` | Toolbar, canvas container, import map |
| `viewer.js` | Scene, geometry and controls |
| `style.css` | Layout and themes |

## Run locally

The viewer must share an origin with the planner to read its saved design.

```bash
git clone https://github.com/Pyxelplot/pyxelplot.github.io
git clone https://github.com/Pyxelplot/pyxelplot-3D_map
mkdir site
cp -r pyxelplot.github.io/map-genre site/
cp -r pyxelplot-3D_map site/3D
cd site && python3 -m http.server 8000
```

Open http://127.0.0.1:8000/3D/ to see the sample. To generate your own plan, also run `python3 pyxelplot.github.io/backend/server.py` in another terminal and use `/map-genre/` on port 8000.

## Deployment

The `pyxelplot.github.io` workflow copies this repo to `/3D/`. After pushing here, run that workflow to publish the change.

## Limitations

- Shows one floor at a time, with no stacked whole-building view
- No roof or furniture
- Needs WebGL and access to jsDelivr
