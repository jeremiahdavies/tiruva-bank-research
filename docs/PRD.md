# Product requirements

## Purpose and audience

Help a financial services advisory professional prepare for an introductory management meeting, an engagement planning session, or a preliminary risk assessment. Focus on community and regional banks with about $250 million–$30 billion in assets. The size range guides design and evaluation. Any active FDIC-insured bank can be selected.

## Weekend scope

- Search by legal bank name or FDIC certificate. Show city, state, certificate, and active status. Require explicit candidate confirmation before requesting financials. Offer a name, location, or certificate refinement when results are ambiguous. Show distinct empty, upstream error, and partial results states.
- Display legal bank identity, bank RSSD, primary federal regulator, and the FDIC-reported regulatory top holder when available. A regulatory top holder can be indirect. Financial rows belong to the selected bank.
- Show a five-quarter table with capital, asset quality, earnings, funding, and portfolio mix. The [data dictionary](DATA_DICTIONARY.md) controls the MVP fields. Show the latest year-over-year and quarter-over-quarter comparisons and suppress comparisons when the exact periods are absent.
- Let the user switch between **General Discovery** and **Credit Risk Review** over the same facts. Generate optional meeting prep with up to five potential explanations, five discussion questions, five document requests, and three further-research areas. Keep the up to five factual observations in deterministic Key Developments. Evidence quality determines how many items appear. A factual brief remains available during model failure.
- Put hypotheses in the labeled **Potential explanations** section, with citations to the supporting dated observations. Label questions, document requests, and research as follow-up. Each observation and question requires evidence. Apply the same evidence requirement to requests and research so readers can prioritize them.
- Include source links, reporting period and basis, retrieval time, and coverage notes. The MVP brief covers bank financials and basic ownership reference. Later releases can add URL search, ownership history, Call Report detail, UBPR peers, holding-company statements, and leadership and developments.

The product presents financial changes as prompts for discovery. The model may suggest a specific mechanism to test, in conditional language, with an indication of the records or discussion needed. CAMELS ratings, compliance determinations, unsupported causes, and risk labels without an approved basis are prohibited. Display thresholds in the methodology as sorting rules for discussion.

## Template behavior

| Template | First questions it helps answer | Order of focus in generated analysis |
|---|---|---|
| General Discovery | What changed in the bank's business, financial performance, or funding mix? What should we ask management first? | Growth and funding, earnings, capital, asset quality, loan mix. |
| Credit Risk Review | Which credit changes or portfolio segments merit discussion? Which records would help define review scope? | Noncurrent loans and allowance, charge-offs, portfolio shifts, loan growth, capital and funding context. |

Both templates use the same facts and calculations. The Key Developments section applies provisional thresholds to select candidate topics and orders up to five by engagement focus. Each topic exposes dated evidence and the calculation gates. The explicit **Generate Meeting Prep** action produces optional model-drafted discussion material for the selected engagement and factual snapshot. The initial controlled beta will use explicit owner approval for a single versioned generation and a separate practitioner publication decision. Visitors will continue to receive the factual brief immediately. [Persistence contract](ANALYSIS_PERSISTENCE.md) · [Controlled beta](https://github.com/jeremiahdavies/tiruva-bank-research/issues/3)

## Text wireframe

```text
Bank Research Assistant

Bank name or FDIC certificate [ PointBank                       ] [Search]
  Pointbank · Pilot Point, TX · CERT 3389                         [Select]

Pointbank · Active insured bank · CERT 3389 · Bank RSSD 844567
Primary regulator: Federal Reserve
FDIC regulatory top holder: PILOT POINT BCORP INC ESOP · RSSD 3353837

Engagement [ General Discovery v ]                      [Generate meeting prep]

FACTUAL BRIEF                    Latest available quarter: Sep 30, 2026
Metric / basis          Sep 2025  Dec 2025  Mar 2026  Jun 2026  Sep 2026
Gross loans ($M)           563.7     570.7     558.6     592.1     625.5
Gross loan growth                                      +5.65% QoQ / +10.97% YoY
[Capital] [Asset quality] [Earnings] [Funding] [Portfolio mix]
[Coverage and methodology] [Open source records]

MEETING PREP · AI-assisted
Key observations                   [evidence links]
  Potential explanations to investigate
Management discussion questions    [evidence links]
Potential document requests        [evidence links]
Further research                   [evidence links]

Sources: FDIC BankFind · Financial reporting dates and retrieved time
```

## Sample research brief · PointBank · Credit Risk Review

This is an editorial example of the proposed output using a live BankFind retrieval on **December 21, 2026 UTC**. BankFind lists Pointbank, Pilot Point, Texas, as active, CERT **3389**, bank RSSD **844567**, primary federal regulator **Federal Reserve**. BankFind lists **PILOT POINT BCORP INC ESOP**, RSSD **3353837**, as the regulatory top holder. The tables use September 30, 2026 as the latest reporting date and cover the bank entity. [Institution record][identity] · [Five-quarter financial records][financials]

### Factual observations

Dollar amounts are USD millions. Q3 2025 and Q3 2026 earnings and net charge-off ratios use comparable year-to-date periods. Ratio movements use percentage points (pp). Source IDs identify the same dated BankFind rows and the fields shown.

| Evidence | Metric | Sep 2025 | Dec 2025 | Mar 2026 | Jun 2026 | Sep 2026 |
|---|---|---:|---:|---:|---:|---:|
| E1 | Total assets | 1,088.04 | 1,083.60 | 1,139.91 | 1,161.38 | 1,163.63 |
| E1 | Total deposits | 905.24 | 993.88 | 993.00 | 968.35 | 941.91 |
| E1 | Gross loans and leases | 563.68 | 570.69 | 558.58 | 592.07 | 625.50 |
| E1 | Net loans and leases / deposits | 61.32% | 56.55% | 55.37% | 60.17% | 65.40% |
| E2 | Noncurrent loans and leases | 0.67 | 0.59 | 11.04 | 10.45 | 10.41 |
| E2 | Noncurrent loans and leases / gross loans and leases | 0.12% | 0.10% | 1.98% | 1.77% | 1.66% |
| E2 | Allowance / noncurrent loans and leases | 1,279.07% | 1,468.88% | 79.02% | 90.21% | 91.10% |
| E2 | Net charge-offs / average loans, annualized YTD | 0.08% | 0.09% | 0.13% | 0.10% | 0.09% |
| E3 | Nonfarm nonresidential / gross loans and leases | 37.37% | 35.83% | 38.64% | 38.31% | 45.10% |
| E3 | Construction and land development / gross loans and leases | 16.26% | 18.21% | 17.71% | 19.65% | 14.17% |
| E4 | FHLB advances | 95.00 | 0.00 | 55.00 | 103.00 | 147.00 |
| E4 | Tier 1 leverage / total risk-based capital | 9.30% / 16.50% | 9.35% / 16.75% | 9.17% / 16.82% | 8.99% / 16.35% | 8.95% / 15.92% |
| E5 | ROAA / ROAE, annualized YTD | 1.20% / 18.07% | 1.17% / 17.07% | 0.88% / 11.80% | 0.95% / 12.96% | 1.04% / 14.96% |
| E5 | NIM, annualized YTD / efficiency, YTD | 3.13% / 65.02% | 3.21% / 66.31% | 3.15% / 73.97% | 3.09% / 71.82% | 3.18% / 69.89% |

1. **Credit quality shifted in early 2026.** Noncurrent balances increased from $0.59M in December to $11.04M in March, then fell to $10.41M in September. The September noncurrent ratio was 1.55 pp above the prior September, while the annualized YTD charge-off ratio rose by about 0.01 pp. September allowance balances increased from $8.56M to $9.48M year over year while coverage fell from 1,279.07% to 91.10%. The earlier coverage ratio used a $0.67M noncurrent base. [E2][credit]
2. **Loans and deposits diverged in the latest quarter.** Gross loans increased 5.65% and deposits fell 2.73% quarter over quarter. Net loans to deposits rose 5.23 pp to 65.40%. Year over year, assets grew 6.95%, deposits grew 4.05%, and gross loans grew 10.97%. [E1][financials]
3. **The reported real estate mix shifted.** Nonfarm nonresidential increased 6.79 pp quarter over quarter and 7.73 pp year over year to 45.10% of gross loans. Construction and land development decreased 5.48 pp quarter over quarter to 14.17%. Within nonfarm nonresidential, the other nonfarm balance rose from $73.85M to $112.52M quarter over quarter. [E3][portfolio]
4. **FHLB advances increased while capital ratios declined.** Advances increased $44.00M quarter over quarter to $147.00M. The total risk-based capital ratio moved from 16.35% to 15.92% over the same period. [E4][funding]
5. **Profitability and margin moved in different directions year over year.** September YTD ROAE declined 3.11 pp and ROAA declined 0.16 pp, while NIM rose 0.05 pp and the efficiency ratio rose 4.87 pp. On the standalone quarter basis, NIM increased from 3.01% in June to 3.34% in September and the efficiency ratio moved from 69.66% to 66.38%. [E5][earnings]

At September 2026 the other displayed gross-loan shares were 1–4 family residential **20.43%**, C&I **10.75%**, consumer **5.65%**, farmland **1.29%**, multifamily **0.52%**, and agricultural production and other farm loans **0.00%**. These are selected categories. The nonfarm owner-occupied and other balances are components of the nonfarm category. [E3][portfolio]

### Potential explanations to investigate

- The first-quarter increase in noncurrent balances could reflect migration in a small number of relationships or a broader portfolio shift. A balance roll-forward by relationship and segment would distinguish those possibilities. [E2][credit]
- The latest-quarter mix change could include construction-to-permanent conversions, new originations, or unrelated paydowns. A quarter-to-quarter roll-forward by category could distinguish those possibilities. [E3][portfolio]
- Deposit runoff and higher advances could reflect seasonal cash flows or planned funding substitutions. Funding and deposit maturity schedules would help establish timing and purpose. [E1][financials] · [E4][funding]

### Management discussion questions

1. Which segments or relationships drove the March noncurrent increase, and how have cures, paydowns, and charge-offs changed those balances since? [E2][credit]
2. How did the noncurrent migration affect the allowance assessment, including individual evaluations and portfolio assumptions? [E2][credit]
3. How much of the recent increase in nonfarm nonresidential balances came from originations, transfers, or other movements? [E3][portfolio]
4. How did management plan to fund the quarter's loan growth, and what deposit and borrowing maturities are most relevant over the next two quarters? [E1][financials] · [E4][funding]
5. What drivers explain the year-over-year change in profitability given the relatively small movement in margin? [E5][earnings]

### Potential document requests

1. Five-quarter noncurrent loan roll-forward by broad portfolio segment and a risk-grade migration summary. [E2][credit]
2. Allowance roll-forward and a summary of segment assumptions and individually evaluated loans. [E2][credit]
3. Loan portfolio roll-forward with origination, paydown, and transfer detail for construction and nonfarm nonresidential. [E3][portfolio]
4. Deposit maturity and FHLB advances schedules, with a summary of contingency funding availability. [E1][financials] · [E4][funding]
5. YTD earnings variance bridge and a quarterly capital ratio roll-forward. [E5][earnings] · [E4][funding]

Document requests are suggestions for an engagement conversation. The portfolio application accepts public or synthetic inputs.

### Further research

1. Reconcile March and September noncurrent balances and allowance to the public Call Report schedules. [E2][credit] · [FFIEC CDR](https://cdr.ffiec.gov/public/)
2. Verify the nonfarm category breakdown in Schedule RC-C and review public structure history for comparability across quarters. [E3][portfolio] · [BankFind history documentation](https://api.fdic.gov/banks/docs/#/History)
3. Review the UBPR methodology and matching peer group before making any comparative statement about the funding measures. [E4][funding] · [UBPR](https://www.ffiec.gov/data/ubpr)

[identity]: https://api.fdic.gov/banks/institutions?filters=CERT%3A3389&fields=NAME,CERT,CITY,STALP,ACTIVE,FED_RSSD,REGAGNT,NAMEHCR,RSSDHCR&limit=1
[financials]: https://api.fdic.gov/banks/financials?filters=CERT%3A3389%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,ASSET,DEP,LNLSGR,LNLSNET,LNLSDEPR&sort_by=REPDTE&sort_order=ASC&limit=5
[credit]: https://api.fdic.gov/banks/financials?filters=CERT%3A3389%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,NCLNLS,NCLNLSR,LNLSGRJ,LNATRESJ,LNRESNCR,NTLNLSR&sort_by=REPDTE&sort_order=ASC&limit=5
[portfolio]: https://api.fdic.gov/banks/financials?filters=CERT%3A3389%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,LNLSGR,LNRECONS,LNREMULT,LNRENRES,LNRERES,LNREAG,LNAG,LNCI,LNCON,LNRENROW,LNRENROT&sort_by=REPDTE&sort_order=ASC&limit=5
[funding]: https://api.fdic.gov/banks/financials?filters=CERT%3A3389%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,OTHBFHLB,BRO,CBLRIND,RBC1AAJ,RBCRWAJ&sort_by=REPDTE&sort_order=ASC&limit=5
[earnings]: https://api.fdic.gov/banks/financials?filters=CERT%3A3389%20AND%20REPDTE%3A%5B20250930%20TO%20260930%5D&fields=CERT,REPDTE,ROA,ROE,NIMY,NIMYQ,EEFFR,EEFFQR&sort_by=REPDTE&sort_order=ASC&limit=5
