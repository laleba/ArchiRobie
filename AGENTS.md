# ArchiRobie session protocol

Use [laleba/ArchiRobie](https://github.com/laleba/ArchiRobie) as the shared record across ChatGPT and Codex sessions. Instructions apply throughout this repository. A conversation alone does not update this record.

## Start substantive work

1. Check the current GitHub default branch and revision. In a checkout, inspect remotes, branch, local changes and divergence before synchronizing. Preserve uncommitted work. In chat, read the files through GitHub or request current copies if access is unavailable. State any uncertainty about freshness.
2. Read [context](PROJECT_CONTEXT.md), [status](PROJECT_STATUS.md), [decisions](DECISIONS.md), the [README](README.md) and relevant local instructions. Identify the last verified result and the open question for this task.
3. Check the actual implementation and its revision. GitHub, a Sites deployment and local experiments can differ. Report discrepancies and reconcile them with evidence before relying on a claim. Never assume access to earlier chats.

## During work

- Preserve the architect's decision authority. Separate measurements, model recommendations, human decisions and unresolved assumptions.
- Keep changes scoped. Preserve existing implementations, version history, unrelated models and original data. Record units, inputs, tolerances and exclusions for geometric checks.
- Treat this repository as public. Exclude credentials, private correspondence, unpublished research documents, identifiable study data, private models, local paths and raw session exports. Use cleared summaries or synthetic examples. Check staged files and diffs for sensitive material.

## End substantive work

1. Update PROJECT_STATUS.md with date, component, source revision, changes, checks and results, limitations and next steps. Distinguish tested, implemented but unverified, proposed and blocked work. Keep prior evidence traceable.
2. Append significant decisions to DECISIONS.md with rationale, consequences and status. Link superseding entries. Update PROJECT_CONTEXT.md when objectives or scope change.
3. Review links, evidence and the exact diff, including new files. Show the proposal before committing or pushing and wait for approval. Stage only approved paths. Recheck upstream before publishing and verify the resulting GitHub revision.
4. If write access or approval is missing, provide a reviewable patch or file drafts and label them unsynchronized. Report GitHub and deployment outcomes separately.
