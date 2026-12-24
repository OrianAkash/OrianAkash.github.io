# Akash, portfolio

**Live site:** https://orianakash.github.io/

Eleven projects: a Windows app I release on my own, engine and game work from
university, algorithms coursework and design. Two of them run live on the page.

Plain HTML, CSS and JavaScript. No framework and no build step, hosted on GitHub Pages.

## What's inside

| File | What it does |
| --- | --- |
| `index.html` | All the content |
| `css/style.css` | Colour, type and layout, light and dark |
| `css/transitions.css` | The motion, with a note on what each effect is for |
| `js/viewport.js` | The 3D scene at the top, drawn on a 2D canvas |
| `js/goap.js` | The live planner demo |
| `js/seam.js` | The live image resize demo |
| `js/main.js` | Project library, videos, copy buttons, live release data |
| `js/effects.js` | Tilt, number changes, menu, card stack, loading shimmer |
| `wasm/` | The two small C++ wrappers behind the live demos |

## The live demos

`js/goap-sim.js` and `js/seam-carver.js` are C++ compiled to WebAssembly with
Emscripten. The project code is used as it is, and the files in `wasm/` only pass
calls through.

- Planner: `contract/` and `sim/` from [GOAP](https://github.com/OrianAkash/GOAP)
- Image resize: `src/` from [Algo-Assignment2](https://github.com/PotatoElijahhh/Algo-Assignment2)

```sh
# GOAP is a copy of the planner repository
em++ -std=c++17 -O3 -I GOAP wasm/goap_web.cpp GOAP/sim/*.cpp -o js/goap-sim.js \
  -sMODULARIZE -sEXPORT_NAME=createGoap -sSINGLE_FILE -sFILESYSTEM=0 \
  -sALLOW_MEMORY_GROWTH -sEXPORTED_RUNTIME_METHODS=UTF8ToString
```

## Run it locally

Open `index.html` in a browser. Everything works from disk except the embedded
videos, which open on YouTube instead.

## Update it

- **Resume:** add `resume.pdf` next to `index.html`. The download buttons appear by themselves.
- **Salad Launcher:** new GitHub releases show up in the version number and the timeline without an edit.

## Credits

- Typeface: [Urbanist](https://github.com/coreyhu/Urbanist), SIL Open Font License (`fonts/OFL.txt`)
- Several of the transitions are based on the free ones at [transitions.dev](https://transitions.dev)

## Contact

[LinkedIn](https://www.linkedin.com/in/akash-win/) or kaungthantwinakash@gmail.com
