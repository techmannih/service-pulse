import { summarize, compare } from "./metrics.js";

const $ = (selector) => document.querySelector(selector);
const service = $("#service"),
  from = $("#from"),
  to = $("#to");
const number = (n) => n.toLocaleString("en-US");
const pct = (n) => (n == null ? "—" : n.toFixed(2) + "%");
const money = (n) =>
  n == null
    ? "—"
    : n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const label = (date) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
let data, groups, series, days;

function reset() {
  service.value = $("#search").value = "";
  from.value = data.dates[0];
  to.value = data.dates.at(-1);
  render();
}

function render() {
  days = data.dates.filter((d) => d >= from.value && d <= to.value);
  const valid =
    days.length &&
    from.validity.valid &&
    to.validity.valid &&
    from.value &&
    to.value;
  $("#dashboard").hidden = !valid;
  $("#status").hidden = !!valid;
  if (!valid) {
    $("#status").textContent =
      "Choose a valid range within " +
      label(from.min) +
      " – " +
      label(to.max) +
      ", 2026.";
    return;
  }
  const rows = data.rows.filter(
    (r) =>
      days.includes(r.date) && (!service.value || service.value === r.service),
  );
  const names = service.value ? [service.value] : data.services;
  groups = names
    .map((name) => {
      const subset = rows.filter((r) => r.service === name);
      return {
        name,
        region: data.rows.find((r) => r.service === name).region,
        rows: subset,
        ...summarize(subset),
        change: compare(subset, days),
      };
    })
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));

  const s = summarize(rows);
  const expected = names.length * days.length;
  const card = (title, value, note) =>
    `<article>${title}<b>${value}</b><small>${note}</small></article>`;
  $("#cards").innerHTML =
    card(
      "Requests",
      rows.length ? number(s.requests) : "—",
      `${rows.length} of ${expected} service-days`,
    ) +
    card(
      "Error rate",
      pct(s.rate),
      rows.length ? number(s.errors) + " failed requests" : "No observations",
    ) +
    card(
      "Known cost",
      money(s.cost),
      `${s.priced} of ${expected} service-days priced`,
    );

  const focus = groups
    .filter((g) => g.change)
    .sort((a, b) => b.change.delta - a.change.delta)[0];
  const c = focus?.change;
  const highlight = c && (service.value || c.delta >= 0.1);
  const panel = $("#insight");
  if (highlight) {
    panel.innerHTML = `<small>${service.value ? "Service trend" : "Largest error rate increase"}</small>
      <h2>${focus.name}<br>${pct(c.prior)} → ${pct(c.recent)}</h2>
      <p>${c.delta >= 0 ? "+" : ""}${c.delta.toFixed(2)} percentage points over the last ${c.days} day${c.days > 1 ? "s" : ""} compared with the previous ${c.days}.</p>
      <button data-service="${service.value ? "" : focus.name}">${service.value ? "All services" : "Inspect " + focus.name} →</button>`;
  } else {
    panel.innerHTML = c
      ? "<small>Trend check</small><h2>No major increase</h2><p>No service with complete coverage rose by 0.10 percentage points or more across the last two equal windows of " +
        c.days +
        " day(s).</p>"
      : "<small>Trend check</small><h2>Insufficient history</h2><p>Select at least two consecutive days with observations to compare error rates.</p>";
  }
  series = [{ name: service.value || "All services", color: "#087968", rows }];
  if (highlight && !service.value)
    series.push({ name: focus.name, color: "#d8622a", rows: focus.rows });
  for (const line of series)
    line.values = days.map(
      (d) => summarize(line.rows.filter((r) => r.date === d)).rate,
    );
  $("#legend").innerHTML = series
    .map((l) => `<span style="--color:${l.color}">${l.name}</span>`)
    .join("");
  chart();
  table();
}

function table() {
  const term = $("#search").value.trim().toLowerCase();
  $("tbody").innerHTML =
    groups
      .filter((g) => (g.name + " " + g.region).includes(term))
      .map(
        (g) =>
          `<tr><td><button data-service="${g.name}">${g.name}</button></td><td>${g.region}</td>
    <td>${g.rows.length}/${days.length}</td><td>${g.rows.length ? number(g.requests) : "—"}</td>
    <td>${g.rows.length ? number(g.errors) : "—"}</td><td><b>${pct(g.rate)}</b></td>
    <td>${g.peak == null ? "—" : number(g.peak) + " ms"}</td>
    <td>${money(g.cost)}${g.priced < days.length ? "*" : ""}</td></tr>`,
      )
      .join("") || '<tr><td colspan="8">No matching services</td></tr>';
}

function chart() {
  const box = $("#chart");
  const width = box.clientWidth;
  if (!width || !series) return;
  const max = Math.max(
    0.04,
    Math.ceil(Math.max(...series.flatMap((l) => l.values)) * 10) / 10,
  );
  const x = (i) =>
    days.length === 1 ? width / 2 : 49 + ((width - 73) * i) / (days.length - 1);
  const y = (rate) => 160 - (rate / max) * 148;
  let svg = "";
  for (let i = 0; i <= 4; i++) {
    const rate = (max * i) / 4;
    svg += `<path stroke="#e3eae9" d="M49 ${y(rate)}H${width - 24}"/><text x="0" y="${y(rate) + 4}">${pct(rate)}</text>`;
  }
  const ticks = Math.min(days.length, Math.max(2, Math.floor(width / 85)));
  for (let t = 0; t < ticks; t++) {
    const i = Math.round((t * (days.length - 1)) / Math.max(1, ticks - 1));
    svg += `<text x="${x(i)}" y="184" text-anchor="middle">${label(days[i])}</text>`;
  }
  for (const { values, color } of series) {
    let path = "";
    values.forEach((v, i) => {
      if (v == null) return;
      path += (values[i - 1] == null ? "M" : "L") + x(i) + " " + y(v);
      svg += `<circle fill="${color}" cx="${x(i)}" cy="${y(v)}" r="2.6"/>`;
    });
    svg += `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
  }
  box.innerHTML = `<svg role="img" aria-label="Daily error rates" font-size="11" fill="#65777d">${svg}</svg>`;
  const tip = $("output");
  tip.hidden = true;
  box.onpointermove = (e) => {
    const pos =
      (e.clientX - box.getBoundingClientRect().left - 49) / (width - 73);
    const i = Math.round(Math.min(1, Math.max(0, pos)) * (days.length - 1));
    tip.textContent = [
      label(days[i]),
      ...series.map((l) => l.name + " " + pct(l.values[i])),
    ].join(" · ");
    tip.hidden = false;
  };
  box.onpointerleave = () => (tip.hidden = true);
}

try {
  const response = await fetch("./api/usage.json");
  if (!response.ok) throw Error(response.status);
  data = await response.json();
  for (const name of data.services) service.add(new Option(name, name));
  for (const input of [from, to]) {
    input.min = data.dates[0];
    input.max = data.dates.at(-1);
    input.onchange = render;
  }
  service.onchange = () => {
    $("#search").value = "";
    render();
  };
  $("#search").oninput = table;
  $("#reset").onclick = reset;
  $("#quality").textContent += " · " + data.issues.length;
  $("#quality").onclick = () => $("dialog").showModal();
  for (const issue of data.issues.sort()) {
    const item = document.createElement("li");
    item.textContent = issue;
    $("ul").append(item);
  }
  document.onclick = (e) => {
    if (e.target.hasAttribute("data-service")) {
      service.value = e.target.dataset.service;
      service.onchange();
      window.scrollTo(0, 0);
    }
  };
  reset();
  new ResizeObserver(chart).observe($("#chart"));
} catch (error) {
  console.error(error);
  $("#status").hidden = false;
  $("#status").textContent = "Unable to load usage data. Refresh to retry.";
}
