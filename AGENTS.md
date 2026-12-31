# OpenCite

OpenCite is a Next.js App Router research studio. It uses the OpenAlex REST API for live scholarly data, and Publik for hosted web sign-in, usage counting, the bug button and AI chat. Workspace data lives in the browser.

## Commands

- `npm run dev` — local development server.
- `npm run typecheck` — TypeScript check.
- `npm run build` — production build.

## publik API

- Base URL: https://publikhq.com/api/v1 (OpenAI Chat Completions, Responses, Anthropic Messages)
- Models: publik-fast, publik-balanced, publik-smart or a vendor/model name from GET /models; never a bare model name
- Sign in with publik: the publik module's gate runs at start-up, before the first screen; it also sends usage telemetry. The sign-in runs inside the app (embed_url), never in a browser
- Key: per-install `pk_` from POST /installs, kept server-side in `lib/publik.ts`; `PUBLIK_API_KEY` / `PUBLIK_API_BASE_URL` override
- App token: `PUBLIK_APP_TOKEN` on the server (never commit it); set `PUBLIK_INSTALL_SECRET` on the server too (32 or more random characters)
- 402: show error.message; Get a plan shows error.plan_embed_url (else error.embed_url) inside the app; error.top_up_url only for a command-line app or when neither is there
- Show use: GET /wallet used_percent or prepaid_remaining_percent, never money
- Never print or log a key
- Docs: https://publikhq.com/llms.txt, https://publikhq.com/developers, https://publikhq.com/skills/api.md

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
