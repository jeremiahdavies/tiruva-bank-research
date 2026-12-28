# Architecture

## Deployment shape

Use one GitHub repository with a React single-page UI, TypeScript modules, and a Cloudflare Worker that serves static assets and exposes the API. Use native fetch, Worker secrets, and a small runtime schema for the BankFind boundary and model output. Keep factual research stateless. Pin model and prompt versions in the application configuration used by evaluation. The public portfolio demo can render a pinned public brief and a prerecorded meeting-prep example. Keep live generation private during the initial review. [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [OpenAI Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs)

```text
React page
  -> Worker /api/banks                -> FDIC /institutions
  -> Worker /api/brief                -> FDIC /institutions + /financials
                                         -> normalization -> metrics -> signals -> evidence
  -> Worker POST /api/meeting-prep    -> rebuild + compare factual snapshot
                                         -> template + compact evidence -> OpenAI Responses
                                         -> validate shape + citations -> meeting prep
```

## Milestone 1 entry points

The Node CLI uses the same BankFind client, metric registry, and brief builder proposed for the Worker. Financial values carry source metadata and precise input fields. A live request fetches up to ten rows, then normalizes the latest five calendar quarters. Fixture mode loads the frozen equivalent without network access. [Run the CLI](../README.md#run-milestone-1)

## Milestone 2 browser and Worker

React serves the institution search and factual brief. The Worker runs the BankFind client and metric engine and exposes two same-origin read-only routes. The brief response serializes each quarter’s metric map to a JSON object. Source fields and unavailable statuses are preserved at that boundary. The browser handles formatting and detail displays without recalculating financial metrics.

Local development uses Vite to build the static files and Miniflare to run the Worker with those files. The frozen test entry point injects a fixture data source into the same API handler. The live build has no fixture dependency. [Local operation and tests](INTERACTIVE_BRIEF.md)

## Milestone 3 analytical layer

After normalizing a brief, the Worker evaluates the deterministic rules once and attaches a shared set of grouped developments to the existing brief response. Each engagement carries an ordered list of up to five topic IDs. Changing the engagement in React reorders the loaded brief without another lookup or any financial recalculation. Each eligible signal has dated movements, gate inputs, a threshold multiple, and evidence IDs that resolve to the report facts. Within each topic, M3.1 chooses a current filing comparison first when one qualifies. [Ranking review](RANKING_REFINEMENT.md) The fixture review command also emits withheld, unavailable, and below-threshold decisions. [Signal validation](SIGNAL_VALIDATION.md)

## Boundaries and data flow

1. **BankFind client.** Build requests against the fixed FDIC host with bounded lengths, allowlisted field names, escaped phrase filters, URL encoding, an explicit row limit, and timeouts. Search active banks by certificate or name phrase with optional state refinement. Use total candidate count to signal truncated results. Search for the selected certificate again in the brief request to confirm active bank identity. Treat upstream HTTP, malformed JSON, absence, and incomplete fields as distinct cases.
2. **Row normalization and calculations.** Validate record shape, normalize certificate IDs and strict report dates, and sort accepted rows by date. Build five expected quarter slots from the latest valid returned quarter and place available records in those slots. Never let an older record fill a missing slot. Identical duplicates can collapse with a coverage note; conflicting rows leave the period unavailable pending review. Check that every row matches the selected certificate. Metric definitions provide one input map, period basis, denomination, source type, and missing-data rule. Pure functions perform formulas and date-aligned deltas. Use source precision for computation; format in the UI.
3. **Evidence.** A fact has a stable ID within the brief, bank certificate, reporting date, period basis, value and unit, requested source field, source URL and retrieval time. A derived fact cites its input IDs and formula. Capture the upstream index identifier when provided. An interpretation references evidence through IDs. Render dates, values, and citations from the evidence map. Establish IDs from metric/date/basis keys and use one brief version per displayed result.
4. **Generation.** The browser submits the confirmed certificate, template key, and snapshot ID. The Worker rebuilds the factual pack and compares a SHA-256 fingerprint covering facts, inputs, periods, source index and rankings. Retrieval timestamps are excluded so fetching identical data again does not invalidate the brief. If a source changed, the Worker returns a stale-snapshot response before calling the model. The user refreshes and reviews the factual brief before retrying. The browser also checks certificate, engagement and snapshot on the returned result. Use structured output with distinct lists for potential explanations, management questions, document requests and further research, with evidence IDs per item. Only submit compact normalized public evidence, computed signals, coverage flags, and template instructions. The factual route works without the OpenAI key.
5. **Validation and failure.** Validate the returned object against the schema, item limits, and evidence membership. Reject a generated section or return a safe generation error if grounding references are invalid. Treat a refusal, timeout, or unavailable model as meeting-prep failure and keep the factual result visible. Strip secrets and full upstream or model bodies from logs; retain event type, duration, token counts, and status. Start with one API call per generation action and no automatic model retries.

The public factual release needs no database, queue, ingestion jobs, scraping, or agent tools. Use a small fixed public example for demo stability. Run build and fixture-based tests in GitHub CI and make live smoke checks explicit. Measure Worker CPU and actual model usage before adding concurrency, caching infrastructure, or public generation. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [OpenAI pricing](https://openai.com/api/pricing/)

M4 pins the Responses model, pricing assumptions, prompt and request limits in the repository. Generation abstains before a provider call when the selected ranking has no qualified evidence. The deterministic facts and developments remain the source of displayed measurements. [Meeting prep operation and evaluation](MEETING_PREP.md)

## Engagement configuration

Keep two version-controlled TypeScript configuration records alongside one shared metric registry and one shared model output validator. Each record includes a template ID, display name, ordered topics, preferred metric IDs, panel order, evidence priorities, and short drafting instructions. Validate the template identifier and metric IDs from those records at build time or startup. Template changes adjust emphasis and presentation. A metric formula or missing-data rule has a single definition.

| Setting | General Discovery | Credit Risk Review |
|---|---|---|
| Identifier | `general-discovery` | `credit-risk-review` |
| Beginning of brief | Growth, deposits, net loans-to-deposits, ROAA, NIM, efficiency | Noncurrent loans, allowance coverage, charge-offs, portfolio mix and gross loan growth |
| Supporting context | Capital ratios, funding indicators, asset quality and composition | Capital ratios and deposit/borrowing trends |
| AI drafting emphasis | Business priorities, balance-sheet drivers, earnings and funding plans | Migration, concentrations, underwriting and portfolio monitoring, allowance drivers |
| Output order | Observations → questions → document requests → further research | Same sections; ask about credit drivers and verification first |
| Shared max counts | 5 observations, 5 questions, 5 document requests, 3 research items | Same limits |

Common instructions tell the model to use only the submitted facts, name the reporting basis when relevant, surface uncertainty, and separate hypotheses from facts. Ask questions about possible causes and records needed to test them. The model cannot assign CAMELS ratings, make compliance determinations, assert unverified explanations, or characterize risk as elevated without a basis approved by the domain reviewer. Keep seniority, relationship counts, borrower characteristics, and management intent unknown unless explicitly supported. A proposed question can ask about otherwise unknown details without asserting them.

## Deterministic discussion signals

These are provisional editorial thresholds for ordering the brief. They are not risk thresholds or statistical significance. Review them with a practitioner before release and document any changes. Compute at full precision with absolute inclusive thresholds. Use latest-to-exact-prior comparisons plus notable transitions within the displayed quarters, deduplicating a topic supported by multiple changes.

| Signal | Starter rule |
|---|---|
| Balance moves | Flag absolute growth of at least 5% YoY or 3% QoQ for assets, deposits, or gross loans. For funding components use an absolute delta at least 1% of latest assets, plus a positive current or prior balance. |
| Ratio moves | Flag valid comparable moves of at least 0.25 pp for capital, noncurrent loans, ROAA, or NIM; 0.10 pp for net charge-offs; 1 pp for ROAE; 2 pp for efficiency or net loans-to-deposits; and 20 pp for allowance coverage. |
| Small allowance denominator | Suppress standalone coverage signals when either noncurrent balance is below 0.10% of that period's gross loans. Display a small-base note and keep qualifying noncurrent and allowance dollar facts available as context. A zero noncurrent denominator abstains from coverage entirely. |
| Divergence | Flag loans and deposits moving in opposite directions with a growth gap of at least 5 pp and at least one underlying move crossing its threshold. Also flag a rising noncurrent ratio of at least 0.25 pp with flat or falling comparable net charge-offs (a rise below 0.10 pp counts as flat for ordering). Mark these as comparisons to discuss. |
| Portfolio shifts | Flag a category when absolute share movement is at least 2 pp and the absolute dollar change is at least 0.5% of latest gross loans. Keep occupancy components under their parent. |
| Period comparability | Quarter-end levels support exact QoQ and YoY comparisons. YTD earnings and charge-offs support same-quarter YoY. A standalone-quarter series is eligible only after its methodology is validated. Skip inapplicable, missing, or unverified values. |

- The numeric thresholds in the table are unchanged. Both engagements evaluate the latest YoY pair and the four exact adjacent QoQ pairs. Earlier pairs can qualify as historical transitions. Funding and portfolio dollar gates use the latest brief's total assets and gross loans, respectively. The engine allows a `1e-12` numeric tolerance at a threshold boundary for floating-point noise. It applies display rounding after decisions.
- ROAE, YTD and standalone-quarter NIM, YTD and standalone-quarter efficiency, and standalone-quarter net charge-offs remain in the financial tables and are withheld from prioritization pending [independent methodology validation](FINANCIAL_VALIDATION.md). Only the same-quarter YoY credit divergence is eligible in M3. A small increase in the charge-off ratio can satisfy the provisional divergence gate, and the evidence displays its actual direction and magnitude.
- Both engagements rank qualified topics by the configured priorities. Inside each topic, qualified comparisons ending in the latest filing form the first tier. A current divergence represents its overlapping standalone movements. When the current QoQ and YoY directions conflict for the same series, QoQ leads that series. Within the resulting tier, the lead has the largest threshold multiple, followed by stable metric ID and reporting dates. When the current tier has no eligible lead, the strongest historical candidate leads. A multi-gate score uses the lowest gate multiple. Denominator safeguards and the upper bound on charge-off divergence determine eligibility without inflating the score.
- Each topic yields at most one observation. A qualifying divergence absorbs matching standalone signals on the same dates. The group keeps the strongest qualifying example per rule, metric, horizon, and direction, plus eligible latest-period context and consecutive qualifying changes. Nonfarm occupancy components remain in the portfolio table. Coverage is supporting evidence when a noncurrent-loan signal qualifies in the group; its balance and the allowance balance accompany the ratio. Coverage can lead a group when the noncurrent-loan rule does not qualify.
- Groups beyond five remain in the fixture audit. When comparable changes are absent or below threshold, the brief can abstain. Source evidence retains precise dated input facts for calculations, including the denominators and regulatory status. [Implementation and fixture decisions](SIGNAL_VALIDATION.md)

## Private analysis persistence

The opt-in private runner stores frozen evidence, validated artifacts, spend approvals, leases and budget accounting in D1. It leaves the public Worker and its factual routes independent of storage and provider availability. [Analysis identity, interfaces and recovery](ANALYSIS_PERSISTENCE.md)
