# Evidence-versioned meeting preparation

Issue #2 introduces a private D1 store and execution contract. The public release still serves factual research and existing reviewed recordings. Issue #3 can add a request flow and authenticated approval APIs using these interfaces. Issue #4 owns quality remediation and the independent practitioner release gate.

## Identity and evidence

The existing factual snapshot ID and the request check are unchanged. A private request must present the exact snapshot ID of the brief it reviewed. That ID includes FDIC index identifiers and excludes retrieval timestamps.

The reuse identity separately hashes the canonical wire brief and the exact prepared model evidence. Canonical JSON sorts object keys and preserves array order. The material projection omits retrieval time and index identifiers only from source records. It retains source URLs, certificate and institution metadata, dates, period coverage, exact values and raw inputs, basis and units, availability states, and ordered rankings. Even changes outside the selected template can invalidate a result because the projection retains the displayed factual brief. The final key also includes certificate, engagement, provider mode, and the model, prompt, schema/validator, methodology, and identity versions. Bump the corresponding version when code changes that contract. A Call Report amendment changes the key if it changes material inputs. A new reporting period changes the key even if values are unchanged.

A successful claim freezes the full wire brief, its original snapshot ID, its original source metadata, the reporting date, and the exact submitted evidence pack. Retrieval churn can reuse a saved artifact only after the stored snapshot hash, canonical material hash, evidence pack and output citations are checked again. Private responses report the current validated request snapshot and the original frozen snapshot in the analysis metadata. The publication lookup returns the original frozen brief with the artifact. Issue #3 should use that brief for analysis citations and the live brief for current facts.

## Interfaces for issue #3

| Interface | Integration contract |
|---|---|
| `prepareAnalysis(brief, wire, engagement, mode)` | Resolve a confirmed certificate and rebuild from current FDIC data on the server. Use the returned identity for pending request deduplication and approval. Ignore any evidence, price, identity or version asserted by a visitor. |
| `AnalysisStore.approve(input, actor)`, `job(id)` | Record one explicit spend approval per identity in this store. Duplicate calls return the existing status and preserve the original approver. Issue #3 owns visitor receipts, request counts, declines, owner identity and authorization. |
| `executeApprovedAnalysis(store, approvedId, currentInput, provider, signal)` | Rebuild from current FDIC data immediately before invoking the private executor. A changed material input or version makes the prior approval stale. The executor looks up a validated result, abstains on sparse evidence, or competes for one atomic reservation. Expose user-safe state codes and keep the factual brief available. Only the private local runner may provide real credentials. |
| `budget()`, `recoverExpired()`, `reconcile(id, actualMicrousd, actor, note)` | Read shared spending and capacity, recover interrupted work, and settle unknown charges only after external verification. These are trusted operator APIs. Recovery and reconciliation leave the job terminal. |
| `lookupValidated(input)`, `publish(input, release, reviewer, reason)`, `revoke(id, actor, reason)`, `lookupPublished(input, release)` | Validation and publication are separate. Trusted server configuration supplies the release ID and exact eligible version after the full release gate. Require a verified independent reviewer and per-artifact approval. Only approved, current, non-synthetic live artifacts are eligible for public reads. Revocation is terminal. Treat storage errors or mismatches as unavailable and continue showing factual research. |

The code accepts trusted actor and release identifiers through in-process interfaces. Issue #3 must authenticate and authorize actors server-side, enforce the independent review and approved-release allowlist, and handle CSRF, rate limits, and abuse controls before exposing mutations. There is no public request, approval, or D1 lookup route in this change. A public miss never triggers execution. The existing public Worker has no analysis binding and still rejects direct generation.

## Accounting and recovery

D1 starts with a disabled policy and zero limits. The claim condition and reservation execute in one database transaction with the frozen snapshot insert. The condition checks approval, the kill switch, global UTC daily and monthly amounts, and how many jobs are running. Deployments must share one accounting database. The SQL counts known settled spend plus reservations with unknown costs. Daily and monthly periods use the claim time in UTC. In-flight reservations also count after a period boundary until the attempt finishes or expires. The kill switch blocks new claims and is checked again before dispatch. A call already sent can finish.

The integer reservation is **422,551 micro-USD** per call. It uses the pinned model's 1,047,576-token context window at the full uncached input rate plus the 2,200-token output cap at the pinned output rate, rounded up. The existing evidence byte bound and provider deadline still apply. The full context window makes admission deliberately conservative and includes room for provider-side prompt and schema overhead. When valid usage is reported, settle at the pinned rates with cached-token accounting and round up. A missing usage record keeps the full reservation, even for an otherwise validated artifact. Refusals and invalid outputs with known usage settle that usage and remain ineligible as artifacts. A timeout or ambiguous provider outcome is terminal. [Pinned model and pricing](https://platform.openai.com/docs/models/gpt-4.1-mini)

The lease lasts 60 seconds. Immediately before dispatch, the executor checks the current claim token, running state, kill switch and remaining lease in D1. It rechecks the returned deadline against the Worker clock and requires time for the full 12-second provider timeout. A denied dispatch settles to zero only when the executor still owns the unexpired claim and knows it made no call. A worker crash after claim, a lost D1 acknowledgement, or a late completion can leave a full reservation. Recovery marks expired attempts uncertain and rejects late writes. Compare external provider usage or invoices before reconciling. Leave the reservation intact when attribution is uncertain. Reconciliation records reviewer, time and reason. This version has no retry or replay operation, even after reconciliation. A future retry requires a separately approved and reserved attempt with an auditable link. D1 cannot make the external provider call part of its transaction and provider-side cancellation is best effort.

## Local migration and rollout

Build the core bundle, stop any local analysis runner, and apply the migration to the ignored local Miniflare store. The migration command is idempotent and records the version in the same batch as table creation. CI applies the same SQL to disposable local D1 bindings.

```sh
npm run build:core
node --use-env-proxy scripts/analysis-local.mjs migrate
node --use-env-proxy scripts/analysis-local.mjs status
```

Tests use mocked provider responses and disposable local databases. For a separately authorized private pilot, `inspect CERT ENGAGEMENT` obtains a current identity and maximum cost from the local script. `approve CERT ENGAGEMENT ID ACTOR` rechecks the identity before recording an approval. The `limits DAILY MONTHLY MAX_RUNNING` command sets micro-USD limits and enables reservations. An authorized operator can then start the loopback-only runtime with `npm run serve -- --analysis` and supply a private provider key. A key alone cannot enable spending. Stop the local runtime before running the operator script against its store. The public Worker has no provider binding, routes for approvals, or D1 configuration. The existing evaluation CLI is a separately authorized, bounded release workflow and does not run through this store.

### Operator recovery

With the runner stopped, use these commands against the local store.

```sh
node --use-env-proxy scripts/analysis-local.mjs status
node --use-env-proxy scripts/analysis-local.mjs job JOB_ID
node --use-env-proxy scripts/analysis-local.mjs check-approval JOB_ID
node --use-env-proxy scripts/analysis-local.mjs recover
node --use-env-proxy scripts/analysis-local.mjs reconcile JOB_ID ACTUAL_MICROUSD ACTOR "Verified invoice or usage reference"
```

`check-approval` reloads current facts for a pending approval and marks it stale if its material identity or configuration changed. It exits nonzero for stale or terminal jobs. An FDIC lookup failure leaves the approval as-is and provides no execution authorization. Inspect the replacement identity and review it explicitly before approving it. An old ID cannot approve a replacement, and a stale job remains terminal even if the evidence later reverts.

After a crash, run `recover` to move expired claims to uncertain, then inspect the affected ID with `job`. Reconcile only terminal jobs that still have an unsettled reservation. Enter a nonnegative integer in micro-USD, including zero only when you can verify zero charge. Record the supporting reference without secrets. A second settlement is rejected. If attribution remains unclear, keep the full reservation. Neither recovery nor settlement reopens the job.

Before any separately approved rollout, export and verify a D1 backup, apply the migration to a non-production database, check the migration version and disabled policy, test recovery, and only then consider adding a private binding. To roll back, disable new claims first, let active jobs settle or mark expirations uncertain, turn off any public lookup separately, and remove the private binding. Preserve the database and spend history. Restore from backup only after reconciling any jobs admitted after the backup. Avoid a destructive down migration.

The store contains public FDIC data or synthetic fixtures, validated generated text, accounting data, and operator audit identifiers. Keep D1 and backups private. Keep provider secrets, visitor details, and rejected draft bodies out of D1 and logs. Issue #3 must set a retention policy before a pilot. Preserve reservations, settled charges and terminal identity records through their accounting and audit retention period. An archival or deletion process must not allow a previously charged job to execute again, orphan published evidence, or change an active budget sum. This migration includes no automated deletion. Other pilot risks include uncertain invoice attribution, deliberately conservative capacity, and the existing AI quality failures documented in the release notes.

## Verification

- `npm ci` and `npm test` passed. The 69 tests include real local D1 binding checks for restart reuse, exact-snapshot and material staleness, duplicate claims, daily/monthly and in-flight races, delayed dispatch, expiry and reconciliation, validator failures, abstention, revocation, and factual-service independence.
- All 20 Playwright tests passed with local fixtures, including search, confirmation, factual briefs and both meeting-prep engagements. The offline evaluation completed all ten mocked cases with eight ready outputs and two zero-call abstentions.
- The release build passed locally. Its Worker bundle and binding configuration contain no provider endpoint, provider key binding, or private D1 execution. An isolated operator smoke test applied the migration twice, recovered an expired claim, reconciled verified fixture usage, rejected a duplicate settlement, and marked an obsolete approval stale with frozen FDIC data.
- No production resources were provisioned or deployed, and no paid provider requests were made.
