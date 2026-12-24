# M3.1 ranking review

The five-fixture review compared M3 commit `64361cb` with M3.1 using `npm run --silent signals:review`. All **600 rule decisions** matched, including the calculations, threshold checks, and evidence IDs. The topic order for both engagement types also matched. Four displayed topic leads changed across two banks.

## Ranking rule

Both engagements keep their configured topic order. Within a topic, the engine first considers qualified comparisons ending at the latest reporting date. Current QoQ and YoY comparisons share that tier. A current divergence represents any overlapping standalone movement. A current QoQ reversal takes precedence over the opposite annual move on the same series. Threshold multiple and stable metric ID still choose among the remaining candidates. When a topic has no eligible current comparison, the strongest eligible historical movement leads.

A persistent change can lead via YoY after quarterly changes settle below the gate. Consecutive qualifying QoQ changes stay together in supporting evidence, including reversals. Each topic keeps one observation. Same-period divergence grouping, allowance coverage treatment, the **0.10%** noncurrent denominator safeguard, methodology exclusions, and abstention rules carry forward.

## Before and after across both engagements

The topic orders below apply to both revisions. The lead changes are listed separately by rank. YoY compares September 2025 with September 2026.

| Fixture | General Discovery topic order | Credit Risk Review topic order |
|---|---|---|
| PointBank | Growth → Funding → Capital → Asset quality → Portfolio | Asset quality → Portfolio → Growth → Capital → Funding |
| American Riviera Bank | Growth → Funding → Earnings → Capital → Asset quality | Asset quality → Portfolio → Growth → Capital → Funding |
| Bank of Hawaii | Funding → Capital → Asset quality | Asset quality → Capital → Funding |
| Bank of America, N.A. | Growth → Funding → Capital | Growth → Capital → Funding |
| Synthetic sparse data | Abstains | Abstains |

| Fixture and topic | General / Credit rank | M3 lead | M3.1 lead |
|---|---:|---|---|
| PointBank growth | 1 / 3 | Deposits **+9.79%**, Sep–Dec 2025 | Gross loans **+5.65%** and deposits **−2.73%** QoQ, Jun–Sep 2026 |
| PointBank funding | 2 / 5 | FHLB advances **−$95.00M**, Sep–Dec 2025 | FHLB advances **+$52.00M YoY to $147.00M**, with **+$44.00M QoQ** supporting |
| PointBank asset quality | 4 / 1 | Noncurrent loans ratio **+1.87 pp**, Dec 2025–Mar 2026 | Noncurrent loans ratio **+1.55 pp** and net charge-offs ratio **+0.01 pp** YoY |
| American Riviera capital | 4 / 4 | Tier 1 leverage **+0.60 pp**, Dec 2025–Mar 2026 | Tier 1 leverage **+0.44 pp** YoY |

All other leads match the [M3 baseline table](SIGNAL_VALIDATION.md#ranked-observations). The five-topic cap still leaves American Riviera portfolio outside General Discovery and ROAA outside Credit Risk Review. The September CBLR election still makes the current total risk-based capital comparison inapplicable.

PointBank's historical deposit surge, FHLB reduction to zero, and Dec–Mar noncurrent increase remain in the same topic evidence. The Funding group retains the three consecutive qualifying FHLB increases through September, including the rise to $147M. Coverage movements remain supporting context. Bank of Hawaii still leads with allowance coverage in its Asset quality topic because its noncurrent ratio move falls below the approved threshold.

[PointBank General Discovery screenshot](screenshots/m31-general-discovery.png) · [PointBank Credit Risk Review screenshot](screenshots/m31-credit-risk-review.png)
