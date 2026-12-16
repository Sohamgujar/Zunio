# Session handoff

This workspace uses a 120,000-token automatic compaction threshold. When current context usage is available and reaches 110,000 tokens, run the `session-handoff` skill at the next opportunity to leave room for writing the checkpoint. Use current context occupancy, excluding cumulative usage across requests.

After automatic compaction, use the retained summary to run `session-handoff` before resuming implementation if the checkpoint was skipped or further work made it stale. For automatic handoffs, save the continuation prompt in `docs/HANDOFF.md` and continue the active task in the compacted thread. Only present a copy-paste prompt and stop when the user requests a session wrap-up.
