# X-Ray v14

This public edition uses the application from Sites revision `e950c3982ce502f9a044c409679e91ab8552ce38`. A generated 12 × 18 m pavilion replaces the project-specific loader and model. The demo uses the viewer's metre coordinates with Y up. It has one slab and a curved roof, so the two-level concrete workflow needs a separate IFC.

## Run locally

From the repository root with Node.js 22 or 24, npm and Python 3 installed, run the following commands.

```sh
cd apps/xray
npm ci --ignore-scripts
npm run vendor
npm test
python -m http.server 8080 --bind 127.0.0.1
```

Open [the pavilion](http://127.0.0.1:8080/). Select a proposal, expand **Compare systems** and check the support warnings. **Open another IFC** reads a local model. [Massing](http://127.0.0.1:8080/kutle.html) and the [workshop example](http://127.0.0.1:8080/ornek.html) are separate entry points. Use HTTP so that browser modules and workers load correctly.

**Run six agents** starts optional inference. WebGPU mode may download more than 1 GB of model assets on first use. Browser AI requires a compatible browser with local model support. Geometry and the comparison matrix work without inference. Treat review exports as potentially sensitive.

## Implementation

- [Geometry](ifc-design.js) generates up to eight wireframe alternatives. [IFC reading](ifc-read.js), [plan extraction](ifc-pilot.js) and [whole-building review](ifc-review.js) have separate responsibilities.
- [Review roles](../../agents/README.md) consume measured inputs and selected earlier messages. [Tests](../../tests/xray.test.mjs) run with Node and fixed responses. Run them without installing browser assets using `node --test ../../tests/xray.test.mjs` from this folder.
- [Dependency preparation](prepare-vendor.mjs) copies Three.js 0.183.2, web-ifc 0.0.80 and WebLLM 0.2.80 with license files into the ignored vendor directory. It rewrites the OrbitControls import to a relative URL. Preserve third-party notices when distributing a built copy.

Study geometry and surface hits do not verify capacity, bearing, stability or fabrication feasibility. Do not commit project models, credentials or review exports.
