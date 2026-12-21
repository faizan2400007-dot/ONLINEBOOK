# ❤️ Temporary romantic experience — files & rollback

Production baseline (before this feature): branch `backup/pre-romantic-experience` = commit `2b88ac9` on `main`.

## What was added (all new, self-contained)
- `src/romantic-experience/` — all code: `RomanticGate.tsx` (the single integration point), `RomanticExperience.tsx`
  (the 4 stages), `rose.ts`, `particles.ts`, `perf.ts`, `prefetch.ts`, `config.ts`, `romantic.css`,
  **`letter.ts` (the letter text — the only file you edit to write your letter)**, this file.
- Eyes intro (plays first, before the tulips): `EyesIntro.tsx`, `eyes-intro.css`, `eyes-data.ts` (pre-computed frames from
  `make_ascii_eyes.py`). To drop only the intro: remove the `EyesIntro` import + its `<section>` in `RomanticExperience.tsx` and
  start `stage` at `'tulips'`.
- `public/romantic-experience/` — `tulip.mp4` (your Pygame animation rendered to video), `tulip-last.jpg`, `fonts/`.

## What was modified (existing file — 2 tiny edits, both marked `RX-TEMP`)
- `src/onlinestory/SecretChatOverlay.tsx`: one `import { RomanticGate }` line and one `<RomanticGate … />` line.

Nothing else changed: lockscreen, chat, Supabase, auth, DNS, Cloudflare settings are untouched.

## Fastest off-switch (keeps files)
`src/romantic-experience/config.ts` → `ROMANTIC_EXPERIENCE_ENABLED = false`, then rebuild/redeploy.

## Full removal
1. Delete the two `RX-TEMP` lines in `src/onlinestory/SecretChatOverlay.tsx`.
2. Delete `src/romantic-experience/` and `public/romantic-experience/`.
3. Rebuild and redeploy.
(Or `git revert` the feature commit(s), or redeploy from `backup/pre-romantic-experience`.)
No database, chat history, authentication or Supabase setting is touched by the feature or its removal.
