---
name: obsidian-plugin-sync
description: "Keep the three copies of the Bible Search plugin byte-identical after any edit or release. Three copies must never drift — the obsidian-bible-search repo (release source of truth), the live iCloud vault copy, and the public scripture-vault copy. Use whenever the user says 'sync the plugin copies', 'sync to <version>', 'ripple the plugin change', 'propagate the plugin build', or has just cut a release with obsidian-plugin-release (this is that runbook's final step). Also fire it proactively after ANY edit to main.js / manifest.json / styles.css in any of the three locations, even if the user doesn't say 'sync' or 'skill'. Copies from the edited copy to the other two, proves them identical via per-file sha256, and runs the vault smoke test. Commit + push stay separate, identity-checked, human-authorized steps."
---

# obsidian-plugin-sync

The Bible Search plugin lives in **three** places that must stay byte-identical. Any edit to `main.js`, `manifest.json`, or `styles.css` — a dev change or a fresh release — has to ripple to the other two the moment it lands. This skill does the mechanical copy-and-prove; you keep hold of the commit and push.

This is the tail of the release workflow: `obsidian-plugin-release` cuts and verifies the GitHub release, then hands off here to propagate the built artifacts into the two vaults. Run this last, not instead of it.

## The three copies

| Role | Path |
|---|---|
| **Release source of truth** | `~/Dev/Obsidian Plugins/obsidian-bible-search/` (repo root) |
| **Live vault copy** | `<iCloud vault>/.obsidian/plugins/bible-search/` |
| **Public vault-repo copy** | `~/Github/scripture-vault/.obsidian/plugins/bible-search/` |

Only these three files sync: `main.js`, `manifest.json`, `styles.css`.

## Direction is a decision — state it before copying

Sync flows **from whichever copy was edited to the other two**, never blindly one way. Usually that's the plugin repo after a release (`repo`), sometimes the vault copy during development (`vault`). Name the direction out loud first, then pass it as the argument — the script fans out to the remaining two automatically.

## Run the script — don't copy-and-eyeball by hand

`diff -q` and a glance at file sizes both miss real drift; the only trustworthy check is a per-file sha256 across all three. The bundled script copies, checksums every file in every copy, and runs the smoke test in one shot:

```bash
.claude/skills/obsidian-plugin-sync/scripts/sync-plugin-copies.sh <repo|vault|scripture>
```

It fails loud and stops if any file's hash differs or the smoke test isn't green — either of which means **do not commit**. Paths default to this machine's layout; override with `REPO_DIR`, `VAULT_DIR`, `SCRIPTURE_DIR`, `VAULT_ROOT` if needed.

What it guarantees before it exits 0:

- All three copies of all three files share one sha256 per file.
- `node tools/plugin-smoke.test.js` (run from the vault root) is all green.
- It reports the scripture-vault commit identity so you can confirm it's anonymized before you commit there.

## Commit — separately, with identity discipline

The script never commits. Commit each repo on its own, because they have different identity rules:

- **Live vault** (the iCloud vault repo) — commit under Ruan's normal identity. It's private with no remote.
- **scripture-vault** — this is public. It **must** commit under its repo-local anonymized identity, `RuanPienaarCode <RuanPienaarCode@users.noreply.github.com>`. Verify before committing:

  ```bash
  git -C ~/Github/scripture-vault config user.name    # RuanPienaarCode
  git -C ~/Github/scripture-vault config user.email   # RuanPienaarCode@users.noreply.github.com
  ```

  Never commit or merge scripture-vault through the GitHub web UI — the web path commits under Ruan's real account and leaks the identity. It has already happened (commits `58f6fe2`, `3547701`); the whole point of the local identity is defeated if you use the web merge button. Commit and push from the CLI only.

## Push is a separate, authorized step

Copying and committing are safe and local. Pushing publishes. Never bundle push into the sync — wait for explicit authorization, then push each repo deliberately. The live vault has no remote to push to; scripture-vault is the one that goes public, so treat its push as the deliberate publish it is.

## Verify it actually worked

Trust the script's green output, but if you want an independent check:

```bash
for f in main.js manifest.json styles.css; do
  shasum -a 256 \
    ~/Dev/Obsidian Plugins/obsidian-bible-search/$f \
    "$HOME/Library/Mobile Documents/iCloud~md~obsidian/Documents/Bible Study/.obsidian/plugins/bible-search/$f" \
    ~/Github/scripture-vault/.obsidian/plugins/bible-search/$f
done
```

Each file's three lines must show one identical hash. Then confirm each repo's `git status` reflects the change you expect and nothing more.

## Pairs with

- `obsidian-plugin-release` — cuts and verifies the GitHub release; this skill is its final propagation step. Release first, then sync.
- `obsidian-plugin-auditor` (agent) — full pre-release audit, well before either of the above.
