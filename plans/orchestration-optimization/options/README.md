# Options for MEDIUM work, side by side

Full files, laid out as under `instructions/r3/core/`. Each folder holds only the files that matter for the option; everything else comes from the library.

| Folder | What the agents do | State | Unseen task of round 3 (`harbor`), Claude, blind graded | Shop task (`shopfeature`), Claude, blind graded |
|---|---|---|---|---|
| `medium-careful/` | Main designs and plans; a strong model (architect) reviews the plan before code; other agents review and validate the code | Shipped (plugins 3.1.47) | 2 runs: $4.47, 2485 s, 18 and 19 of 20, no major defect | 2 runs: $6.00, 1785 s, 19/20, no major defect |
| `medium-one-worker/` | Main passes the request on; one `implementer` does everything and checks itself | Not shipped, refuted: a major defect per run | with a plan step but no reviewer, 3 runs: $1.70, 674 s, 18 to 19 of 20, a major defect or worse in each | 3 runs: $2.06, 1023 s, 17/20, one major defect per run |
| **`medium-plan-review/`** | One worker writes a short plan, a strong model refutes it once, the same worker builds and proves | **Recommended for Claude, ready to merge.** Codex keeps the careful path inside this text | 2 runs: $2.84, 865 s, 19 and 20 of 20, no major defect | 1 run: $2.87, 1240 s, 18/20, no major defect |

- On a third task (one new field in three repositories) the plan review costs the same as the careful text ($3.92 against $3.71) and is better: see `../FINDINGS.md`.
- `medium-plan-review/` is variant R30. Claude ran R22; the differences are named in `../FINDINGS.md`, "Limits of this evidence".
- The one-worker files are older than the shipped ones and lack later safety rules. They stay here as a record only.
- Small work goes to one worker in all options.
