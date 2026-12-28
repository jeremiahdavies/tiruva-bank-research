# Tiruva V1 portfolio release

The target is `https://tiruva.io`, using the dedicated `tiruva-bank-research` Worker. The public release repository is `jeremiahdavies/tiruva-bank-research`. Its Git history starts from a sanitized tracked export with a GitHub noreply identity. Ongoing development remains in the private source repository.

## Live AI results

Both runs used `gpt-4.1-mini-2025-04-14` on December 24, 2026 UTC. Cases use frozen fixture snapshots, so the timings below measure local fixture reads and provider latency rather than public edge or live FDIC latency.

| Prompt | Full-data cases | Sparse cases | Paid calls | Input / cached / output tokens | Median provider elapsed time | Estimated USD |
|---|---|---|---:|---:|---:|---:|
| `meeting-prep-v1`, baseline `274c4d4` | 5 invalid outputs, 3 invalid evidence failures | 2 abstentions, 0 calls | 8 | 22,489 / 0 / 5,793 | 7.289 s | $0.0182644 |
| `meeting-prep-v2` | 8 passed automated structural and evidence-ID checks | 2 abstentions, 0 calls | 8 | 25,857 / 0 / 4,736 | 5.699 s | $0.0179204 |
| Combined | | | 16 | 48,346 / 0 / 10,529 | | $0.0361848 |

V2 constrained the Responses schema to the exact snapshot evidence IDs, section limits, and output patterns. Prompt changes reinforced evidence formatting and concision. Deterministic calculations, thresholds, rankings, and post-response validation were preserved. V2's paid provider latency ranged from 3.786 to 7.174 seconds. The cost estimates use actual provider-reported usage and pinned rates. No invoice amount was available.

A separate review packet contains the actual V2 responses, raw evidence values and IDs, per-scenario tokens, estimated cost, latency, validation outcome, and unfilled practitioner scores. The baseline's rejected text was discarded by its validator; the private baseline report preserves the returned error codes and runtime telemetry. No live model output is tracked in this release. One PointBank question refers to an advances-related management decision while citing loans and deposits alone. The reviewer should examine the premise and citation coverage, alongside the rest of the matrix.


### V3 release candidate

The single bounded V3 run used the same pinned model and all ten fixture and engagement combinations. Both sparse scenarios abstained without calling OpenAI. Of eight provider calls, five failed output validation, one failed evidence validation, and two timed out. Six calls returned usage (25,195 input tokens and 4,953 output tokens, with zero cached). The estimated cost for those six was $0.0180028. The two timed-out requests returned no usage, so the total billed cost is unknown. The median measured provider time across attempted calls was 9.149 seconds.

V3 supplies each movement's two dated evidence IDs explicitly and guides the model to use comparable endpoints, neutral premises, correct balance and funding terminology, allowance numerator and denominator context, and bank-level scope. Numeric prose and duplicate references still appeared in rejected drafts. The response validator stayed in place, and a private review packet preserves all available raw drafts, the submitted evidence, outcomes and blank practitioner scores. No V3 recording passed automated validation or qualified for publication. The prior V2 drafts also remain unapproved.

## Factual-only release

Tiruva V1 offers live FDIC research, both engagement focuses, and source-linked factual briefs. The approved catalog is empty and public generation is disabled. DNS onboarding and deployment access determine when the approved factual release can go live.

1. Reuse the sanitized tracked export and scan its files and fresh Git history. Publish to the separate public repository. Keep private history, evaluation output, credentials, local environments, dependencies, and build products out of Git.
2. Onboard `tiruva.io` in Cloudflare and verify the existing DNS records before changing registrar delegation. Wait for the zone to become active.
3. Run `npm run build:release` and `npx cf deploy --prebuilt --mode release` using an authorized Cloudflare session. Keep the public Worker free of OpenAI bindings and scope deployment to the dedicated Worker and hostname.
4. Verify public HTTPS, live FDIC lookup, both engagement focuses, evidence inspection, the empty catalog, and rejection of direct POST to `/api/meeting-prep`. Capture production screenshots after deployment.

Cloudflare Workers Builds has a production trigger on pushes to public `main`. It uses Node 24, runs `npm ci && npm run build:release`, then runs `npx cf deploy --prebuilt --mode release`. Automatic deployment requires a user-owned Cloudflare build token. GitHub Actions continues to run the test suites.

## Gate for publishing AI recordings

Independent review applies to AI recordings. The private generation and evaluation workflow remains available.

1. Resolve the current validation failures and independently score the next complete passing matrix using the [rubric](EVALUATION.md#ai-scoring-protocol). Confirm zero hard failures, eight or more scenarios at least 4/5 on both scores, and appropriate template differentiation. If any item fails, resolve it and repeat evaluation before publishing any recording.
2. In the private JSON, complete `practitionerReview` for each scenario. Supply `hardFailures: []` after a clear review and set `approvedForPublication: true` on both approved templates for the selected public bank. Import an approved example with `npm run examples:import -- <reviewed-live-report.json> 3389`. The importer requires a complete passing matrix and both selected templates to pass. It checks the live mode, exact snapshot hashes, and the original evidence validator. Commit only the approved output and its frozen public snapshot references.

## Public controls

Cloudflare Static Assets serves the React build. Only requests under `/api/*` go to the Worker before asset resolution. Live bank search and factual lookups use a per-address Workers rate limiter of 30 requests per 60 seconds per Cloudflare location. If the limiter is unavailable, the live lookup returns a recoverable error. The source client already bounds query sizes, fields, endpoints, and request timeouts. The public Worker rejects every meeting-prep request before reading any payment or provider configuration. Recorded examples use a dedicated endpoint; live briefs have no attached history or generated output. The approved catalog starts empty.

The private entry point requires a local D1 binding, an approved versioned job and a budget reservation for managed live generation. See the [local migration and recovery runbook](ANALYSIS_PERSISTENCE.md#local-migration-and-rollout). Issue #4 remains a release blocker for publication. The public-build local verification command is `npm run build:release && npm run serve -- --public`. Only the private development entry point reads an OpenAI key.

## Local release verification

- The production bundle and React assets built. The built Worker JavaScript contains neither an OpenAI endpoint nor an OpenAI credential binding. The public Worker returned HTTP 403 to a direct generation POST. The browser issued zero generation requests.
- The local release build returned HTTP 200 for a live PointBank name search, certificate search, and five-quarter brief through September 30, 2026. Both engagements worked. The credit observation showed the underlying evidence ID and a link to the FDIC financial records. The mobile brief had no page-width overflow at 390 px. [Search](screenshots/release-preflight-search.png) · [Desktop brief](screenshots/release-preflight-pointbank.png) · [Mobile brief](screenshots/release-preflight-mobile.png)
- The suite covers deterministic financial reporting and public and private paths. The public tests cover the rate limit and upstream failure, rejection of a mismatched snapshot or mocked provenance, and frozen evidence display through test payloads. Independent approval is still pending for real recordings. Production HTTPS, access and screenshots can be checked once the Worker is deployed.

## Repository audit

All six baseline commits reachable from Git refs were scanned with Gitleaks 8.30.1. The reachable file review covered public financial fixtures, documents, source code, attribution, and screenshot metadata. The earlier private-repository preflight found only `main`, no tags, no GitHub releases, and no Actions artifacts. The new public repository was empty at the V3 preflight. No secret or confidential client data was found in tracked content. A separate Gitleaks scan of the local production build also found no leaks. Historical private Git identity metadata stays behind in the private repository. Release build output and raw AI evaluations stay out of Git. CI runs the fixture tests and release build without credentials or deployment.
