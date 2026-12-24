# Milestone 2 · Interactive bank research brief

## Review flow

Search FDIC-insured active banks by institution name or certificate. The optional state or territory selection applies to either search. A search returns candidate institutions without requesting financial records. Confirming a candidate starts the brief request, which checks the active FDIC certificate again before asking for financials. Broad matches show the count and prompt the reader to refine when the response is truncated.

The brief contains the selected bank's identifiers, primary regulator, separate regulatory top holder, reporting date, and six financial table groups. The latest column is shaded. Metric names open keyboard-accessible dialogs with definitions, exact BankFind field names, raw quarterly inputs, calculations or reported basis, comparison dates, and source links. On a narrow screen, each table scrolls within the page and its metric column stays visible.

Missing, invalid, unverified, and inapplicable statuses survive the engine and JSON response. For a comparison with two unavailable observations, the current quarter's status takes precedence. The dialog identifies which quarter caused the comparison to be unavailable. An em dash marks a comparison the documented basis does not offer. Community Bank Leverage Ratio (CBLR) inapplicability displays as **N/A**.

## Local run

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:3000`. The local Worker runtime uses the installed system proxy configuration for the fixed FDIC API host when one is configured. Vite builds the front-end files and Miniflare runs the Worker and serves the built assets. No Cloudflare account is needed for local review.

For offline data review, run `npm run build:web` and `npm run serve -- --fixtures`. This mode loads the public fixture snapshots and the synthetic sparse-data example. For the synthetic example, enter certificate `999999999`. The snapshot's original retrieval metadata stays visible in the brief.

The public-data API routes are `GET /api/banks?q=<bank name or certificate>&state=<optional two-letter code>` and `GET /api/brief?cert=<confirmed certificate>`. Input failures return 400, failed certificate confirmation returns 404, and recognized BankFind failures return 502. The browser handles each with a recoverable message. A search returning zero matches is a successful lookup.

## Verification and screenshots

- `npm run build` type-checks the core and React client and builds the static assets.
- `npm test` runs the core, reconciliation, comparison-status, and Worker API tests.
- `npx playwright install chromium` installs a browser for `npm run test:browser`. Set `CHROMIUM_PATH` to use an existing Chromium executable. The tests run the fixture Worker in a fresh local session unless the configured loopback server is already running.
- Browser tests cover certificate and name search, explicit confirmation, state refinement, all four public bank fixtures and the synthetic fixture, provenance, keyboard interaction with metric definitions, mobile table scrolling, and recoverable request failures. The browser suite ran in Chromium at 1440px and 390px. The screenshots use the frozen PointBank data at 1440px desktop width.
- A separate live Chromium run queried BankFind through the local Worker. The active “First State Bank” search returned 35 matches with 20 shown. Texas refinement returned nine. Confirming certificate 3389 opened the PointBank brief with September 2026 assets of $1,163.63 million and 6.95% year-over-year growth.
- [Search screenshot](screenshots/m2-search.png) · [Completed PointBank brief screenshot](screenshots/m2-pointbank.png)

Milestone 2 ends at the factual brief. Analytical signals, AI generation, and deployment are later work. The independent definition gaps from M1 remain documented in the [financial validation report](FINANCIAL_VALIDATION.md).
