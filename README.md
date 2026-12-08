# X Content Engine

A zero-cost (`₹0` / free-tier) editorial research, screening, drafting, and Buffer scheduling pipeline for X (Twitter), built on **Google Sheets** and **Google Apps Script**.

Instead of pushing automated volume or spam, X Content Engine prioritizes a **high editorial bar** and **human-in-the-loop approval**:
- Collects and deduplicates RSS/Atom feeds with a strict 7-day rolling window and per-source cap (`15`/source).
- Screens articles using context-sensitive technical, security, and promotional filters without inflating scores from source or category labels.
- Optionally uses the **Google AI Studio Gemini API Free Tier** (or transparent manual scaffolds when unconfigured) to propose angles and concise drafts.
- Enforces style/length checks and **explicit human approval** before queueing posts via the **Buffer GraphQL API**, respecting Buffer Free plan limits (`10` queued posts per channel).

---

## Architecture & Workflow

Every stage of the pipeline is tracked visibly inside Google Sheets with explicit human review checkpoints before anything moves downstream:

```mermaid
flowchart LR
    S["Sources (RSS/Atom Feeds)"] -->|"fetchRSSFeeds()"| RI["Research Inbox (7-day window, 15/source)"]
    RI -->|"screenResearchArticles()"| RIS["Shortlist / Manual Review / Reject"]
    RIS -->|"generatePostIdeas()"| PI["Post Ideas (Review & Approve Angle)"]
    PI -->|"generateDrafts() [Approved Ideas]"| DR["Drafts (Style Check + Pending Review)"]
    DR -->|"queueApprovedDrafts() [Approved Drafts Only]"| CQ["Content Queue (Ready to Queue)"]
    CQ -->|"pushApprovedQueueToBuffer()"| BUF["Buffer GraphQL API (Max 10 Active Slots)"]
    BUF -->|"syncBufferStatuses()"| PO["Posted (Archive + Post URL)"]
```

### Spreadsheet Tabs

Running `setupAutomation()` automatically creates and verifies all 7 tabs with bold frozen headers and data validations without overwriting existing data:

| Tab | Role | Key Columns |
| --- | --- | --- |
| `Sources` | Feed registry & health telemetry | `Source Name`, `RSS Feed URL`, `Category`, `Enabled`, `Last Fetched At`, `Last Fetch Status`, `Items Found`, `Last Error` |
| `Research Inbox` | Deduplicated 7-day article inbox & screening | `Headline`, `Source`, `Published Date`, `Article URL`, `Category`, `Collected At`, `Feed Summary`, `Editorial Score`, `Screening Status`, `Screening Reason`, `Auto Screening Status`, `Manual Override`, `Idea Status` |
| `Post Ideas` | Editorial angles from `Shortlist` rows | `Idea`, `Category`, `Angle`, `Source Headline`, `Source`, `URL`, `Why it Matters`, `Status`, `Created At`, `Idea ID`, `Canonical URL`, `Generation Method` |
| `Drafts` | Generated posts & human approval gate | `Post Text`, `Source URL`, `Category`, `Status`, `Created At`, `Draft ID`, `Idea ID`, `Source Headline`, `Angle`, `Char Count`, `Style Check`, `Approved At`, `Notes` |
| `Content Queue` | Buffer dispatch & retry state machine | `Post Text`, `Scheduled Date`, `Status`, `Notes`, `Draft ID`, `Source URL`, `Category`, `Buffer Post ID`, `Channel ID`, `Retry Count`, `Last Attempt At`, `Last Error` |
| `Posted` | Reconciled published posts archive | `Post Text`, `Published Date`, `Post URL`, `Buffer Post ID`, `Draft ID`, `Source URL`, `Synced At` |
| `Run Logs` | Capped (`500` rows) execution & error log | `Timestamp`, `Function`, `Status`, `Processed`, `Skipped/Failed`, `Details` |

---

## Tech Stack

- **Storage & Editorial UI:** Google Sheets
- **Runtime & Orchestration:** Google Apps Script (Chrome V8 runtime, `LockService`, `PropertiesService`, `XmlService`, `UrlFetchApp`, `ScriptApp`)
- **AI Drafting (Optional, ₹0):** Google AI Studio Gemini API Free Tier (`generativelanguage.googleapis.com/v1beta`)
- **Scheduling & Publishing:** Buffer Public GraphQL API (`https://api.buffer.com`)
- **Local Verification:** Node.js (zero external npm dependencies; runs `src/*.gs` inside a sandboxed VM harness)

---

## Features

- **Resilient RSS & Atom Ingestion (`fetchRSSFeeds`)**
  - Supports RSS 2.0 (`<pubDate>`, `<dc:date>`, `<guid>`) and Atom (`rel="alternate"` `<link>`, `<id>`, `<published>`, `<updated>`).
  - Enforces the 7-day rolling cutoff and safe `DD/MM/YYYY` + ISO/RFC-2822 date parsing on **both** newly fetched items and preserved existing rows.
  - Preserves screening metadata (`H:M`) and human manual overrides locked to canonical URLs across row sorts and prunings.
  - Canonicalizes URLs (strips `utm_*`, `fbclid`, `gclid`, fragments, trailing slashes, and `www.`/`http(s)` differences for dedup).
  - Narrow same-source redirect & GUID deduplication (`deduplicateSameSourceRedirects_`) merges changed URL slugs only upon stable `<guid>` match or verified `301`/`302`/`303`/`307`/`308` redirect, never on headline similarity alone.
  - Isolates per-source HTTP/XML failures so one broken feed never wipes existing valid articles.

- **Context-Sensitive Editorial Screening (`screenResearchArticles`)**
  - Scores strictly from article headline, structural URL cues, and read-only `Feed Summary` text—never concatenating `Source` or `Category` into keyword matching.
  - Uses context-aware cybersecurity detection (`breach`, `breached`, `hackers`, `take control of ... devices`, CVEs, advisories) with negative guards against unrelated phrases (`breach of contract`, `version control`, `remote control`, `control group`).
  - Filters out routine hiring posts, startup funding fluff without technical depth, vendor product pitches, corporate PR outages without technical root cause, and thin policy statements.
  - Automatically detects and locks human edits to `Screening Status` (`Manual Override = TRUE`).

- **Editorial Idea & Draft Pipeline (`generatePostIdeas`, `generateDrafts`, `queueApprovedDrafts`)**
  - Deduplicates URLs across `Post Ideas`, `Drafts`, `Content Queue`, and `Posted` so recurring feed items do not spawn duplicate ideas.
  - Validates generated drafts via `validateDraftStyle_()` (≤ 280 characters, zero hashtags, zero hype/corporate filler, bounded emojis) with one corrective retry before flagging `Needs Edit`.
  - Enforces a strict approval gate: **only** drafts explicitly marked `Approved` and passing validation can enter `Content Queue`.

- **Buffer Free-Plan Safe Publishing (`pushApprovedQueueToBuffer`, `syncBufferStatuses`)**
  - Respects Buffer Free plan limits (checks `isQueuePaused` and caps active queued posts at `10` per channel, deferring cleanly as `Queue Full Deferred` when full).
  - Prevents duplicate submissions across `Draft ID`, `Buffer Post ID`, normalized text hashes, and active/sent Buffer posts.
  - Handles GraphQL `MutationError` unions, HTTP `401`/`403` auth errors, and `429`/`5xx` exponential backoff retries safely.
  - Reconciles `sent` posts back to `Posted` with `externalLink` and `sentAt`.

---

## Project Structure

```text
x-content-engine/
├── .clasp.json.example      # Placeholder clasp binding config (copy to .clasp.json locally)
├── .claspignore             # Excludes tests, docs, and config files from clasp push
├── .gitignore               # Protects .clasp.json, .clasprc.json, .env, CSV exports, backups
├── LICENSE                  # MIT license template (confirm holder/license before publishing)
├── README.md
├── package.json             # Local Node test runner script (zero dependencies)
├── src/
│   ├── appsscript.json      # Apps Script manifest (V8 runtime & least-privilege OAuth scopes)
│   ├── Code.gs              # Public entrypoints, config schemas, pipeline orchestration, UI menu
│   ├── EditorialAndBuffer.gs# Editorial scorer, draft validator, Gemini & Buffer GraphQL clients
│   ├── Helpers.gs           # Sheet helpers, date/URL/XML parsers, redirect checks, Run Logs
│   └── Tests.gs             # Built-in unit & regression test suite (runAllTests)
└── tests/
    └── run_tests.js         # Local Node.js Apps Script mock harness & E2E integration tests
```

---

## Setup Instructions

### 1. Create a Google Sheet
1. Create a blank Google Sheet in Google Drive (or open an existing one).
2. *(Optional if running standalone)* Copy its Spreadsheet ID from the URL (`https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`). If you bind the Apps Script directly to the sheet via **Extensions → Apps Script**, `getSpreadsheet_()` automatically detects the active spreadsheet without needing `SPREADSHEET_ID`.

### 2. Google Apps Script Deployment

#### Option A — Container-Bound Setup (Apps Script Web Editor)
1. In your Google Sheet, open **Extensions → Apps Script**.
2. Open **Project Settings** and check **Show "appsscript.json" manifest file in editor** (optional, or verify V8 runtime is enabled).
3. Copy the contents of each file from `src/` into matching files in the editor:
   - `Code.gs`
   - `Helpers.gs`
   - `EditorialAndBuffer.gs`
   - `Tests.gs`
   - `appsscript.json` (adjust `"timeZone"` to your local IANA timezone, e.g., `"Asia/Kolkata"` or `"America/New_York"`).
4. Save the project (**Ctrl+S**).
5. Select **`setupAutomation`** from the function dropdown and click **Run** (approve the requested spreadsheet, external request, and trigger permissions once).
6. Select **`addRSSSources`** and click **Run** to populate the starter feeds in `Sources` (you can customize feeds directly in the `Sources` tab afterward).

#### Option B — `clasp` CLI Deployment
1. Enable the Google Apps Script API at `https://script.google.com/home/usersettings`.
2. Copy `.clasp.json.example` to `.clasp.json` (never commit `.clasp.json`) and replace `YOUR_GOOGLE_APPS_SCRIPT_ID` with your project's Script ID:
   ```bash
   cp .clasp.json.example .clasp.json
   npx @google/clasp login
   npx @google/clasp push
   ```
3. Run `setupAutomation()` and `addRSSSources()` once from the Apps Script editor or custom **X Automations** menu in Google Sheets.

---

## Script Properties Configuration

All credentials and optional configuration are stored in **Apps Script → Project Settings → Script Properties**—never in spreadsheet cells or source files:

| Property Key | Required | Description |
| --- | --- | --- |
| `SPREADSHEET_ID` | Optional (if container-bound) | Target Google Spreadsheet ID (overrides `getActiveSpreadsheet()`). |
| `ACCOUNT_HANDLE` | Optional | Handle/persona label used in AI prompts (e.g., `@your_handle`). |
| `GEMINI_API_KEY` | Optional (needed for AI ideas/drafts) | Free-tier API key from [Google AI Studio](https://aistudio.google.com/). |
| `GEMINI_MODEL` | Optional | Override Gemini model ID (defaults to `gemini-4-hydrogen`). |
| `BUFFER_API_KEY` | Required for Phase 7 publishing | Personal API key generated in Buffer **Settings → API**. |
| `BUFFER_ORG_ID` | Auto-populated | Cached automatically by `discoverBufferChannels()`. |
| `BUFFER_CHANNEL_ID` | Auto-populated | Connected X/Twitter Buffer channel ID cached by `discoverBufferChannels()`. |

---

## Gemini API Configuration (Zero-Cost Free Tier)

1. Sign in to [Google AI Studio](https://aistudio.google.com/) and create an API key on a project without paid billing attached (availability depends on your Google account region).
2. Add the key in Apps Script **Project Settings → Script Properties** under `GEMINI_API_KEY`.
3. **Important Free-Tier Trade-offs:**
   - Free-tier usage enforces strict RPM, TPM, and RPD limits (hitting limits returns HTTP `429`, which the script retries safely with backoff and stops batching cleanly).
   - Under Google AI Studio's free tier, prompts and outputs may be reviewed and used by Google to improve its products—only public RSS headlines/URLs and public social drafts should be sent, never secrets or private data.
4. **Without `GEMINI_API_KEY`:** `generatePostIdeas()` transparently writes `Needs Angle` manual scaffolds (`Generation Method: Manual Scaffold (No GEMINI_API_KEY)`) and `generateDrafts()` skips AI drafting cleanly without fabricating AI output.

---

## Buffer API Integration

This project integrates with Buffer's current **GraphQL API** (`https://api.buffer.com`), replacing Buffer's deprecated REST v1 endpoints.

1. Connect your X account inside [Buffer](https://buffer.com/).
2. Generate a **Personal API Key** under **Buffer → Settings → API**.
3. Store the token in Apps Script **Script Properties** as `BUFFER_API_KEY`.
4. Run **`discoverBufferChannels()`** once (from the editor or Sheets menu **X Automations → Discover Buffer X Channel**) to auto-discover and cache `BUFFER_ORG_ID` and `BUFFER_CHANNEL_ID`.

### Free Plan Limits Handled Automatically
- **Active queue capacity:** Buffer Free accounts support up to **10 scheduled posts per channel at a time**. `pushApprovedQueueToBuffer()` fetches active `scheduled` posts first and defers excess items as `Queue Full Deferred` rather than failing or dropping drafts.
- **API rate limits:** Buffer Free organizations share **150 requests / 15 min**, **600 requests / 24 hr**, and **1,000 requests / 30 days per channel** (up to 3,000 across 3 channels). `fetchBufferSnapshot_()` combines channel state, scheduled queue count, and sent/error sync into a single GraphQL call per cycle.

---

## Security & Privacy Design

- **No hardcoded credentials or IDs:** All API tokens and optional sheet IDs reside exclusively in `PropertiesService.getScriptProperties()`.
- **Least-privilege OAuth scopes:** `src/appsscript.json` requests only `spreadsheets`, `script.external_request`, and `script.scriptapp`.
- **Log redaction:** `redactSecrets_()` strips `Bearer ...`, `x-goog-api-key=...`, and `AIza...` patterns before writing entries to `Run Logs`.
- **GraphQL variable parameterization:** Post text is always passed via GraphQL `$text` variables rather than string interpolation.
- **Git hygiene:** `.gitignore` blocks `.clasp.json`, `.clasprc.json`, `.env*`, and `*.csv` exports from being committed.

---

## Running Tests

### 1. Local Node.js Test Suite (Offline, Zero External Dependencies)
Runs all `src/Tests.gs` unit/regression assertions plus end-to-end mocked pipeline integration tests (RSS failures, invalid/old dates, URL canonicalization, verified 301 redirect dedup, manual override protection, draft style validation, approval restrictions, Buffer 10-post queue limit, duplicate blocking, and status sync):

```bash
npm test
```

### 2. Live Google Apps Script Verification
Inside the Apps Script editor (or Sheets menu **X Automations → Run Automated Test Suite**), select **`runAllTests`** and click **Run**. Check the Execution Log or `Run Logs` sheet for `Tests: 38/38 passed, 0 failed.`

---

## License

Licensed under the **MIT License** — see [`LICENSE`](./LICENSE).
