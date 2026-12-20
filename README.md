# X Content Engine

Autonomous, zero-cost (**₹0**) Google Sheets + Google Apps Script pipeline for researching technical news, generating personalized original and news-grounded X posts, validating factual accuracy and style, queueing approved posts via Buffer GraphQL, and syncing published URLs back to Google Sheets.

## Architecture & Workflow

```text
RSS Sources (5 feeds) ──► Research Inbox ──► Editorial Screening (score / Shortlist / Manual Override)
                                                  │
                                                  ▼
                                  generatePostIdeas()  +  generateOriginalPostIdeas()
                                  (source-grounded news)   (RSS-free questions, opinions, CS, humour)
                                                  │
                                                  ▼
                                          generateDrafts()
                            (1 controlled style rewrite + factual/fake-stat/first-person checks)
                                                  │
                                                  ▼
                                  Independent Gate (Phase6Shadow.gs)
                            (AUTONOMOUS_MODE=true promotes verified PASS only; fail-closed)
                                                  │
                                                  ▼
                                  queueApprovedDrafts() ──► Content Queue
                                                  │
                                                  ▼
                          pushApprovedQueueToBuffer()  (Buffer GraphQL: https://api.buffer.com)
                            • Free-plan 10-post queue cap
                            • No blind retry on ambiguous mutation 5xx / timeouts
                            • Snapshot reconciliation + Text Hash dedup
                                                  │
                                                  ▼
                                  syncBufferStatuses() ──► Posted
```

## Key Features

- **Dual content engine:** Source-grounded tech news ideas (`generatePostIdeas`) alongside RSS-free original questions, tech opinions, networking posts, CS observations, and subtle developer humour (`generateOriginalPostIdeas`).
- **Strict factual & safety safeguards:**
  - Independent `Phase6Shadow.gs` gate with fail-closed behavior if validators are missing.
  - Multi-passage evidence verification, quantity/unit/entity binding, negation and contradiction checks.
  - Unverified first-person framing (`I spent`, `I built`, `I tested`, `we migrated`, etc.), fabricated statistics, sweeping non-numeric claims, hashtags, hype filler, and engagement bait are blocked.
  - Manual editorial overrides (`Manual Override`, `Rejected`, `Needs Edit`) are always preserved.
- **Buffer Free-plan GraphQL integration:**
  - Uses `https://api.buffer.com` with Bearer authentication stored strictly in Apps Script Script Properties.
  - Enforces the 10-post queue limit, paused-queue deferral, duplicate blocking, and safe ambiguous-timeout recovery (checks Buffer snapshot before retrying mutations).
- **₹0 Operating Cost:** Built exclusively on Google Sheets, Google Apps Script, Gemini Free Tier, and Buffer Free Plan.

## Repository Structure

| File | Purpose |
|---|---|
| `src/Code.gs` | Pipeline orchestration, triggers, `AUTONOMOUS_MODE` switch, RSS/idea/draft/queue/sync entrypoints |
| `src/EditorialAndBuffer.gs` | Editorial scoring, X-weighted length counter, factual & style validators, Gemini & Buffer GraphQL clients |
| `src/Helpers.gs` | Sheet schema sync, locking, URL canonicalization, XML parsing, logging, secret redaction |
| `src/Phase6Shadow.gs` | Independent shadow/autonomous approval gate |
| `src/Tests.gs` | Built-in Apps Script unit tests (`runAllTests()`, 55 assertions) |
| `src/appsscript.json` | Apps Script V8 manifest (`timeZone: Asia/Kolkata`) |
| `tests/run_tests.js` | Offline Node.js test harness (unit + integration + evidence-pair checks) |

## Setup & Deployment

1. **Create a Google Sheet** and bind an Apps Script project (or set `SPREADSHEET_ID` in Script Properties).
2. **Deploy with `clasp` (or paste `src/*.gs` manually):**
   ```bash
   npm install -g @google/clasp
   clasp login
   cp .clasp.json.example .clasp.json   # set your scriptId
   clasp push
   ```
3. **Configure Script Properties** (*Project Settings → Script Properties* — never store keys in code or sheet cells):
   | Property | Required | Description |
   |---|---|---|
   | `GEMINI_API_KEY` | Yes | Free-tier API key from Google AI Studio |
   | `GEMINI_MODEL` | Optional | Defaults to `gemini-3.5-flash-lite` |
   | `BUFFER_API_KEY` | Yes (for queueing) | API key from Buffer *Settings → API* |
   | `BUFFER_ORG_ID` | Auto | Populated by `discoverBufferChannels()` |
   | `BUFFER_CHANNEL_ID` | Auto | Populated by `discoverBufferChannels()` |
   | `SPREADSHEET_ID` | Optional | Required only if standalone (not bound to a Sheet) |
   | `AUTONOMOUS_MODE` | Optional | `"true"` to enable autonomous approval; defaults to `false` |
4. **Initialize sheets & sources:** Run `setupAutomation()`, then `addRSSSources()`.
5. **Verify tests & Buffer connection:** Run `runAllTests()` (expects `55/55 passed`), then `discoverBufferChannels()`.

## Scheduling Configuration

Running `installTriggers()` installs **2 conflict-free time-based triggers**:

| Function | Interval | Purpose |
|---|---|---|
| `runResearchAndScreen` | Every 6 hours | Fetch RSS feeds (7-day window, 15/source) & run editorial screening |
| `runFullProductionCycle` | Every 4 hours | Single shared Buffer snapshot → sync/push → if active queue `< 4`, generate fresh news + RSS-free ideas & drafts (2 rewrites + 1 alt batch) → queue & push (excludes historical `Pending Review` / `Needs Edit` / `Rejected` drafts) |

Buffer posting schedule configured for **`Asia/Kolkata` (IST)** across 12 daily slots (never forcing weak content to fill empty slots):
`00:12`, `02:02`, `04:04`, `06:06`, `08:08`, `10:10`, `12:12`, `14:02`, `17:05`, `19:07`, `21:09`, `22:10`.

## Dependencies & Limits

- **Runtime:** Google Apps Script V8 (no external npm runtime dependencies).
- **Local tests:** Node.js (`npm test`).
- **Gemini Free Tier:** Used for idea & draft generation (`responseMimeType: "application/json"`).
- **Buffer Free Plan:** 1 connected X channel, 10 queued posts max, GraphQL API included.

## Security

- Credentials live exclusively in Apps Script Script Properties and are redacted from error logs.
- No secrets, OAuth tokens, spreadsheet IDs, Buffer IDs, or private drafts are tracked in this repository.

## License

MIT License — © 2026 Satyamaxxing.
