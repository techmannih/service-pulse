import { readFileSync } from "node:fs";

export function clean(input) {
  const groups = new Map();
  const issues = [];
  for (const raw of input) {
    const service = raw.service.trim().toLowerCase();
    const key = [raw.date, service, raw.region].join("/");
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    if (group.some((row) => JSON.stringify(row) === JSON.stringify(raw))) {
      issues.push(key + " — exact duplicate removed");
    } else group.push(raw);
  }

  const rows = [];
  for (const [key, group] of groups) {
    const canonical = group.filter(
      (r) => r.service === r.service.trim().toLowerCase(),
    );
    const record =
      group.length === 1
        ? group[0]
        : canonical.length === 1
          ? canonical[0]
          : null;
    for (const r of group) {
      if (r !== record)
        issues.push(
          key +
            " — excluded conflicting " +
            r.service +
            " row (" +
            r.requests +
            " requests)",
        );
    }
    if (!record) continue;
    const row = { ...record, service: record.service.trim().toLowerCase() };
    for (const field of ["cost_usd", "p95_ms"]) {
      if (!Number.isFinite(row[field]) || row[field] < 0) {
        issues.push(
          key + " — " + field + " unavailable (" + record[field] + ")",
        );
        row[field] = null;
      }
    }
    rows.push(row);
  }
  const dates = [...new Set(input.map((r) => r.date))].sort();
  const services = [...new Set(rows.map((r) => r.service))].sort();
  for (const date of dates)
    for (const service of services) {
      if (!rows.some((r) => r.date === date && r.service === service))
        issues.push(date + "/" + service + " — no observation");
    }
  return { rows, issues, dates, services };
}

export function load() {
  return clean(
    JSON.parse(readFileSync(new URL("./service-usage.json", import.meta.url))),
  );
}
