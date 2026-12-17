import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clean, load } from "./data.js";
import { summarize, compare, report } from "./docs/metrics.js";

const data = load();
test("published snapshot matches the API source", () => {
  assert.deepEqual(JSON.parse(readFileSync("docs/api/usage.json")), data);
});
test("one observation per reported service-day, no guessed gateway record", () => {
  assert.equal(data.rows.length, 239);
  assert.equal(new Set(data.rows.map((r) => r.service + r.date)).size, 239);
  assert.equal(data.rows.filter((r) => r.service === "web-gateway").length, 29);
  assert.equal(
    data.rows.find(
      (r) => r.service === "payments-api" && r.date === "2026-10-19",
    ).requests,
    95398,
  );
  assert.equal(data.rows.filter((r) => r.p95_ms === null).length, 2);
  assert.equal(data.rows.filter((r) => r.cost_usd === null).length, 1);
  assert.equal(summarize(data.rows).cost, 16713.25);
});
test("rate is weighted and missing metrics stay unknown", () => {
  const stats = summarize([
    { requests: 1, errors: 1 },
    { requests: 99, errors: 0 },
  ]);
  assert.equal(stats.rate, 1);
  assert.equal(stats.peak, null);
  assert.equal(stats.cost, null);
  assert.equal(summarize([]).rate, null);
});
test("trend requires complete windows and flags search", () => {
  const rows = data.rows.filter((r) => r.service === "search");
  assert.equal(compare(rows, data.dates).delta.toFixed(2), "1.85");
  assert.equal(compare(rows.slice(0, -1), data.dates), null);
  assert.equal(compare(rows, data.dates.slice(0, 1)), null);
});

test("the overview ranks changes separately from rates and shows comparable periods", () => {
  const view = report(data, data.dates);
  const { summary, focus } = view;
  assert.equal(summary.requests, 44229319);
  assert.equal(summary.errors, 167518);
  assert.equal(summary.priced, 238);
  assert.equal(summary.measured, 237);
  assert.equal(view.expected, 240);
  assert.equal(view.observed, 239);
  assert.equal(view.compared, 7);
  assert.equal(focus.name, "search");
  assert.equal(focus.change.prior.errors, 13495);
  assert.equal(focus.change.recent.errors, 42156);
  assert.equal(focus.change.prior.start, "2026-10-17");
  assert.equal(focus.change.recent.end, "2026-10-30");
  assert.equal(view.daily[18].count, 7);
  assert.equal(view.series[1].values.at(-1).toFixed(2), "3.59");
});

test("an absent service-day is a gap, not a day with zero errors", () => {
  const gateway = report(data, data.dates, "web-gateway");
  assert.equal(gateway.series[0].values[18], null);
  assert.equal(gateway.focus, null);
  assert.equal(gateway.observed, 29);
  const empty = report(data, ["2026-10-19"], "web-gateway");
  assert.equal(empty.observed, 0);
  assert.equal(empty.summary.rate, null);
  assert.equal(empty.summary.cost, null);
  assert.equal(empty.groups[0].name, "web-gateway");
});

test("odd ranges compare equal periods ending at the last selected date", () => {
  const dates = data.dates.slice(0, 5);
  const { focus } = report(data, dates, "auth-api");
  assert.equal(focus.change.prior.start, dates[1]);
  assert.equal(focus.change.prior.end, dates[2]);
  assert.equal(focus.change.recent.start, dates[3]);
  assert.equal(focus.change.recent.end, dates[4]);
});

const sample = data.rows[0];
test("duplicate detection is independent of field order and conflict handling is independent of row order", () => {
  const copy = Object.fromEntries(Object.entries(sample).reverse());
  const conflict = {
    ...sample,
    service: sample.service.toUpperCase(),
    requests: 900000,
  };
  for (const rows of [
    [sample, copy, conflict],
    [conflict, copy, sample],
  ]) {
    const result = clean(rows);
    assert.deepEqual(result.rows, [sample]);
    assert.equal(result.issues.length, 2);
  }
  assert.deepEqual(clean([sample, { ...sample, errors: 1 }]).rows, []);
});

test("bad counts, incomplete identities and impossible dates never enter totals", () => {
  const invalid = [
    { requests: "1000" },
    { requests: -1 },
    { errors: -1 },
    { errors: 0.5 },
    { errors: sample.requests + 1 },
    { date: "2026-02-30" },
    { service: "   " },
    { region: null },
  ];
  const result = clean([
    null,
    sample,
    ...invalid.map((fields) => ({ ...sample, ...fields })),
  ]);
  assert.deepEqual(result.rows, [sample]);
  assert.equal(result.issues.length, invalid.length + 1);
});

test("null fields leave other metrics intact and zero traffic cannot produce a rate", () => {
  const { rows } = clean([
    { ...sample, requests: 0, errors: 0, cost_usd: 0, p95_ms: null },
  ]);
  assert.equal(summarize(rows).cost, 0);
  assert.equal(summarize(rows).peak, null);
  assert.equal(summarize(rows).rate, null);
  const search = report(data, ["2026-10-09"], "search");
  assert.equal(search.summary.cost, null);
  assert.equal(search.summary.requests, 273809);
  assert.equal(search.summary.peak, 248);
});

test("a completely missing day stays on the calendar and breaks the comparison", () => {
  const result = clean([sample, { ...sample, date: "2026-10-03" }]);
  assert.deepEqual(result.dates, data.dates.slice(0, 3));
  assert.equal(compare(result.rows, result.dates), null);
});

test("a high but stable rate does not outrank a smaller deteriorating service", () => {
  const input = clean(
    [
      ["steady", 10, 10],
      ["rising", 1, 3],
    ].flatMap(([service, a, b]) =>
      [a, b].map((errors, i) => ({
        ...sample,
        service,
        errors,
        requests: 1000,
        date: data.dates[i],
      })),
    ),
  );
  const view = report(input, input.dates);
  assert.equal(view.groups[0].name, "steady");
  assert.equal(view.focus.name, "rising");
  input.rows[3].errors = 1;
  assert.equal(report(input, input.dates).focus, null);
});

test("exactly 0.10 percentage points is included in the trend alert", () => {
  const result = clean(
    [2, 3].map((errors, i) => ({
      ...sample,
      date: data.dates[i],
      requests: 1000,
      errors,
    })),
  );
  assert.equal(report(result, result.dates).focus?.name, sample.service);
  result.rows[1].requests = 1001;
  assert.equal(report(result, result.dates).focus, null);
});
