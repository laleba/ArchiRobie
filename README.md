# ArchiRobie: Multi-Agent Architectural Knowledge Workflows
### Conceptual Topology for Human-AI Co-Creation & Design Decision Support

Assoc. Prof. Dr. Lale Başarır | İzmir University of Economics  
**Conceptual lead:** Lale Başarır  
**Initiative:** UMAI Lab (independent research initiative)

**Project status** — The broader framework is conceptual. [Run X-Ray v14](apps/xray/README.md) for the working geometry and decision-support prototype. Start with the synthetic pavilion or open your own IFC locally.

[Application source](apps/xray/) · [Six review roles](agents/README.md) · [Tests](tests/xray.test.mjs) · [Research context](PROJECT_CONTEXT.md) · [Implementation status](PROJECT_STATUS.md) · [Decisions](DECISIONS.md)

**Proposed pilot:** Use a single design-to-fabrication case to examine whether an AI-assisted workflow can surface production constraints, compare design options, and help architects document the reasons for a decision.

---

#### 1. Vision
Rather than treating AI as a single-step image or geometry generator, **ArchiRobie** conceptualizes architectural intelligence as an orchestrated ecosystem of specialized agents working alongside the human architect. The framework focuses on structuring architectural reasoning, regulatory constraints, and experiential feedback into modular workflows.

---

#### 2. Multi-Agent System Topology

![ArchiRobie workflow diagram](docs/archirobie-workflow.svg)

The architect and orchestrator exchange information. The orchestrator routes work to the context and regulatory, spatial and generative, and human-centric and physiological evaluation agents. Their findings feed the design critique and decision matrix, which returns feedback to the architect.

---

#### 3. Core Conceptual Principles
* **Human-in-the-Loop Agency:** Maintaining the architect as the primary conceptual author and critical evaluator while delegating cross-domain synthesis to specialized agents.
* **Modular Tool Integration:** Designed to interface conceptually across computational design environments (Rhino/Grasshopper), node-based orchestration (ComfyUI, Dify), and spatial evaluation metrics.
* **Explainable Design Feedback:** Prioritizing transparent decision matrices over black-box generation.
