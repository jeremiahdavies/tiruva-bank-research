# Milestone 4 · AI-assisted meeting preparation

Select **General Discovery** or **Credit Risk Review**, then choose **Generate Meeting Prep**. The four output sections separate possible explanations, management questions, document requests, and further research from the deterministic Key Developments and financial tables. The evidence disclosure for an item shows its cited metric, reporting date, basis, value, fact ID, and BankFind link. A provider failure, abstention, or invalid response leaves the factual brief available.

[General Discovery mocked screenshot](screenshots/m4-general-discovery.png) · [Credit Risk Review mocked screenshot](screenshots/m4-credit-risk-review.png)

## Implementation decisions

- The Worker receives only certificate, engagement, and a factual snapshot ID. It re-confirms the active bank and rebuilds the brief. A changed source index, period, value, evidence input, or ranking causes a stale response before any model call. Retrieval timestamps alone do not affect the fingerprint. The browser requires an explicit refresh after a mismatch and discards responses from a previous engagement or brief. A failed refresh keeps the previously displayed facts and timestamp.
- One Responses API request uses the pinned `gpt-4.1-mini-2025-04-14`, `meeting-prep-v3` prompt, strict JSON Schema, `store: false`, a 2,200 output-token ceiling, and a 12-second provider deadline. The 24,000-byte evidence bound includes the selected ranked topics, up to two related movements per topic, and dated public or synthetic facts. Empty rankings abstain with zero requests. There are no automatic retries. [Responses API](https://platform.openai.com/docs/api-reference/responses/create) · [Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs) · [Model and pricing](https://platform.openai.com/docs/models/gpt-4.1-mini)
- Worker-side validation checks the complete response shape, section limits, evidence membership, duplicate entries, question and hypothesis form, and obvious unsupported numeric or regulatory claims. A failed check discards the response. Citation membership establishes that a fact came from the exact supplied pack. It does not establish that every inference is sound or that the question is useful. Independent practitioner scoring covers those properties.
- Each generation records model calls, latency, token counts when available, and estimated cost. The estimate uses the pinned standard rates per million tokens of $0.40 input, $0.10 cached input, and $1.60 output. Logs contain outcome, template, version, timing and usage. They omit the key, prompt, evidence payload, and generated text. Mock usage is simulated.

## Local review and evaluation

The local application serves factual briefs by default. An explicitly authorized private run requires a migrated local D1 binding, an approved analysis identity, an enabled budget policy, and the provider key. [Runbook](ANALYSIS_PERSISTENCE.md#local-migration-and-rollout) Use `npm run build:web` and `npm run serve -- --fixtures` to review the visibly labeled mock interface. Keep paid generation in a private local session during review.

Run the matrix with a new output filename:

```sh
npm run meeting:evaluate -- --mock /path/to/new-mocked-review.json
npm run meeting:evaluate -- --live /path/to/new-live-review.json
```

The runner uses the five frozen fixtures and both engagement templates. It privately saves raw provider drafts and validated outputs or errors, snapshot and prompt versions, exact cited facts, timings, token usage, cost estimates, and blank practitioner score fields after each scenario. Keep evaluation files outside Git. The live command requires an authorized key and calls the provider for at most eight of the ten cases. The two sparse scenarios abstain locally.

| Verification | Result |
|---|---|
| Mocked fixture matrix | Ten scenarios executed. Eight returned structurally valid drafts and the two sparse scenarios abstained with zero calls. Timings and token figures from these runs do not measure live latency or charges. |
| Mocked failure paths | The tests exercise invalid evidence, malformed output, provider errors and refusal, timeout, stale snapshots and responses, and switching engagement during generation. |
| Live provider and practitioner evaluation | V3 ran one bounded live matrix. Six full-data cases failed validation and two timed out. Both sparse cases abstained with zero provider calls. No production example was approved. [Live results](RELEASE.md#live-ai-results). [Evaluation rubric](EVALUATION.md#ai-scoring-protocol) |
