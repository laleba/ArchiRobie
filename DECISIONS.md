# ArchiRobie decision record

Recorded 2026-12-14. Entries summarize current practice and proposals at review time. Append later changes with a reference to the decision they supersede.

## D01 · Shared project record — adopted

Use GitHub for cross-session continuity because chat histories and desktop checkouts can diverge. Follow [AGENTS.md](AGENTS.md) at both session boundaries. Record external revisions in [status](PROJECT_STATUS.md). Moving application code to GitHub requires a separate review of provenance and disclosure risks.

## D02 · Architectural authority — adopted principle

Keep the architect responsible for selecting, revising or rejecting a proposal. Distinguish measured evidence from generated explanations so disagreement and deferral remain observable. The current review export captures agent output. A complete human decision and fabrication record remains proposed.

## D03 · Bounded review — implemented in X-Ray

Use one browser model with six role prompts, predefined message dependencies and bounded actions. This makes message provenance inspectable and keeps geometric calculations in code. The trade-off is limited exploration. The diagram represents application events and provides no access to private model reasoning.

## D04 · Levels and geometry — partially implemented

Retain IFC levels for navigation and scheme comparison. Check actual slab surfaces independently because a single datum can hide changes in elevation. The 0.15 m discrepancy threshold is a prototype diagnostic. It carries no regulatory authority. Automatic relocation remains deferred because a surface contact alone cannot establish a support path.

## D05 · Version preservation — adopted

Keep earlier Sites versions and issue changes as new versions so behavior can be compared across releases. Record the source revision and deployment outcome independently of GitHub documentation changes.

## D06 · Fabrication as an evaluation boundary — proposed

Start with one design-to-fabrication case to compare predictions, human interventions and physical outcomes. This could reveal when computational evidence is insufficient. The study design, evaluation criteria and permissible scope of autonomy remain open. No autonomous fabrication is authorized by this proposal.

## D07 · Visible alternatives before agent review — implemented in Sites v14

Expose system choices and their geometry flags before optional AI review. Keep architectural effects and unresolved checks visible alongside measured plan runs. A radial arm, a roof strip and a concrete half-bay represent different distances, so the matrix does not rank systems by length. The architect selects a study for further review.

## D08 · Portable X-Ray source — adopted, extends D01

Track the v14 application in GitHub with a synthetic pavilion replacing the Sites project preview. Restore browser dependencies from the npm lockfile. Keep runtime role modules together with the application to avoid duplicate implementations. GitHub and Sites have independent histories and publishing to one does not update the other.
