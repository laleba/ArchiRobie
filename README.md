# ArchiRobie: Multi-Agent Architectural Knowledge Workflows
### Conceptual Topology for Human-AI Co-Creation & Design Decision Support

Assoc. Prof. Dr. Lale Başarır | İzmir University of Economics  
**Conceptual lead:** Lale Başarır  
**Initiative:** UMAI Lab (independent research initiative)

**Project status:** Concept-stage multi-agent framework for architectural design decisions. Public materials describe the agent architecture and decision workflow.

**Proposed pilot:** Use a single design-to-fabrication case to examine whether an AI-assisted workflow can surface production constraints, compare design options, and help architects document the reasons for a decision.

---

#### 1. Vision
Rather than treating AI as a single-step image or geometry generator, **ArchiRobie** conceptualizes architectural intelligence as an orchestrated ecosystem of specialized agents working alongside the human architect. The framework focuses on structuring architectural reasoning, regulatory constraints, and experiential feedback into modular workflows.

---

#### 2. Multi-Agent System Topology

```mermaid
flowchart TD
    Architect([Human Architect / Conceptual Lead]) <--> Orchestrator[Orchestrator Agent]
    Orchestrator --> Context[Context & Regulatory Agent]
    Orchestrator --> Spatial[Spatial & Generative Workflow Agent]
    Orchestrator --> HumanEval[Human-Centric & Physiological Evaluation Agent]
    Context --> Synthesis[Design Critique & Decision Matrix]
    Spatial --> Synthesis
    HumanEval --> Synthesis
    Synthesis --> Architect
```

---

#### 3. Core Conceptual Principles
* **Human-in-the-Loop Agency:** Maintaining the architect as the primary conceptual author and critical evaluator while delegating cross-domain synthesis to specialized agents.
* **Modular Tool Integration:** Designed to interface conceptually across computational design environments (Rhino/Grasshopper), node-based orchestration (ComfyUI, n8n, Langflow), and spatial evaluation metrics.
* **Explainable Design Feedback:** Prioritizing transparent decision matrices over black-box generation.
