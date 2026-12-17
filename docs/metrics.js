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
    measured: latency.length,
    peak: latency.length ? Math.max(...latency) : null,
  };
}

export function comparisonDates(dates) {
  const days = Math.min(7, Math.floor(dates.length / 2));
  return days ? dates.slice(-2 * days) : [];
}

// Compare two complete, adjacent windows for one service.
export function compare(rows, dates) {
  const selected = comparisonDates(dates);
  if (!selected.length) return null;
  const half = selected.length / 2;
  function period(days) {
    const subset = rows.filter((r) => days.includes(r.date));
    if (new Set(subset.map((r) => r.date)).size !== days.length) return null;
    const { rate, errors } = summarize(subset);
    return rate == null
      ? null
      : { start: days[0], end: days.at(-1), rate, errors };
  }
  const prior = period(selected.slice(0, half));
  const recent = period(selected.slice(half));
  return prior && recent
    ? { prior, recent, delta: recent.rate - prior.rate }
    : null;
}

export function report(data, dates, service = "") {
  const names = service ? [service] : data.services;
  const rows = data.rows.filter(
    (r) => dates.includes(r.date) && names.includes(r.service),
  );
  const groups = names
    .map((name) => {
      const subset = rows.filter((r) => r.service === name);
      const region = data.rows.find((r) => r.service === name)?.region ?? "—";
      return {
        name,
        region,
        rows: subset,
        ...summarize(subset),
        change: compare(subset, dates),
      };
    })
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));

  const eligible = groups
    .filter((g) => g.change)
    .sort((a, b) => b.change.delta - a.change.delta);
  const leader = eligible[0];
  // Allow floating-point noise at the cutoff, e.g. 0.30 - 0.20.
  const tolerance = 100 * Number.EPSILON;
  const focus =
    leader && (service || leader.change.delta >= 0.1 - tolerance)
      ? leader
      : null;
  const daily = dates.map((date) => {
    const day = rows.filter((r) => r.date === date);
    return { date, rate: summarize(day).rate, count: day.length };
  });
  const series = [
    { name: service || "All services", values: daily.map((d) => d.rate) },
  ];
  if (!service && focus) {
    const byDate = new Map(
      focus.rows.map((r) => [r.date, summarize([r]).rate]),
    );
    series.push({
      name: focus.name,
      values: dates.map((date) => byDate.get(date) ?? null),
    });
  }
  return {
    groups,
    focus,
    compared: eligible.length,
    daily,
    series,
    summary: summarize(rows),
    observed: rows.length,
    expected: names.length * dates.length,
  };
}
