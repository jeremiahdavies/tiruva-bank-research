# Milestone 3 signal validation

This is the M3 baseline. M3.1 updates the lead selection within each topic. [Before-and-after rankings](RANKING_REFINEMENT.md)

Run `npm run --silent signals:review > signal-review.json` to reproduce the audit from the five frozen fixtures. It includes every tested pair and rule, threshold inputs, reasons, both rankings, exact evidence IDs, and the underlying facts. It also reruns the alternative allowance safeguards and the magnitude-first grouping scenario. The live brief shows up to five consolidated observations. The review command reflects the checked-out ranking version. [Thresholds and ranking](ARCHITECTURE.md#deterministic-discussion-signals)

## Ranked observations

The fixture report ends September 2026. **YoY** means September 2025 to September 2026. Other periods are dated explicitly. Each list gives the displayed topic rank and its lead observation. The two engagement types use the same set of qualified facts.

| Fixture | General Discovery | Credit Risk Review |
|---|---|---|
| **PointBank** | 1. Growth · deposits +9.79%, Sep–Dec 2025<br>2. Funding · FHLB advances −$95.00M, Sep–Dec 2025<br>3. Capital · total risk-based capital −0.57 pp YoY<br>4. Asset quality · noncurrent ratio +1.87 pp, Dec 2025–Mar 2026<br>5. Portfolio · nonfarm nonresidential share +7.73 pp YoY | 1. Asset quality · noncurrent ratio +1.87 pp, Dec 2025–Mar 2026<br>2. Portfolio · nonfarm nonresidential share +7.73 pp YoY<br>3. Growth · deposits +9.79%, Sep–Dec 2025<br>4. Capital · total risk-based capital −0.57 pp YoY<br>5. Funding · FHLB advances −$95.00M, Sep–Dec 2025 |
| **American Riviera Bank** | 1. Growth · gross loans +13.63% YoY<br>2. Funding · net loans / deposits +11.00 pp YoY<br>3. Earnings · annualized YTD ROAA +0.29 pp YoY<br>4. Capital · Tier 1 leverage +0.60 pp, Dec 2025–Mar 2026<br>5. Asset quality · noncurrent ratio −0.59 pp YoY | 1. Asset quality · noncurrent ratio −0.59 pp YoY<br>2. Portfolio · nonfarm nonresidential share +2.01 pp YoY<br>3. Growth · gross loans +13.63% YoY<br>4. Capital · Tier 1 leverage +0.60 pp, Dec 2025–Mar 2026<br>5. Funding · net loans / deposits +11.00 pp YoY |
| **Bank of Hawaii** | 1. Funding · net loans / deposits +3.66 pp YoY<br>2. Capital · Tier 1 leverage +0.39 pp YoY<br>3. Asset quality · allowance coverage −333.76 pp, Jun–Sep 2026 | 1. Asset quality · allowance coverage −333.76 pp, Jun–Sep 2026<br>2. Capital · Tier 1 leverage +0.39 pp YoY<br>3. Funding · net loans / deposits +3.66 pp YoY |
| **Bank of America, N.A.** | 1. Growth · gross loans +7.35% YoY<br>2. Funding · net loans / deposits +3.19 pp YoY<br>3. Capital · total risk-based capital −1.35 pp YoY | 1. Growth · gross loans +7.35% YoY<br>2. Capital · total risk-based capital −1.35 pp YoY<br>3. Funding · net loans / deposits +3.19 pp YoY |
| **Synthetic sparse data** | No observation. | No observation. |

## Suppression, grouping, and abstention

Counts below are raw rule decisions per fixture before grouping. A **qualified** comparison can be included as supporting evidence, absorbed by a divergence, consolidated with a stronger move, or fall outside the five-topic display. All fixtures have 22 methodology exclusions because the ROAE, NIM, efficiency, and standalone-quarter charge-off series are unresolved for prioritization, along with each sequential credit-divergence case that would depend on quarterly charge-offs. They remain available as facts wherever reported.

| Fixture | Qualified / below gate / withheld / unavailable | What the two lenses suppress or change |
|---|---:|---|
| **PointBank** | 34 / 64 / 22 / 0 | Both lenses consolidate three coverage crossings under Asset quality. The lead noncurrent move is Dec–Mar. The latest YoY credit divergence remains related evidence (+1.55 pp noncurrent, +0.01 pp net charge-offs). Sep 2026 loans +5.65% and deposits −2.73% QoQ form one related divergence rather than separate entries. Nonfarm occupancy components stay in the factual table. No eligible earnings lead qualified. |
| **American Riviera** | 23 / 73 / 22 / 2 | Both lenses skip latest YoY and QoQ risk-based capital comparisons across the CBLR election and preserve the filed leverage series and qualifying prior capital history. Both treat the large coverage gain as context for falling noncurrent loans. General Discovery leaves the barely qualifying portfolio move outside its first five. Credit Risk Review leaves ROAA outside its first five. |
| **Bank of Hawaii** | 7 / 91 / 22 / 0 | Both lenses qualify coverage while its QoQ noncurrent ratio change of +0.2382 pp narrowly misses the 0.25 pp gate. Evidence reports that noncurrent loans rose from $25.43M to $59.81M while the adjusted allowance stayed near $147M. FHLB advances +$345M QoQ are grouped under Funding. The all-zero brokered balance produces no funding movement. Growth, earnings, and portfolio fail their qualifying gates. |
| **Bank of America, N.A.** | 7 / 91 / 22 / 0 | Both lenses consolidate repeated capital movements. Jun–Sep gross loan growth is +2.91% and falls short of 3% QoQ, even though the dollar move is about $35.34B. No credit, earnings, or portfolio topic meets the eligible gates. There is no largest-bank override. |
| **Synthetic sparse data** | 0 / 1 / 22 / 97 | Both lenses abstain. The exact Sep 2025 and Jun 2026 slots are absent, and March is never substituted. Zero noncurrent loans and zero risk-weighted assets invalidate the corresponding ratios. The leverage denominator is unverified. The one evaluated growth miss is the Dec–Mar asset change of +1.82%, below 3%. |

## Allowance safeguard sensitivity

PointBank's starting noncurrent share of gross loans was **0.1187%** in September 2025, with **$669K** noncurrent and **$8.557M** adjusted allowance. In December it was **0.1030%**, with **$588K** noncurrent and **$8.637M** allowance. Both clear the approved **0.10%** floor. Noncurrent loans then reached **$11.041M** in March while allowance was **$8.725M**. The observed coverage moved from **1,468.88% to 79.02%** Dec–Mar, a **−1,389.85 pp** change. The September YoY coverage change was **−1,187.97 pp**. These dollar balances warrant a different reading from the raw coverage multiple. [PointBank fixture](../fixtures/3389.json)

| Scenario | PointBank | American Riviera | Bank of Hawaii | Bank of America / synthetic |
|---|---|---|---|---|
| Approved 0.10% floor, grouped | 3 coverage comparisons qualify. Noncurrent leads. | 3 qualify. Noncurrent leads. | 3 qualify. Coverage leads. | 0 / 0 |
| Raise floor to 0.15% | All 3 coverage comparisons withheld. Noncurrent still leads. | Same 3 qualify. | Same 3 qualify. | 0 / 0 |
| Raise floor to 0.25% | All 3 withheld. | Same 3 qualify. | All 3 withheld, removing its only Asset quality development. | 0 / 0 |
| Keep 0.10% and add $1M minimum noncurrent balance at both endpoints | All 3 withheld. | Same 3 qualify. | Same 3 qualify. | 0 / 0 |
| Keep 0.10% and rank coverage by magnitude when noncurrent also qualifies | Coverage becomes the lead at 69.49× threshold versus 7.49× for the noncurrent move. | Coverage becomes the lead at 10.68× versus 2.35× for the noncurrent move. | Coverage remains the lead. | No change. |

## Practitioner review

- **Coverage.** Keep the current grouping for review. Trial a **0.15% floor** as an alternative before changing the default. The $1M gate behaves the same on these fixtures but may suppress useful changes at smaller banks. A **0.25% floor** would remove the only Bank of Hawaii Asset quality development, so it deserves a broader backtest before consideration. Consider displaying the noncurrent dollar movement beside every standalone coverage lead.
- **Near misses.** At Bank of Hawaii, the +0.2382 pp noncurrent move crosses neither the noncurrent gate nor the credit-divergence requirement. Test a **0.20 pp** noncurrent gate or a separate dollar-change gate on a larger peer sample. Avoid lowering the rule solely to include this example. At American Riviera, the nonfarm share shift clears the 2 pp gate by only 0.01 pp. A higher share threshold would reduce borderline portfolio callouts and may hide useful mix drift.
- **Scale and recency.** A flat 3% quarterly loan-growth rule misses large changes at very large institutions. A separately reviewed dollar floor or peer-specific threshold might address this. Historical ranking can foreground PointBank's Sep–Dec deposit and FHLB moves even though the latest direction differs. The brief labels dated historical comparisons and shows related recent context. Review whether the latest quarter should outrank older same-topic movements on some engagements.
- **Divergence.** The rules flag the arithmetic pattern only. Quarter-end movements may reflect seasonal funding, transfers, reporting changes, or business mix. The brief provides the supporting balances for follow-up. Positive portfolio or ratio movements do not establish improvement or deterioration by themselves.

The threshold alternatives are review scenarios. The shipped settings retain the approved numbers and preserve the unresolved methodologies as table-only facts. AI generation and deployment remain outside M3.

[General Discovery screenshot](screenshots/m3-general-discovery.png) · [Credit Risk Review screenshot](screenshots/m3-credit-risk-review.png)
