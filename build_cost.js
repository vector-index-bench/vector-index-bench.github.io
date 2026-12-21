// Adapted from the build-cost charts in vector-index-bench.github.io PR #1.
export function duration(seconds) {
  if (seconds < 90) return Number(seconds.toPrecision(3)) + " s";
  if (seconds < 5400) return Number((seconds / 60).toFixed(1)) + " min";
  return Number((seconds / 3600).toFixed(2)) + " h";
}

export function highlightPicker(rows, gpu, palette) {
  const picker = document.createElement("details");
  picker.className = "build-highlights";
  picker.open = !matchMedia("(max-width: 900px)").matches;
  picker.innerHTML = `<summary class="dataset-heading"><strong>Highlights</strong></summary>
    <p>Highlight up to ${palette.length} algorithms in the first two charts.</p>`;
  const defaults = gpu ? ["cuvs-cagra", "faiss-gpu-ivf", "ggnn"] : ["deg-qg", "lorann", "hnswlib"];
  const colors = new Map();
  const inputs = rows.map(({algorithm}) => {
    const row = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = algorithm;
    const i = defaults.indexOf(algorithm);
    if (i !== -1) colors.set(algorithm, palette[i]);
    row.append(input, algorithm);
    picker.append(row);
    return input;
  });
  function sync() {
    for (const input of inputs) {
      input.checked = colors.has(input.value);
      input.style.accentColor = colors.get(input.value) ?? "";
      input.disabled = !input.checked && colors.size >= palette.length;
    }
    picker.value = new Map(colors);
  }
  picker.addEventListener("input", ({target}) => {
    if (target.checked) {
      const used = new Set(colors.values());
      colors.set(target.value, palette.find(c => !used.has(c)));
    } else colors.delete(target.value);
    sync();
  });
  sync();
  return picker;
}

function empty(message) {
  const p = document.createElement("p");
  p.textContent = message;
  return p;
}

const ink = "#253746";
const muted = "#93a7b3";
const compact = n => Number(n.toPrecision(3)).toLocaleString("en-US", {notation: "compact", maximumSignificantDigits: 3});
const decade = n => Math.abs(Math.log10(n) - Math.round(Math.log10(n))) < 1e-6 ? compact(n) : "";

export function buildSweep(Plot, d3, byAlgorithm, reported, highlights, width) {
  const cost = group => d3.min(group, d => d.qps_at_target == null ? Infinity : d.build_time);
  const groups = Array.from(byAlgorithm.values()).sort((a, b) => cost(a) - cost(b));
  const order = groups.map(g => g[0].algorithm);
  const builds = groups.flat();
  if (!builds.length) return empty("No builds are available for this selection.");
  const color = d => highlights.get(d.algorithm) ?? muted;
  const chart = Plot.plot({
    width, height: 25 * order.length + 58,
    marginLeft: width < 500 ? 113 : 136, marginRight: 20, marginBottom: 44,
    style: {fontSize: width < 500 ? "11px" : "13px"},
    x: {type: "log", grid: true, label: "Build time (seconds) →", tickFormat: decade, nice: true},
    y: {domain: order, label: null, tickSize: 0, tickPadding: 12},
    marks: [
      Plot.ruleY(order, {y: d => d, stroke: "#e5ebef"}),
      Plot.dot(builds, {
        x: "build_time", y: "algorithm", r: 4,
        fill: d => d.qps_at_target == null ? "white" : color(d),
        stroke: color, strokeWidth: 1.3,
        title: d => [d.algorithm, duration(d.build_time), d.qps_at_target == null
          ? "Below target · best recall " + d.best_recall.toFixed(4)
          : compact(d.qps_at_target) + " QPS"].join("\n")
      }),
      Plot.tickX(reported, {
        x: "build_time", y: "algorithm", stroke: ink, strokeWidth: 2, inset: 3
      })
    ]
  });

  // One dot mark, in build order. Keep the ticks clear of pointer events.
  chart.querySelectorAll('g[aria-label="tick"]').forEach(mark => mark.style.pointerEvents = "none");
  const points = chart.querySelectorAll('g[aria-label="dot"] circle');
  let active;
  function select(index) {
    const point = points[index];
    if (active) {
      active.setAttribute("aria-pressed", "false");
      active.setAttribute("tabindex", "-1");
    }
    active = point;
    point.setAttribute("aria-pressed", "true");
    point.setAttribute("tabindex", "0");
    chart.value = builds[index];
    chart.dispatchEvent(new Event("input", {bubbles: true}));
  }
  points.forEach((point, i) => {
    point.setAttribute("role", "button");
    point.setAttribute("tabindex", "-1");
    point.setAttribute("aria-label", point.textContent);
    point.onclick = () => select(i);
    point.onkeydown = event => {
      const step = {ArrowLeft: -1, ArrowRight: 1, Enter: 0, " ": 0}[event.key];
      if (step === undefined) return;
      event.preventDefault();
      select((i + step + points.length) % points.length);
      active.focus();
    };
  });
  const fastest = d3.greatest(reported, d => d.qps_at_target);
  if (points.length) select(fastest ? builds.indexOf(fastest) : 0);
  return chart;
}

export function queryCost(Plot, d3, reported, n, highlights, width) {
  if (!reported.length) return empty("No build meets the current recall target.");
  const rows = reported.map(d => ({...d, queries: d.build_time * d.qps_at_target}))
    .sort((a, b) => a.queries - b.queries);
  const color = d => highlights.get(d.algorithm) ?? muted;
  const start = d3.min(rows, d => d.queries) / 2;
  return Plot.plot({
    width, height: rows.length * 24 + 58,
    marginLeft: width < 500 ? 113 : 136, marginRight: 54, marginBottom: 44,
    style: {fontSize: width < 500 ? "11px" : "13px"},
    x: {type: "log", grid: true, label: "Equivalent number of queries →", tickFormat: decade, nice: true},
    y: {domain: rows.map(d => d.algorithm), label: null, tickSize: 0, tickPadding: 12},
    marks: [
      n ? Plot.ruleX([n], {stroke: ink, strokeDasharray: "4 3"}) : null,
      Plot.ruleY(rows, {y: "algorithm", x1: start, x2: "queries", stroke: color, strokeWidth: 5, strokeOpacity: 0.65}),
      Plot.dot(rows, {x: "queries", y: "algorithm", r: 4, fill: color}),
      Plot.text(rows, {x: "queries", y: "algorithm", text: d => compact(d.queries), textAnchor: "start", dx: 9}),
      Plot.tip(rows, Plot.pointerY({
        x: "queries", y: "algorithm",
        title: d => d.algorithm + "\n" + compact(d.build_time) + " s × " + compact(d.qps_at_target)
          + " QPS\n" + Math.round(d.queries).toLocaleString("en-US") + " queries"
      }))
    ].filter(Boolean)
  });
}

export function costMatrix(d3, builds, sizes, mode) {
  const values = d3.rollup(builds.filter(d => d.qps_at_target != null),
    group => d3.min(group, d => d.build_time), d => d.algorithm, d => d.dataset);
  if (!values.size) return empty("No qualifying measurements at this recall target.");
  const datasets = Array.from(new Set(builds.map(d => d.dataset))).sort((a,b) =>
    (sizes.get(a) ?? Infinity) - (sizes.get(b) ?? Infinity) || a.localeCompare(b));
  const minima = new Map(datasets.map(name => [name, d3.min(values.values(), row => row.get(name))]));
  const median = row => d3.median(row, ([name, value]) => value / minima.get(name));
  const ordered = Array.from(values).sort((a,b) => median(a[1]) - median(b[1]));
  const relative = mode === "ratio";
  const numbers = ordered.flatMap(([,row]) => Array.from(row, ([name, v]) => relative ? v / minima.get(name) : v));
  const ramp = d3.scaleLog().domain(d3.extent(numbers)).range([0.06, 0.94]);
  const scroll = document.createElement("div");
  scroll.className = "build-matrix";
  const table = document.createElement("table");
  table.setAttribute("aria-label", "Shortest build times");
  scroll.append(table);
  function heading(row, text, scope) {
    const th = document.createElement("th");
    th.scope = scope;
    th.textContent = text;
    row.append(th);
    return th;
  }
  const header = table.createTHead().insertRow();
  heading(header, "Algorithm", "col");
  for (const name of datasets) {
    const th = heading(header, name.replace(/-\d+-(cosine|normalized|euclidean|ip|hamming)/, ""), "col");
    th.title = name;
  }
  const body = table.createTBody();
  for (const [algorithm, row] of ordered) {
    const tr = body.insertRow();
    heading(tr, algorithm, "row");
    for (const name of datasets) {
      const td = tr.insertCell();
      const value = row.get(name);
      if (value == null) {
        td.textContent = "–";
        td.title = algorithm + " · " + name + "\nNo qualifying measurement";
        continue;
      }
      const ratio = value / minima.get(name);
      const shade = ramp(relative ? ratio : value);
      const absolute = duration(value);
      const multiple = Number(ratio.toPrecision(3)) + "×";
      td.textContent = relative ? multiple : absolute;
      td.title = algorithm + " · " + name + "\n" + absolute + " · " + multiple + " the minimum";
      td.style.backgroundColor = d3.interpolateBlues(shade);
      td.style.color = shade > 0.62 ? "white" : "#10232b";
    }
  }
  return scroll;
}
