# Galaxy Map

A static, zoomable hex map of the whole galaxy, drawn after the "Milky Way" wheel diagram: the core, the radiation zone and the storm zone (animated), 24 sectors in 8 octants divided by voids, with two octant maps placed in it:

- **Alpha Octant**: the Federation & Empire strategic map, owners as in Y168
- **Omega Octant**: the Omega map, circa Y162

Every other hex is blank. Hover over any hex for its galaxy x / y, the zone or sector it is in, and on the two maps the map hex, owner and province.

## Hosting

It is plain HTML and JavaScript with no build step and no outside dependencies. Copy this folder to any web server and open `index.html`:

```
index.html        the page
galaxyMap.js      the map: layout, drawing, hover, zoom and pan
galaxyEffects.js  the animated layer (lightning, radiation, the core)
data/             alpha.json, omega.json, colors.json
```

It must be served over http(s) (the scripts are ES modules and the data is fetched), so double-clicking `index.html` will not work. To try it locally:

```
python -m http.server 8000
```

then open http://localhost:8000/.

## Controls

- Drag to pan, mouse wheel to zoom; **Whole galaxy** (or Home), **Alpha** and **Omega** jump to those views
- **Effects** turns the animation on or off (remembered by the browser)
- **Proper Distance** puts Earth at its real distance from the core (about 26,700 light-years, at 500 light-years a hex for a galaxy 100,000 light-years across): both maps move in toward the core and the core, radiation and storm zones shrink to fit. It reloads the page with `?layout=proper`, so that view can be linked directly.

## Notes

Star Fleet Battles, Federation & Empire and their maps are trademarks and copyrights of Amarillo Design Bureau, Inc. This is an unofficial fan project.
