# Tiruva Bank Research

Prepare for an introductory bank management meeting, engagement planning session, or preliminary risk assessment using a five-quarter, source-linked brief. This portfolio project is designed for financial services advisory professionals working with community and regional banks. It supports any active FDIC-insured bank.

**Portfolio release.** Tiruva V1 provides live FDIC research and source-linked factual briefs. AI-assisted meeting preparation remains in validation. Live demo at [tiruva.io](https://tiruva.io/). [Release scope](docs/RELEASE.md)

| Search and confirm an institution | Review a PointBank brief |
|---|---|
| ![Bank search showing PointBank and its FDIC certificate](docs/screenshots/release-preflight-search.png) | ![PointBank financial brief with source-linked tables](docs/screenshots/release-preflight-pointbank.png) |

Screenshots show the local release build using live FDIC data. [Mobile view](docs/screenshots/release-preflight-mobile.png). [Key Developments and ranking screenshots](docs/RANKING_REFINEMENT.md) · [Mocked meeting-prep screenshots](docs/MEETING_PREP.md)

## Research and meeting preparation

1. Search by legal bank name or FDIC certificate, refine by state if needed, and confirm the institution. The brief identifies the insured bank separately from its regulatory top holder.
2. Review five quarters of reported values, deterministic ratios, comparable period changes, and coverage gaps. Open metric definitions and Key Developments to inspect supporting facts, calculation inputs, reporting dates, and agency sources.
3. Switch between General Discovery and Credit Risk Review to change the order of the developments considered for the meeting. Refreshing in the same tab reopens the brief with your focus, expanded evidence, and reading position.
4. Use the factual brief to prepare for the meeting. The public release has no AI recordings or generation. Private generation and evaluation remain available for testing.

## Local setup

Node.js 24.5 or newer is required.

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:3000` for live public BankFind search. Run `npm run build:web && npm run serve -- --fixtures` for four public fixtures and a sparse synthetic example. Fixture-browser generation uses a mock.

```sh
npm test
npx playwright install chromium
npm run test:browser
npm run build:release
npm run serve -- --public
npm run --silent brief -- --fixture 3389
```

Default development and the public build serve factual briefs. For a separately authorized private pilot, migrate the local D1 store, inspect and approve the current analysis ID, set explicit budget limits, then start the loopback runner with `npm run serve -- --analysis` and an authorized `OPENAI_API_KEY`. The key alone cannot enable generation. Use the operator commands in the runbook to check stale approvals, recover expired jobs, and reconcile verified charges. [Private setup and recovery](docs/ANALYSIS_PERSISTENCE.md#local-migration-and-rollout) · [Release gate](docs/RELEASE.md#gate-for-publishing-ai-recordings)

## Architecture and data

A React frontend and one Cloudflare Worker serve the public demo. The shared TypeScript engine confirms the bank by FDIC certificate, normalizes five reporting quarters, calculates metrics, ranks deterministic signals, and assigns evidence IDs with certificate, date, and metric. The private OpenAI Responses adapter receives a bounded evidence pack and returns structured questions, possible explanations, document requests, and further research. Each item must reference evidence from the matching snapshot. Sparse examples can abstain before any model call. [Architecture](docs/ARCHITECTURE.md) · [Data dictionary](docs/DATA_DICTIONARY.md)

Financial values and identity data come from the FDIC BankFind Suite API. Selected PointBank and American Riviera Bank values were compared with public FFIEC Call Reports from the Central Data Repository. The source and reporting basis are visible next to the evidence. The live API may amend previously reported values, while the frozen examples retain their original versions. [FDIC BankFind API](https://api.fdic.gov/banks/docs/) · [FFIEC Central Data Repository](https://cdr.ffiec.gov/public/) · [Reconciliation](docs/FINANCIAL_VALIDATION.md)

The V3 live matrix rejected six full-data drafts and timed out on two requests. The two sparse scenarios made zero provider calls. The public recording catalog is empty pending a passing matrix and practitioner approval. Schema validation can confirm valid references and output shape. A reviewer must still assess whether each citation supports the wording, whether a proposed explanation is plausible, and whether a question belongs in a client discussion. The application makes no supervisory ratings or compliance determinations. [Evaluation rubric](docs/EVALUATION.md) · [Live results](docs/RELEASE.md)

Original code is available under the [MIT license](LICENSE). Source data retain their agency attribution and are outside the code license. Third-party packages retain their own licenses.

[Product requirements](docs/PRD.md) · [PointBank factual example](docs/POINTBANK_FACTUAL_BRIEF.md) · [Development plan](docs/DEVELOPMENT_PLAN.md) · [Repository instructions](AGENTS.md)
