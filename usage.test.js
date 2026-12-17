import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./data.js";
import { server } from "./server.js";
import { summarize, compare } from "./docs/metrics.js";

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
test("API accepts inclusive dates and rejects reversed ranges", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/usage.json?";
  const result = await fetch(
    url + "service=search&from=2026-10-09&to=2026-10-09",
  );
  const { rows } = await result.json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].cost_usd, null);
  assert.equal(rows[0].requests, 273809);
  assert.equal(
    (await fetch(url + "from=2026-10-10&to=2026-10-09")).status,
    400,
  );
});
