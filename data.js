import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(value);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
  );
}

function calendar(observed) {
  const sorted = [...observed].sort();
  const dates = [];
  const end = Date.parse(sorted.at(-1));
  // Keep gaps in the time axis even when a whole day's export is missing.
  for (let day = Date.parse(sorted[0]); day <= end; day += 86400000) {
    dates.push(new Date(day).toISOString().slice(0, 10));
  }
  return dates;
}

export function clean(input) {
  const groups = new Map();
  const issues = [];
  const names = new Set();
  const observed = new Set();

  for (const [index, raw] of input.entries()) {
    if (
      !validDate(raw?.date) ||
      typeof raw.service !== "string" ||
      !raw.service.trim() ||
      typeof raw.region !== "string" ||
      !raw.region.trim()
    ) {
      issues.push(
        `Row ${index + 1} — invalid date, service or region. Row excluded.`,
      );
      continue;
    }
    const service = raw.service.trim().toLowerCase();
    const key = [raw.date, service, raw.region].join(" · ");
    observed.add(raw.date);
    names.add(service);
    if (
      !Number.isSafeInteger(raw.requests) ||
      !Number.isSafeInteger(raw.errors) ||
      raw.requests < 0 ||
      raw.errors < 0 ||
      raw.errors > raw.requests
    ) {
      issues.push(key + " — invalid request or error count. Row excluded.");
      continue;
    }
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    if (group.some((row) => isDeepStrictEqual(row, raw))) {
      issues.push(key + " — duplicate counted once.");
    } else group.push(raw);
  }

  const rows = [];
  for (const [key, group] of groups) {
    const canonical = group.filter(
      (r) => r.service === r.service.trim().toLowerCase(),
    );
    // For a collision, trust only a unique, consistently formatted ID.
    const record =
      group.length === 1
        ? group[0]
        : canonical.length === 1
          ? canonical[0]
          : null;
    for (const r of group) {
      if (r !== record)
        issues.push(
          `${key} — excluded conflicting ${r.service} row (${r.requests.toLocaleString("en-US")} requests).`,
        );
    }
    if (!record) continue;
    const row = { ...record, service: record.service.trim().toLowerCase() };
    if (!Number.isFinite(row.cost_usd) || row.cost_usd < 0) {
      const reason =
        row.cost_usd < 0
          ? `Negative cost (${row.cost_usd} USD)`
          : "Missing or invalid cost";
      issues.push(`${key} — ${reason} excluded from cost totals.`);
      row.cost_usd = null;
    }
    if (!Number.isFinite(row.p95_ms) || row.p95_ms < 0) {
      issues.push(key + " — daily p95 latency unavailable.");
      row.p95_ms = null;
    }
    rows.push(row);
  }

  const dates = calendar(observed);
  const services = [...names].sort();
  for (const date of dates)
    for (const service of services) {
      if (!rows.some((r) => r.date === date && r.service === service))
        issues.push(`${date} · ${service} — no observation. Left as a gap.`);
    }
  return { rows, issues: issues.sort(), dates, services };
}

export function load() {
  return clean(
    JSON.parse(readFileSync(new URL("./service-usage.json", import.meta.url))),
  );
}
