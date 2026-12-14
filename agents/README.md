# X-Ray review roles

The [task definitions and review loop](../apps/xray/review.js) use one browser model sequentially. [Input preparation](../apps/xray/agents.js) provides measured facts and flags. The [diagram](../apps/xray/flow.js) follows review events.

| Role | Receives messages from | Responsibility |
| --- | --- | --- |
| 1. Architectural Geometry | Model snapshot only | Identify a geometric constraint |
| 2. Spatial Intelligence | 1 | Check spatial priorities |
| 3. Structural Intelligence | 1, 2 | Propose a scheme for review or defer |
| 4. Geometric Analysis | 1, 3 | Identify a dimension to examine |
| 5. Design Critic | 2, 3, 4 | Request a check or revision |
| 6. Design Advisor | 2, 3, 4, 5 | Return a recommendation to the architect |

All roles receive the snapshot. The model chooses among defined actions. The architect retains authority. The [routing test](../tests/xray.test.mjs) checks the sequence and final recipient without downloading a model.
