export function summarize(rows) {
  let requests = 0,
    errors = 0,
    cents = 0,
    priced = 0;
  const latency = [];
  for (const row of rows) {
    requests += row.requests;
    errors += row.errors;
    if (row.cost_usd != null) {
      cents += Math.round(row.cost_usd * 100);
      priced++;
    }
    if (row.p95_ms != null) latency.push(row.p95_ms);
  }
  return {
    requests,
    errors,
    rate: requests ? (errors * 100) / requests : null,
    cost: priced ? cents / 100 : null,
    priced,
    peak: latency.length ? Math.max(...latency) : null,
  };
}

export function compare(rows, dates) {
  const days = Math.min(7, Math.floor(dates.length / 2));
  if (!days) return null;
  function window(end) {
    const selected = dates.slice(end - days, end);
    const subset = rows.filter((r) => selected.includes(r.date));
    if (new Set(subset.map((r) => r.date)).size !== days) return null;
    return summarize(subset).rate;
  }
  const recent = window(dates.length);
  const prior = window(dates.length - days);
  return recent == null || prior == null
    ? null
    : { recent, prior, days, delta: recent - prior };
}
