import { report, comparisonDates } from "./metrics.js?v=2";
import { showChart, pct, shortDate } from "./chart.js?v=2";

const $ = (selector) => document.querySelector(selector);
const service = $("#service"),
  from = $("#from"),
  to = $("#to"),
  search = $("#search");
const number = (n) => n.toLocaleString("en-US");
const money = (n) =>
  n == null
    ? "—"
    : n.toLocaleString("en-US", { style: "currency", currency: "USD" });
let data, view, dates;

// Use text nodes for service names, regions and other data from the API.
function element(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function drilldown(name, text) {
  const button = element("button", text);
  button.onclick = () => {
    service.value = name;
    search.value = "";
    render();
    service.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  return button;
}

function reset() {
  service.value = search.value = "";
  from.value = data.dates[0];
  to.value = data.dates.at(-1);
  render();
}

function render() {
  const invalid =
    !from.value || !to.value || !from.validity.valid || !to.validity.valid;
  const reversed = from.value > to.value;
  $("#dashboard").hidden = invalid || reversed;
  $("#status").hidden = !$("#dashboard").hidden;
  if ($("#dashboard").hidden) {
    $("#status").textContent = invalid
      ? `Choose both dates between ${from.min} and ${to.max}.`
      : "The start date must be on or before the end date.";
    return;
  }
  dates = data.dates.filter((d) => d >= from.value && d <= to.value);
  view = report(data, dates, service.value);
  const { summary, expected, observed } = view;
  const unit = service.value
    ? expected === 1
      ? "day"
      : "days"
    : "service-days";
  function card(title, value, note) {
    const el = element("article", title);
    el.append(element("b", value), element("small", note));
    return el;
  }
  $("#cards").replaceChildren(
    card(
      "Requests",
      observed ? number(summary.requests) : "—",
      `${observed} of ${expected} ${unit} reported`,
    ),
    card(
      "Error rate",
      pct(summary.rate),
      observed
        ? number(summary.errors) + " failed requests"
        : "No observations",
    ),
    card(
      "Known cost",
      money(summary.cost),
      `${summary.priced} of ${expected} ${unit} priced`,
    ),
  );
  insight();
  showChart(view);
  table();
}

function periodLabel({ start, end }) {
  if (start === end) return shortDate(start);
  const last =
    start.slice(0, 7) === end.slice(0, 7)
      ? Number(end.slice(-2))
      : shortDate(end);
  return shortDate(start) + "–" + last;
}

function insight() {
  const panel = $("#insight");
  const { focus, compared, groups } = view;
  const coverage = `${compared} of ${groups.length} services compared`;
  panel.replaceChildren();
  if (focus) {
    panel.append(
      element(
        "small",
        service.value ? "Error rate trend" : "Largest error rate increase",
      ),
      element("h2", focus.name),
    );
    const periods = document.createElement("div");
    periods.className = "periods";
    for (const period of [focus.change.prior, focus.change.recent]) {
      const column = element("div", periodLabel(period));
      column.append(
        element("b", pct(period.rate)),
        element("span", number(period.errors) + " errors"),
      );
      periods.append(column);
    }
    panel.append(periods);
    if (!service.value)
      panel.append(
        element("p", coverage),
        drilldown(focus.name, "Inspect " + focus.name + " →"),
      );
  } else {
    panel.append(element("small", "Trend check"));
    const windowDates = comparisonDates(dates);
    const gap =
      service.value &&
      windowDates.find((day) => !groups[0].rows.some((r) => r.date === day));
    if (!view.observed) {
      panel.append(
        element("h2", "No observations"),
        element(
          "p",
          "Try another date range or service. Missing days are excluded from totals.",
        ),
      );
    } else if (dates.length < 2) {
      panel.append(
        element("h2", "One day selected"),
        element("p", "Select two or more days to compare error rates."),
      );
    } else if (gap) {
      panel.append(
        element("h2", "Incomplete coverage"),
        element(
          "p",
          `${service.value} has no observation on ${shortDate(gap)}. Both periods need daily data for a fair comparison.`,
        ),
      );
    } else if (!compared) {
      panel.append(
        element("h2", "No comparison available"),
        element(
          "p",
          "Both periods need daily observations and a nonzero request total.",
        ),
      );
    } else {
      const days = windowDates.length / 2;
      panel.append(
        element("h2", "No major increase"),
        element(
          "p",
          `No increase reached 0.10 percentage points between the last two ${days}-day periods.`,
        ),
        element("p", coverage),
      );
    }
  }
  if (service.value) panel.append(drilldown("", "← All services"));
}

function table() {
  const term = search.value.trim().toLowerCase();
  const body = $("tbody");
  body.replaceChildren();
  const days = dates.length;
  function metric(value, count) {
    const cell = element("td", value + (count && count < days ? "*" : ""));
    cell.title = `${count} of ${days} ${days === 1 ? "day" : "days"} reported`;
    return cell;
  }
  for (const g of view.groups) {
    if (!(g.name + " " + g.region).toLowerCase().includes(term)) continue;
    const row = body.insertRow();
    const name = document.createElement("th");
    name.scope = "row";
    name.append(drilldown(g.name, g.name));
    row.append(
      name,
      element("td", pct(g.rate)),
      element("td", g.rows.length ? number(g.errors) : "—"),
      element("td", g.rows.length ? number(g.requests) : "—"),
      metric(g.peak == null ? "—" : number(g.peak) + " ms", g.measured),
      metric(money(g.cost), g.priced),
      element("td", `${g.rows.length}/${days}`),
      element("td", g.region),
    );
  }
  if (!body.rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 8;
    cell.textContent = "No matching services. Try another service or region.";
  }
}

async function start() {
  const response = await fetch("./api/usage.json", { cache: "no-cache" });
  if (!response.ok) throw Error(response.status);
  data = await response.json();
  if (!data.dates.length || !data.services.length)
    throw Error("No usable data");
  for (const name of data.services) service.add(new Option(name, name));
  for (const input of [from, to]) {
    input.min = data.dates[0];
    input.max = data.dates.at(-1);
    input.oninput = render;
  }
  service.onchange = () => {
    search.value = "";
    render();
  };
  search.oninput = table;
  $("#reset").onclick = reset;
  $("#quality").textContent += " · " + data.issues.length;
  $("#quality").onclick = () => $("dialog").showModal();
  for (const issue of data.issues) $("ul").append(element("li", issue));
  reset();
  $(".filters").disabled = $("#quality").disabled = false;
}

start().catch((error) => {
  console.error(error);
  $("#dashboard").hidden = $("#status").hidden = true;
  $("#failure").hidden = false;
  $("#retry").onclick = () => location.reload();
});
