const plot = document.querySelector("#chart");
const legend = document.querySelector("#legend");
const readout = document.querySelector("#readout");
const colors = ["#087968", "#bf501b"];
const label = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
export const shortDate = (date) => label.format(new Date(date));
export const pct = (rate) => (rate == null ? "—" : rate.toFixed(2) + "%");

let current;
let index;

export function showChart(report) {
  current = report;
  index = report.daily.length - 1;
  for (const key of [
    "tabindex",
    "role",
    "aria-describedby",
    "aria-label",
    "aria-valuemin",
    "aria-valuemax",
    "aria-valuetext",
    "aria-valuenow",
  ])
    plot.removeAttribute(key);
  plot.onpointermove = plot.onpointerdown = plot.onkeydown = null;

  legend.replaceChildren();
  for (const line of report.series) {
    const name = document.createElement("span");
    name.textContent = line.name;
    name.append(document.createElement("b"));
    legend.append(name);
  }
  draw();
}

function draw() {
  const width = plot.clientWidth;
  if (!width || !current) return;
  const { series, daily, groups } = current;
  const last = daily.length - 1;
  const highest = Math.max(
    ...series.flatMap((line) => line.values).filter((v) => v != null),
  );
  if (highest === -Infinity) {
    plot.replaceChildren();
    legend.hidden = true;
    readout.textContent = "";
    plot.textContent = current.observed
      ? "No requests to calculate a rate."
      : "No observations in this date range.";
    return;
  }
  legend.hidden = false;
  const step = Math.max(0.01, Math.ceil((highest / 4) * 20) / 20);
  const x = (i) => (last ? 48 + ((width - 72) * i) / last : width / 2);
  const y = (v) => 160 - (v / step) * 37;
  let svg = "";
  for (let i = 0; i <= 4; i++) {
    const rate = step * i;
    svg += `<path stroke="#e3eae9" d="M48 ${y(rate)}H${width - 24}"/><text y="${y(rate) + 4}">${pct(rate)}</text>`;
  }
  const ticks = Math.min(daily.length, Math.max(2, Math.floor(width / 85)));
  for (let t = 0; t < ticks; t++) {
    const i = Math.round((t * last) / Math.max(1, ticks - 1));
    svg += `<text x="${x(i)}" y="184" text-anchor="middle">${shortDate(daily[i].date)}</text>`;
  }
  svg +=
    '<path id="marker" d="M0 5V160" stroke="#698885" stroke-dasharray="3 3"/>';
  series.forEach(({ values }, line) => {
    let path = "";
    values.forEach((v, i) => {
      if (v == null) return;
      path += (values[i - 1] == null ? "M" : "L") + x(i) + " " + y(v);
      svg += `<circle fill="${colors[line]}" cx="${x(i)}" cy="${y(v)}" r="2.6"/>`;
    });
    svg += `<path d="${path}" fill="none" stroke="${colors[line]}" stroke-width="2.4" stroke-dasharray="${line ? "6 3" : "none"}" stroke-linejoin="round"/>`;
  });
  plot.innerHTML = `<svg aria-hidden="true" font-size="11" fill="#52656b">${svg}</svg>`;
  const coverage = (day) =>
    groups.length > 1 ? ` · ${day.count}/${groups.length} services` : "";
  if (!last) {
    readout.textContent = shortDate(daily[0].date) + coverage(daily[0]);
    legend.querySelector("b").textContent = " " + pct(daily[0].rate);
    return;
  }
  plot.setAttribute("aria-label", "Daily error rate by date");
  plot.setAttribute("aria-describedby", "hint");
  plot.tabIndex = 0;
  plot.setAttribute("role", "slider");
  plot.setAttribute("aria-valuemin", 1);
  plot.setAttribute("aria-valuemax", daily.length);
  function select(i) {
    index = Math.max(0, Math.min(last, i));
    const day = daily[index];
    readout.textContent = shortDate(day.date) + coverage(day);
    plot
      .querySelector("#marker")
      .setAttribute("transform", `translate(${x(index)} 0)`);
    const values = series.map((line, n) => {
      const rate = pct(line.values[index]);
      legend.children[n].querySelector("b").textContent = " " + rate;
      return line.name + " " + (rate === "—" ? "unavailable" : rate);
    });
    plot.setAttribute("aria-valuenow", index + 1);
    plot.setAttribute(
      "aria-valuetext",
      [readout.textContent, ...values].join(", "),
    );
  }
  select(index);
  plot.onpointerdown = plot.onpointermove = (event) => {
    const fraction =
      (event.clientX - plot.getBoundingClientRect().left - 48) / (width - 72);
    const next = Math.round(fraction * last);
    if (next !== index) select(next);
  };
  plot.onkeydown = (event) => {
    const keys = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      ArrowDown: index - 1,
      Home: 0,
      End: last,
    };
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      select(keys[event.key]);
    }
  };
}
new ResizeObserver(draw).observe(plot);
