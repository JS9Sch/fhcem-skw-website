# FHCEM SKW Website (Public Repository)

Cloudflare Workers + Pages website for 信望愛福音會筲箕灣堂 (Node.js >= 22, ESM, D1 `ATT_DB`, SQLite Durable Objects `SESSIONS`).

## Layout

- `site/` — Static page templates, layouts, and structured data (`site/data/`). `npm run build` generates `public/**/index.html` and `src/member-index.txt`; commit generated outputs (`npm test` verifies they are up to date).
- `public/` — Publicly accessible static pages, `assets/`, photos, and four public PDFs.
- `src/` — Worker entrypoint (`worker.js`), router (`router.js`), auth/sessions (`auth.js`, `session-store.js`), fellowship attendance (`attendance*.js`, `unit-access.js`), song library (`songs*.js`, `drive.js`; nightly Drive backups in `songs-backup.js`, `attendance-backup.js` and `library-backup.js`, all on `nightly-copy.js`), 講道／週刊／月訊 (`library*.js`, page code in `public/assets/library.js`; `early-morning.js` runs the 05:00 cron), site updates (`updates.js`), 內容管理 (`cms.js`, `cms-core.js`, `google-login.js`; permissions in `access.js`, 准許名單 in `people.js`), and member bundles (`member-app.txt`, `member-index.txt`, `edit-app.txt`, `edit-index.txt`, `news-index.txt`).
- `preview-address/` — Pages Service Binding wrapper to the Worker.
- `scripts/` — Build checks, unit tests, public-safety check, and Playwright verification scripts.

## Verification Commands

```sh
npm run build        # Regenerate public/**/index.html and src/member-index.txt from site/
npm test             # Verify build freshness + Node & Python unit tests
npm run check        # Syntax-check Worker/client JS + wrangler deploy --dry-run
npm run check:public # Verify no private/secret files leak into public/
npm run dev          # Local HTTPS preview at https://localhost:8787
```

Playwright checks against `https://localhost:8787` (Python + Playwright + Chromium): `scripts/check-pages.py --members`, `check-auth.py`, `check-session-revocation.py`, `check-resources.py`, `check-doc-layout.py`, `check-ui-controls.py`, `check-walks.py`, `check-songs.py`, `check-library.py`, `check-slides.py`, `check-updates.py`, `check-cms.py`, `check-preview.py`.

## Free-plan limits (the whole Cloudflare account, reset 00:00 UTC)

- **Worker requests, 100,000 a day**; over it, even the public pages answer 429. `/assets/*` is sent without the Worker (`run_worker_first` in `wrangler.jsonc`, headers in `public/_headers`) and is free, so put static files there, and only files anyone may see. Opening a 肢體專區 page costs two requests (the page, which brings the login answer in `#session`, and its data) and a move inside it one (`whoIs()` in `src/member-app.txt`); a new screen should keep to that, and must ask the server for something of its own or be left out of `OWN_DATA`.
- **CPU, 10 ms a request.** Do not sort or build large lists on each visit. The page of 詩歌庫 finds song names in the list it already has (`public/assets/songs-find.js`, the same rules as the API) and asks the server only for matches in the 歌詞.
- **D1, 5,000,000 rows read a day.** A query counts every row it looks at. Ready-made rows save most of it: `cms_live` (every page view), `song_list`, `lyric_search`, `library_years`, `library_lists` and `library_search`. Triggers in `migrations/0009`–`0011` mark them out of date after a change and the next visit makes them again, so a new column or setting shown there needs a trigger too, and a change in what is kept needs a higher `*_FORMAT` number. New queries on `attendance`, `meetings`, `library_items` or `song_lyrics` need an index (check with `EXPLAIN QUERY PLAN`).
- **What browsers keep:** the scripts of 肢體專區 (a version in the address), 公開 files (30 days), public pages for visitors who are not logged in (one minute) and the song list (asked each time, sent only when changed). Everything with members' names stays `no-store`. Do not turn on Cloudflare's Workers Cache (`"cache": {"enabled": true}`) on the Free plan: its hits count as Worker requests, and `/assets/*` would start to count too.
- **Logins:** 30 a minute from one address, 8 wrong passwords (`LOGIN_BURST`, `LOGIN_LIMITER`).

## Hard Guardrails

- **內容管理**: `<!--live:name-->` regions in the built pages are replaced from D1 (`cms_items`) on each request by `site/lib/live.mjs`; the built text is only the fallback. Change timetable, staff, notices, events and weather text in 內容管理, not in `site/data/`. The groups of 團契點名 follow 聚會時間 (`src/rolls.js`): never add or rename a row of `groups` by hand. What a Google account may do is decided only by `can()` and the lists in `src/access.js`; `cmsAccess()`, `libraryAccess()` and `songAccess()` ask it. Parts shared by the member tools (questions, menus, messages, uploads) are in `public/assets/ui.js` and `ui.css`. After changing an editing screen, retake its pictures with `scripts/make-guide.py`.

- **Public repository privacy**: Every committed file and git history entry is public. Never commit `.env`, `.dev.vars`, API keys, cookies, member full names, internal PDFs/reports, private Drive URLs, or `evidence/`. Always pass `npm run check:public`.
- **Auth & access boundaries**: Keep song permissions centralized in `src/songs.js` (`songAccess()`) updates permissions in `src/updates.js` (`updatesAccess()`), and 講道／週刊／月訊 permissions in `src/library.js` (`libraryAccess()`). Never weaken session revocation or allow fellowship link tokens outside `/members/attendance/`.
- **D1 & deployment**: Pushing to `main` deploys the live site through GitHub Actions (`AUTO_DEPLOY=true`), so a push to `main` needs the same user approval as a deploy. With `D1_MIGRATIONS=local`, apply remote D1 migrations locally (`npx wrangler d1 migrations apply ATT_DB --remote`) before pushing changes that require them. Never set `SONGS_FAKE_DRIVE` in Cloudflare production. Never run `pkill -f wrangler`.
- **Content & Chinese wording**: Never fabricate church facts, dates, or notices; use Hong Kong Traditional Chinese (繁體書面語) and preserve exact church wording.
