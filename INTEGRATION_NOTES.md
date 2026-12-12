# OnlineStory + Secret Chat integration

## Entry flow
- OnlineStory is the primary app and bookstore.
- Typing `faizanji` in the search overlay and pressing Enter plays the portal transition and opens the chat as an
  in-memory full-screen overlay (`SecretChatOverlay`). **The chat has no URL**: nothing about it is written to the
  address bar, router, storage or history.
- Browser/hardware Back closes the chat and lands on the page underneath. Forward / reload / restored tabs never reopen it.
- The chat's own header arrow (`data-testid="chat-back-btn"`) is intercepted and also goes straight to the home screen.
- `/secret-chat` redirects to `/`. Opening `/secret-chat-app/…` as a page (not inside the iframe) redirects to `/`
  (inline script in its index.html + `vercel.json` redirect on `Sec-Fetch-Dest: document`).
- Any other search term uses the normal bookstore search.

## How the chat is mounted
- The chat is the compiled "Our Chat" build from the `faizan2400007-dot/CLOUDFARE` repository (it has no source tree).
- Its files live in `public/secret-chat-app/` and are shown full-screen by `src/onlinestory/SecretChatOverlay.tsx` inside an iframe,
  so its styles, service worker and runtime are fully isolated from the bookstore.
- Absolute paths in the compiled build were rewritten from `/…` to `/secret-chat-app/…`
  (assets, wallpapers, icons, manifest, service worker). Service worker scope is `/secret-chat-app/`.
  Notification clicks open `/` (home).
- The old chat source (`src/site/`) was removed.

## To update the chat later
1. Copy the new CLOUDFARE build over `public/secret-chat-app/` (assets, icons, wallpapers, index.html, manifest, sw.js).
2. Re-apply the path prefix rewrite (see the sed commands in the git history / this file's section above).

## Supabase (chat project `thcorbmxxnverahxtvox`, "batool")
- The browser only uses the public anon key (inside the compiled chat). Never add a service-role key to this repo.
- The passcode is checked server-side by the `chat-gate` Edge Function. **That function only answers requests whose
  Origin is on its allow-list** (`CHAT_ALLOWED_ORIGIN` secret + built-in defaults). The domain OnlineStory is hosted on
  MUST be added there, or the chat shows "Security service unavailable".
- A wrong passcode locks the chat on every device until the recovery code is used. Don't guess codes.

## Books Supabase
- Books/auth use a separate project (`src/onlinestory/lib/supabase.ts`) and are unchanged.
