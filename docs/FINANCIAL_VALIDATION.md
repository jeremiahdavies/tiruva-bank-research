# Milestone 1 financial validation

## Independent source and method

On December 21, 2026 UTC, I downloaded each bank's individual June 30 and September 30, 2026 Call Report directly from the FFIEC Central Data Repository in SDF and PDF. I matched the Call Date and Bank RSSD Identifier in each SDF and used the MDRM values for reconciliation. The PDFs supplied the line and column context, including the RC-N nonaccrual and past-due columns. The December 2025 and March 2026 SDFs supplied earlier quarter-end assets and gross loans for the YTD denominators. These are independent extracts of the underlying filings. BankFind uses regulatory filing data to produce its series. [PointBank June][p-jun] · [PointBank September][p-sep] · [American Riviera June][a-jun] · [American Riviera September][a-sep]

The [frozen CDR extract](../fixtures/ffiec-reconciliation.json) records the selected MDRM values, report links, and SHA-256 hashes of the source SDFs. June and September are the comparison dates. The extract also includes the required earlier balances. The [BankFind fixtures](../fixtures/) independently preserve the requested BankFind fields, retrieval times, URLs, and index names. The BankFind financial index was `risview_20261119164126`. Dollar amounts below are USD thousands. Published regulatory capital ratios in the CDR were recorded to four decimal places.

| Check | Official filing fields and calculation | PointBank Jun / Sep | American Riviera Jun / Sep | Result |
|---|---|---:|---:|---|
| Total assets | RC 12 · `RCON2170` | 1,161,379 / 1,163,633 | 1,442,372 / 1,474,457 | Exact balance matches |
| Total deposits | RC 13.a · `RCON2200` for these domestic-only banks | 968,349 / 941,905 | 1,239,018 / 1,274,924 | Exact balance matches |
| Gross loans and leases | RC-C I 12 · `RCON2122`, before allowance and net of unearned income | 592,072 / 625,497 | 1,153,669 / 1,183,819 | Exact balance matches |
| Noncurrent loans and leases | RC-N 9 · `RCON1403` nonaccrual + `RCON1407` 90+ days and still accruing | 10,451 / 10,407 | 7,888 / 4,183 | Exact balance matches |
| Noncurrent loans / gross loans | RC-N 9 noncurrent balance ÷ RC-C I 12 × 100 | 1.7652% / 1.6638% | 0.6837% / 0.3533% | Matches BankFind using the quarter-specific adjusted denominator, which equaled RC-C I 12 in these cases |
| Allowance and noncurrent coverage | `RCON3123` allowance, plus `RCON3128` transfer risk reserve when filed, divided by RC-N noncurrent loans for coverage | 9,428 / 9,481; 90.2115% / 91.1021% | 13,733 / 14,348; 174.0999% / 343.0074% | Balances and reconstructed ratios match. September American Riviera did not file the transfer risk reserve item. Its filed allowance equaled BankFind's adjusted allowance. |
| Net loans / deposits | RC 4.a + 4.d divided by RC 13.a × 100. Held-for-sale loans were zero for all four observations. | 60.1688% / 65.4011% | 92.0032% / 91.7287% | Reconstructed ratios match within floating-point tolerance |
| Construction, multifamily, nonfarm nonresidential | RC-C I · `RCONF158 + RCONF159`, `RCON1460`, `RCONF160 + RCONF161` | 116,335 / 88,653; 4,472 / 3,274; 226,812 / 282,115 | 92,176 / 82,628; 89,785 / 90,319; 643,158 / 674,198 | Exact balance matches |
| Tier 1 leverage | RC-R I 31 · `RCOA7204` | 8.9914% / 8.9467% | 11.2523% / 11.1293% | BankFind agrees at the filing's four decimal places |
| CBLR election and total risk-based capital | RC-R I 31.a, 51 · `RCOALE74`, `RCOA7205` | 0, 16.3536% / 0, 15.9210% | 0, 13.5588% / 1, not filed | The three filed ratios match at four decimal places. The September American Riviera filing omits the total risk-based ratio and adjusted RWA. BankFind supplied zeros, which the application classifies as inapplicable. |
| Annualized YTD ROAA | RI net income `RIAD4340` × annualization factor ÷ mean of quarter-end assets from prior December through report date | 0.9538% / 1.0379% | 1.1090% / 1.1631% | Reconstructed ratios match within floating-point tolerance |
| Annualized YTD net charge-offs / average gross loans | RI-B I charge-offs minus recoveries, `RIAD4635 − RIAD4605`, × annualization factor ÷ mean of quarter-end gross loans from prior December through report date | 0.1007% / 0.0877% | 0.0000% / 0.0000% | Reconstructed ratios match within floating-point tolerance |

The ratio formulas in the last two rows are expressed as percentages. A factor of **2** for June and **1.3333** for September reproduced BankFind's annualized numerator in the checked periods. The December-through-current simple mean reproduced BankFind's denominator. This uses period-end balance observations. It should not be treated as an average daily balance from an RC-K filing. The reconciliation tests compare derived ratios at a tolerance of `1e-10` percentage points and capital ratios at `0.00005` percentage points to account for filing precision. [Reconciliation tests](../test/reconciliation.test.ts) · [FDIC ratio definitions](DATA_DICTIONARY.md)

## Methodology differences and unresolved items

- **Regulatory report scale and rounding.** Both sources use USD thousands for these amounts. The Call Report shows filed capital ratios at four decimal places. BankFind carries extra digits. The engine keeps the BankFind value and rounds once for display.
- **Inapplicability versus zero.** The American Riviera election and omitted risk-based fields are independently confirmed in the September filing. Its zero net charge-off rate is also confirmed and remains a numeric zero. The September filing did not separately provide the transfer risk reserve item. The reconciliation uses the filed allowance amount for that instance, without inventing a filed zero.
- **Earnings and standalone-quarter methods.** Schedule RI net interest income, annualized using the observed factors above, matches BankFind's NIM numerator for the four dates. This check does not independently reconstruct earning assets, ROAE, efficiency, or standalone-quarter ratio methodologies, and it is not an equivalence check against UBPR. The CLI uses the published BankFind ratios with their documented basis. No alternative ratio series is substituted.
- **Scope of reconciliation.** These four filings cover two domestic-only banks and selected metrics. The work does not establish equivalence for foreign-office balances, positive held-for-sale loans, or a nonzero transfer risk reserve. The other two validation banks have frozen BankFind fixtures and deterministic tests.
- **M1 design choices.** The client requests at most ten recent rows to tolerate a small number of duplicates before constructing five calendar slots. Conflicting duplicates leave their quarter unavailable. The UI phase can consume the same facts and comparisons. The portfolio uses explicit balance/share pairs and carries an occupancy residual only when both reported components and their parent are available.

[p-jun]: https://cdr.ffiec.gov/public/ViewFacsimileDirect.aspx?ds=call&id=844567&date=06302026&idType=ID_RSSD
[p-sep]: https://cdr.ffiec.gov/public/ViewFacsimileDirect.aspx?ds=call&id=844567&date=09302026&idType=ID_RSSD
[a-jun]: https://cdr.ffiec.gov/public/ViewFacsimileDirect.aspx?ds=call&id=3388482&date=06302026&idType=ID_RSSD
[a-sep]: https://cdr.ffiec.gov/public/ViewFacsimileDirect.aspx?ds=call&id=3388482&date=09302026&idType=ID_RSSD
