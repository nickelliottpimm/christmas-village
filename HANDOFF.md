# Handoff

Branch: **`main`** (docs commit on top of v1.0). Nothing in `src/` changed this session.

## What changed
- **v1.0 locked.** `claude/deer-drift` (`c5f4ce2`) fast-forwarded into `main`, as you asked. `claude/travel-test` was **not** merged.
- **Tag:** pushing the `v1.0` tag was refused by the remote (HTTP 403), so I made the fallback branch **`release/v1.0`** at `c5f4ce2`. No local tag was kept on the remote. If you want the real tag, run `git tag v1.0 c5f4ce2 && git push origin v1.0` from your own machine.
- **CLAUDE.md:** added "never merge into `main` without the owner's explicit approval; new work goes on its own branch."
- **SCOPE.md** (on `main` and on `claude/travel-test`): v1.0 approved for the website; your overnight test passed on a pre-deer build (9h16m, 30 fps, 19.6 MB), longer than the 6-hour maximum.
- **Travel test untouched** apart from that one SCOPE.md line. `claude/travel-test` still has its own HANDOFF.md describing the test; it's waiting for you to watch it.

## Checked / not checked
- Checked: `main` and `release/v1.0` on the remote both point at `c5f4ce2` (before the docs commit); the merge was a fast-forward.
- Not run: no build or screenshots this session (no code changed). `handoff/` screenshots are the ones from deer-drift.
- Not verified: the overnight result is your report; the passing build was pre-deer, so the deer and drift code in v1.0 hasn't had an overnight run of its own.

## Questions for you
- Want the `v1.0` tag created from your machine, or is `release/v1.0` enough?
- Is the website pointed at `main` (so it now shows the deer build) or at `release/v1.0`?
- Should the deer build get its own overnight run, given the 9h16m test was pre-deer?
