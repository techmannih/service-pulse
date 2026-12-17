# Service Pulse

[Open the dashboard](https://techmannih.github.io/service-pulse/)

Start with **search**. Its error rate rose from 0.84% on October 17–23 to 2.70% on October 24–30. Failed requests rose from 13,495 to 42,156 even as traffic fell. Select **Inspect search** to see when the change began. The all-service rate for the full month is 0.38%.

## Run locally

With Node.js 22+ and npm, run `npm start` from the repository root and open http://127.0.0.1:3000. There are no external dependencies or keys. Run `npm test` for the data, trend, snapshot and HTTP checks.

The Node server reads the [supplied dataset](https://hiring.id8devhub.com/datasets/service-usage.json) on startup. Try [a filtered API request](http://127.0.0.1:3000/api/usage.json?service=search&from=2026-10-24&to=2026-10-30). Optional `service`, `from` and `to` filters narrow the rows. Dates are inclusive. Unknown filters, repeated parameters, empty values and invalid ranges return HTTP 400. The lists of dates, services and issues always cover the full dataset.

The page fetches the small dataset once and filters locally. Search narrows the table only. GitHub Pages serves the same UI and a static copy of the unfiltered API response from docs/. Run `npm run build` after changing the data or cleanup logic to refresh that copy. Only the local Node API handles query parameters.

## Reading the numbers

- Error rate is total errors divided by total requests. Each request has equal weight. The chart uses the same calculation per day.
- The callout compares the latest seven selected days with the preceding seven. Shorter ranges use two equal windows ending on the last day, dropping the earliest day if needed. A service needs observations on every day in both windows and traffic in each window. For the full date range, seven of eight services qualify because web-gateway lacks October 19 data. The overview highlights the largest increase of at least 0.10 percentage points, a heuristic that can be tuned. Changes use unrounded rates.
- Known cost sums valid amounts in cents. Peak daily p95 is the highest observed daily p95. Computing a true period p95 would require a latency distribution.

## Data decisions

The file contains 241 rows. The dashboard uses 239 observations across eight services, each with one region in this file. **Data notes** lists the exceptions.

- Counted the identical October 12 payments-api record once.
- On October 19, Payments-API collides with an existing lowercase payments-api record in the same region. Kept the consistently named lowercase record and excluded the conflicting 588,035 requests. Web-gateway is missing that day. The volume looks plausible for it, but the source gives no reliable mapping. The chart leaves a gap.
- Treated the negative October 9 search cost as unknown pending confirmation of whether it was a credit. Other fields still count. Cost covers 238 of 240 expected service-days.
- Left missing latency unknown for media-resize on October 5 and auth-api on October 15.

## Verification

Run `npm test` with no setup. The tests cover the published snapshot, data cleanup, weighted rates, trend comparisons, filter errors, and HTTP responses. To check the UI by hand, try these cases.

| Selection | Expected result |
| --- | --- |
| All services, October 1–30 | 44,229,319 requests, 167,518 errors, $16,713.25 known cost |
| Search, October 9 | 273,809 requests, cost unavailable |
| Web-gateway, October 19 | No observations, no invented zeroes |
| All services, October 19 | Chart reports 7/8 services |
| Start after end | An explanation replaces the previous results |

The chart supports a pointer, touch and keyboard arrows. **Home** and **End** jump to the first and last date. An asterisk in the table indicates incomplete latency or cost coverage.

## Next improvement

With more time, I would validate records against stable service IDs at ingestion so conflicting names can be resolved before they affect totals.
