# Options for MEDIUM work, side by side

Full files, laid out as under `instructions/r3/core/`. Each folder holds only the files that matter for the option; everything else comes from the library.

| Folder | What the agents do | State | Unseen medium task, Claude Sonnet 5.6 medium, medians, graded blind |
|---|---|---|---|
| `medium-careful/` | Main designs and plans; a strong model (architect) reviews the plan before code; other agents review and validate the code | Shipped (plugins 3.1.47) | 2 runs: $6.00, 1785 s, 19/20, no major defect |
| `medium-one-worker/` | Main passes the request on word for word; one `implementer` does everything and checks itself | Not shipped. As tested: `variants/ONE.patch` on commit `15d31562` | 3 runs: $2.06, 1023 s, 17/20, one major defect per run |
| `medium-plan-review/` | One worker, but a strong model first reviews a plan of a few lines | To be written and tested by the next optimizer | - |

- **Why a third option:** in both careful runs the plan review named a major defect before any code existed. The later reviews of finished code found little. The third option tries to keep that one step and drop most of the rest.
- **The one-worker files are older than the shipped ones.** They lack what was added later for safety: risky work is at least medium, work that grows comes back unedited, the user's own changes stay untouched. Take these from the shipped `implementer.md` and `orchestration/SKILL.md` before any use.
- Small work is not a question any more: it goes to one worker in all options.
