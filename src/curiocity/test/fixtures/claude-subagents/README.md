# claude-subagents fixture

Trimmed Claude Code 2.1.305 session layout with synthetic content:

- `<sid>.jsonl`: the main transcript.
- `<sid>/subagents/agent-*.jsonl`: one transcript per subagent; `*.meta.json` and `*.prefix.json` sit beside them and are not transcripts.

Expected usage after dedup by `message.id` (one copy per id, the last one):

| Model | input | output | cache read | cache write |
| --- | ---: | ---: | ---: | ---: |
| claude-sonnet-5-5 | 10 | 210 | 15000 | 1600 |
| claude-haiku-5-5 | 10 | 5 | 0 | 700 |
