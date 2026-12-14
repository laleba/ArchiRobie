# ArchiRobie implementation status

Last reviewed 2026-12-14. See [scope](PROJECT_CONTEXT.md), [decisions](DECISIONS.md) and [session protocol](AGENTS.md).

## Source map

| Source | Verified scope |
| --- | --- |
| GitHub master at [ee70bdb](https://github.com/laleba/ArchiRobie/commit/ee70bdb) before this documentation change | README and workflow SVG. This checkout alone cannot build the prototypes. |
| [X-Ray](https://archirobie-revit-xray.lbideo.chatgpt.site/) and [massing view](https://archirobie-revit-xray.lbideo.chatgpt.site/kutle) | Separate Sites v13, source revision `5962734f59855d59e4eac9199eb233280bff0057`. Deployment succeeded. Versions 1–13 were listed after release. |
| Local workspace | Separate Sites checkout, standalone X-Ray HTML and Rhino office coordination experiment. No equivalence between the standalone HTML and v13 has been verified. |

## Implemented in X-Ray

- Browser IFC geometry reading, level-based plans, roof and lower-level selection, perimeter and centre scheme comparison, and a separate massing study.
- A 3D slab scan tests vertical rays below proposed roof support points against visible slab triangles. It reports the highest hit below each point and counts differences over 0.15 m from the selected datum. The summary enters the review input. Generated support feet still use the common datum.
- One local language model serves six sequential roles through WebGPU or browser AI. Architectural Geometry, Spatial Intelligence, Structural Intelligence, Geometric Analysis, Design Critic and Design Advisor receive selected earlier messages. Each chooses from defined actions and can give a short reason. Invalid choices defer. The architect receives the final recommendation.
- The English panel includes an event-driven communication map, role inspection, live following, stop and record export. Routing is predefined. There is no independent negotiation or automatic design approval.

## Evidence and limits

| Check | Result and boundary |
| --- | --- |
| v13 release | Node syntax checks passed for flow.js, review.js, ifc-app.js and ifc-design.js. Publication confirms deployment only. |
| Review routing, 2026-12-14 | Invoked review.js with one synthetic scheme and a fixed valid response. Observed 12 events, inbox sizes 0, 1, 2, 2, 3, 4 and final delivery to Architect. This isolates routing from inference and rendering. |
| Browser review | A prior local run exercised all six roles. The v13 map loaded in the waiting state. A browser timeout left live highlighting, delivery animation and interaction unverified end to end. Model availability depends on browser support and download access. |
| Mimar Sinan preview, first roof | At +6.50 m, 8/8 perimeter and 9/9 centre rays hit slabs. Respectively 5 and 6 hits differed by over 0.15 m. Hit elevations ranged from −3.00 to +6.50 m. The input model is outside this repository. |
| Separate Rhino 9 experiment | Recorded Python checks detected an intentional beam–duct overlap of 48,000,000 mm³. Services were revised before supports. The final report recorded 59 elements, a 50 mm beam–duct gap and zero reported issues under the declared box rules. Reviewed existing artifacts without rerunning Rhino. |

Slab intersections cannot confirm bearing, load paths or fabrication feasibility. The office checks use axis-aligned envelopes with a 0.01 mm tolerance. Neither experiment establishes engineering adequacy or regulatory compliance. No physical pilot or study outcomes are reported.

## Next work

1. Verify v13 live routing, role selection, follow, stop, restart and export in both views. Record browser, model and failures.
2. Add shareable synthetic fixtures for stepped slabs, openings and missing intersections. Compare per-point candidate elevations with the common datum and flag unresolved cases for human review.
3. Inventory dependencies, rights and sensitive assets before proposing a separate source migration. Preserve Sites history and define reproducible tests in GitHub.
4. Define a fabrication pilot and human review checkpoints as described in the [research context](PROJECT_CONTEXT.md).
