# Agent instructions

## Devin coordination on the RTX team hub

Both independent Devin accounts use the same [Pi Factory RTX hub](https://github.com/EleazarMD/pi-agent/tree/main/factory#rtx-hub-for-two-devin-accounts), with separate bearer tokens. Never put the token in Git, notes, or handoffs.

1. Before editing or running code-changing commands, call `whoami`, `list_handoffs`, and `list_claims` for this repository (use `EleazarMD/ecosystem-dashboard`). Use `hub_status` or `list_tasks` to find open work; create a task if none covers your assignment.
2. Call `claim_task` for the task and `claim_repo` with its ID and the exact Git branch. Start work only after both succeed. If the hub is unreachable or a claim conflicts, pause and report the blocker; do not work around it. If you claimed a task but cannot get its branch, reopen the task with `update_task`.
3. Renew the branch claim before its TTL expires and log progress via `update_task`. Commit each logical unit and run `git status` before handing off; make any required repo rule updates in the same commit. Post a `post_handoff` note with the branch, commit or PR, verification, and next steps.
4. On finish, call `complete_task` (or reopen the task with `update_task` when handing off unfinished work), then `release_claim`.
