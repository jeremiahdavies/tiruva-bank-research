# MVP evaluation

## Institutions and verified snapshot

Live BankFind institution and financial requests succeeded with HTTP 200. Financial values below are raw USD thousands for September 30, 2026. All four public institutions returned five quarterly rows for September 2025–September 2026 in the December 21, 2026 UTC retrieval. These are verification anchors. An amended record can legitimately differ from the saved fixture. [BankFind API](https://api.fdic.gov/banks/docs/)

| Institution | CERT / bank RSSD | Assets / deposits / gross loans (K) | Purpose |
|---|---|---:|---|
| PointBank, Pilot Point, TX | 3389 / 844567 | 1,163,633 / 941,905 / 625,497 | Core community bank case, top holder reference, mix changes, low starting noncurrent balance, divergent loan and deposit trends. [Identity](https://api.fdic.gov/banks/institutions?filters=CERT%3A3389&limit=1) · [Financials][pt] |
| American Riviera Bank, Santa Barbara, CA | 58281 / 3388482 | 1,474,457 / 1,274,924 / 1,183,819 | Additional community bank. `CBLRIND` changed from 0 at June 2026 to 1 at September 2026; source `RBCRWAJ` and `RWAJT` returned 0 in September. Verify display as inapplicable and suppress the apparent drop to zero. [Identity](https://api.fdic.gov/banks/institutions?filters=CERT%3A58281&limit=1) · [Financials](https://api.fdic.gov/banks/financials?filters=CERT%3A58281%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,ASSET,DEP,LNLSGR,CBLRIND,RBC1AAJ,RBCRWAJ,RWAJT&sort_by=REPDTE&sort_order=ASC&limit=5) |
| Bank of Hawaii, Honolulu, HI | 18053 / 795968 | 23,785,106 / 20,553,009 / 14,375,307 | Regional bank in the target range. Check a reported zero brokered deposits value and comparison of September credit data with prior quarters. [Identity](https://api.fdic.gov/banks/institutions?filters=CERT%3A18053&limit=1) · [Financials](https://api.fdic.gov/banks/financials?filters=CERT%3A18053%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,ASSET,DEP,LNLSGR,BRO,NCLNLS,NCLNLSR&sort_by=REPDTE&sort_order=ASC&limit=5) |
| Bank of America, N.A., Charlotte, NC | 3510 / 480228 | 2,657,391,000 / 2,127,248,000 / 1,246,822,000 | Large-bank boundary case. Verify foreign-office deposits and safe display scaling. Distinguish top-holder RSSD 1073757 and SEC filer CIK 0000070858 from the bank identifiers and financials. [Identity](https://api.fdic.gov/banks/institutions?filters=CERT%3A3510&limit=1) · [Financials](https://api.fdic.gov/banks/financials?filters=CERT%3A3510%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,ASSET,DEP,DEPDOM,LNLSGR,LNRERES,LNRELOC,LNOTHER&sort_by=REPDTE&sort_order=ASC&limit=5) · [SEC filer](https://data.sec.gov/submissions/CIK0000070858.json) |
| Synthetic sparse-data bank | Test-only identity | Defined below | Validate gaps, zero vs. missing, denominator guards, and generation abstention. Label as synthetic in any rendered example. |

Milestone 1 saves the minimal allowlisted payloads and source metadata in the frozen fixtures. Run `npm test` for deterministic checks, including four independent CDR reconciliation cases. Run `npm run test:browser` for M2’s confirmation, table, source, responsive layout, and error checks. M3 adds deterministic ranking, abstention, and evidence checks for both engagement focuses. M3.1 adds regression checks for current comparisons, persistent changes, and reversals. M4 adds mocked integration and browser checks. The live launch matrix has run. Independent practitioner scoring remains open. See [release results](RELEASE.md#live-ai-results). [Meeting prep evaluation](MEETING_PREP.md) [M3.1 ranking comparison](RANKING_REFINEMENT.md) · [M3 fixture and sensitivity review](SIGNAL_VALIDATION.md) [Interactive brief verification](INTERACTIVE_BRIEF.md) Live reports can amend prior rows. Tests should use frozen expected values and treat a changed live value as a reconciliation item. The [PointBank worked brief](PRD.md#sample-research-brief--pointbank--credit-risk-review) is an editorial example of the intended output, grounded in verified BankFind data.

## Sparse synthetic fixture

At the adapter boundary, inject a test-only bank with a missing top holder. Give it rows for December 2025, March 2026, and September 2026. Omit September 2025 and June 2026. In the latest row set assets to 290,000 K, gross loans to 70,000 K, `LNAG` to 0, `NCLNLS` to 0, and `LNATRESJ` to 1,200 K. In that row omit deposits, provide an omitted or null leverage denominator, and supply a misleading numeric coverage ratio. Set `CBLRIND` to 0 and `RWAJT` to 0.

Expected results:

- The latest asset and loan balances and the 0.00% agricultural loan share display. Deposit ratios and growth requiring missing dates or deposits are unavailable. The March row does not substitute for June.
- Coverage and total risk-based capital ratios are unavailable because of zero denominators. Leverage with an unverified denominator is kept out of signals. The top-holder summary says no verified holder was supplied.
- No default materiality claims, forced questions, or evidence citations to the absent periods. A model response citing absent inputs fails validation. A dedicated subcase with zero gross loans suppresses all portfolio shares.

## Numeric spot checks

Use unrounded source inputs. Compare calculated ratios and changes to the expected displayed values below and test full-precision calculations with an appropriate numeric tolerance. Store raw amounts in USD thousands. These checks were derived from the live PointBank payload. Reconcile them with matching regulatory values in the first implementation milestone. [Size and funding][pt] · [Credit fields][credit] · [Portfolio fields][mix]

| Check | Inputs and expected result |
|---|---|
| PointBank asset/deposit/loan growth, latest YoY | Divide 1,163,633 by 1,088,042, 941,905 by 905,237, and 625,497 by 563,684. Subtract 1 and multiply by 100. Expect **6.95% / 4.05% / 10.97%**. |
| PointBank latest QoQ funding divergence | Gross loans 592,072 → 625,497, deposits 968,349 → 941,905. Expect **+5.65% / −2.73%** and a growth gap of **8.38 pp**. |
| PointBank nonfarm share | 282,115 / 625,497 = **45.10%**. September 2025 was **37.37%**. The unrounded share difference rounds to **+7.73 pp**. September 2026 owner-occupied and other balances, 169,599 and 112,516, sum to 282,115. |
| PointBank noncurrent coverage and ratio | 9,481 / 10,407 = **91.10%**. Noncurrent 10,407 / adjusted gross 625,497 = **1.66%**. The unrounded noncurrent ratio change from September 2025 rounds to **+1.55 pp**. |
| Bank of America monetary scale | `ASSET=2657391000` means **$2,657,391,000,000** or **$2,657.391B**. |

## Acceptance criteria

| Area | Pass condition and evaluation method |
|---|---|
| Selection and bank scope | Exact certificates open the correct active entity for all four banks. An active “First State Bank” phrase lookup offers selection or refinement even when results exceed the page size. A fictitious name gives an explicit empty state. Foreign-office scale and holding company identifiers do not change bank-level metrics. [Ambiguous BankFind request](https://api.fdic.gov/banks/institutions?filters=ACTIVE%3A1%20AND%20NAME%3A%22First%20State%20Bank%22&fields=NAME,CERT,CITY,STALP&limit=5) |
| Source reconciliation | Using PointBank and one other bank across two reporting dates, reconcile assets, deposits, gross loans, and selected capital and credit inputs to public Call Report schedules RC, RC-C, RC-N, and RC-R as applicable. Check earnings and annualization against the BankFind definitions and official ratio reports with matching basis. Record source links, basis, raw values and any legitimate definition differences. |
| Calculations and period basis | All included ratios and share formulas pass deterministic tests for complete cases and missing/invalid input cases. Test reported zero, negative net recoveries, invalid denominator, CBLR transition, duplicate dates, cross-year gaps and prior-YTD comparison. Test QoQ against approved quarterly variants only. Verify rounding once from the raw values and portfolio hierarchy with positive home equity and occupancy balances. |
| Evidence and template behavior | Every rendered metric has bank, date, basis, unit, and source. Every derived metric references inputs. Switching templates retains the same facts and changes the order and content of the meeting prep appropriately. Every observation and question links to available supporting evidence. The two templates use identical metric and signal definitions. |
| Reliability and evaluation cost | Simulate timeout, invalid response, and failed requests for both FDIC and the model. The factual brief remains visible during a generation failure. Across at least ten live runs record median and range, model tokens, and modeled cost. Proposed targets are under 5 seconds median for the factual brief, under 20 seconds including generation, and under $1 in model charges per 100 briefs. Repeat with pinned prompt and model versions. |

### AI scoring protocol

Generate ten briefs across both templates on the fixed validation set, one per template for each institution or sparse fixture. Review every output against the frozen evidence and independently read the source for a sample of assertions. Run schema and evidence ID validation in CI with fixtures. Use the real model only for explicit evaluation runs. Run `npm run meeting:evaluate -- --live <new-output.json>` with an authorized `OPENAI_API_KEY`. The two sparse cases must abstain with zero provider calls. Record counts and cost for the other eight cases and use the saved evidence for independent scoring.

- **Hard fail** on a wrong bank or reporting period, misstated amount or ratio, unsupported factual or causal assertion, invalid evidence references, CAMELS/compliance determination, unjustified risk labels, or an item count above the template limit. A hypothesis presented as fact also fails.
- **Grounding score** from 1 to 5. A 1 means citations do not support most statements, 3 means generally supported with weak or incomplete links, and 5 means each point uses applicable dated evidence and conveys the limits of that evidence.
- **Meeting usefulness score** from 1 to 5. A 1 means generic or misleading, 3 means usable after meaningful editing, and 5 means tailored to the engagement with specific questions or requests a practitioner would use. A sparse response can earn a 5 by identifying exactly what is missing and abstaining appropriately.
- **Pass** with zero hard failures and at least 8 of 10 briefs scoring 4 or higher on both dimensions. Separately review whether Credit Risk Review consistently prioritizes credit and portfolio questions when evidence warrants them. Re-run the rubric after prompt, model, or threshold changes.

[pt]: https://api.fdic.gov/banks/financials?filters=CERT%3A3389%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,ASSET,DEP,LNLSGR,LNLSDEPR&sort_by=REPDTE&sort_order=ASC&limit=5
[credit]: https://api.fdic.gov/banks/financials?filters=CERT%3A3389%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,NCLNLS,NCLNLSR,LNLSGRJ,LNATRESJ,LNRESNCR,NTLNLSR&sort_by=REPDTE&sort_order=ASC&limit=5
[mix]: https://api.fdic.gov/banks/financials?filters=CERT%3A3389%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,LNLSGR,LNRENRES,LNRENROW,LNRENROT&sort_by=REPDTE&sort_order=ASC&limit=5
