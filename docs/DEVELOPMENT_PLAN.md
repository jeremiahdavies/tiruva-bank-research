# Development plan

Milestone 3.1 refines current-period lead selection in the deterministic analytical section. [Ranking review](RANKING_REFINEMENT.md) Milestone 4 adds optional evidence-linked meeting prep. Factual-only V1 can deploy with an empty recording catalog. AI recordings require independent practitioner review before publication. [Meeting prep](MEETING_PREP.md) [Signal validation](SIGNAL_VALIDATION.md) [Validation report](FINANCIAL_VALIDATION.md) · [PointBank CLI output](POINTBANK_FACTUAL_BRIEF.md)

| Order | Work | Demonstrable exit |
|---|---|---|
| 1 · Saturday morning | Freeze field allowlists and basis labels. Save small, dated public fixtures for the four validation banks and add the synthetic case. Manually reconcile selected BankFind amounts and published ratios against official reports and definitions. Record any known differences in methodology. | Reproduce the PointBank spot checks and confirm the American Riviera Bank CBLR transition. Freeze metric descriptors and a first set of expected calculations. |
| 2 · Saturday afternoon | Create one Worker and React page. Add active bank search and certificate confirmation. Build the five-quarter factual brief with source provenance, growth, capital, credit, earnings, funding, and selected portfolio measures. | PointBank works through the normal browser flow. The factual brief handles no results, ambiguity, historical gaps, and CBLR inapplicability. |
| 3 · Sunday morning | Add deterministic signals, two templates, one optional structured OpenAI call, evidence validation, and partial/failure states. | Both templates use identical source facts. Generated questions and observations cite valid evidence. A failed generation leaves the factual brief usable. |
| 4 · Sunday afternoon | Run the evaluation matrix, inspect the sample size ranges and residuals, and record cost and latency. Package the recorded example. | Tests and review scorecard are reproducible. A private demonstration can be evaluated once deployment is authorized. |

## Scope control

- Complete and validate the factual workflow first. If time is tight, use a single table view with collapsed metric groups and source links. The credit template's occupancy split can use plain rows. Keep both template choices and their evidence contract.
- Use five fixed quarter slots and a compact brief. Historical quarters beyond the five, peer benchmarking, independent bank-to-holding-company research, and automated developments coverage are later additions.
- Use an inexpensive compatible model and strict input/output token caps. Measure cost using its published pricing and observed token counts. Preserve a factual-only path and a pinned public example.
- Assign one person to own the implementation. Use AI assistance for small, reviewable changes, field-to-fixture checks, and drafted case comparisons. A practitioner signs off on definitions and professional interpretation.

## Review gates

1. **Definitions.** Confirm that “allowance coverage” means allowance divided by noncurrent loans, “loans-to-deposits” uses the FDIC net-loans series, and the approved real estate labels follow reporting categories.
2. **Materiality.** Review the provisional thresholds and the 0.10% low-base guard against the community and regional fixtures. Agree on what is useful to raise in a first meeting and which evidence gaps require abstention.
3. **Template quality.** Provide one accepted question and one unacceptable inference for each template. Decide which factors should lead a Credit Risk Review when funding, credit, and loan growth all move.
4. **Economic and operational fit.** Verify token use, live-source latency, failure recovery, and controlled access to paid generation before any public release.

After the first complete flow, prioritize an FFIEC or UBPR enhancement only if the practitioner review identifies a missing definition, comparator, or source needed for actual meeting prep. Revisit URL search and ownership history when the supported entity-resolution cases expand.
