// The selector also serves as the key for the numbered spokes and heatmap columns.
const label = name => name.replace(/-\d+-(cosine|normalized|euclidean|ip)$/, "");
const distribution = row => row.type.startsWith("out-") ? "out" : "in";

export function datasetPicker(catalog) {
  const box = document.createElement("details");
  box.className = "dataset-picker";
  box.open = !matchMedia("(max-width: 900px)").matches;
  box.innerHTML = `
    <summary class="dataset-heading"><strong>Datasets</strong><span aria-live="polite"></span></summary>
    <div class="dataset-list"></div>`;
  const list = box.querySelector(".dataset-list");
  const groups = [];
  for (const [type, name] of [["in", "In-distribution"], ["out", "Out-of-distribution"]]) {
    const datasets = catalog.filter(d => distribution(d) === type);
    if (!datasets.length) continue;

    const heading = document.createElement("label");
    heading.className = "dataset-group " + type;
    heading.innerHTML = '<input type="checkbox"><span aria-hidden="true"></span>';
    const [toggle, count] = heading.children;
    toggle.setAttribute("aria-label", `All ${name.toLowerCase()} datasets`);
    toggle.after(name);
    list.append(heading);

    const members = datasets.map(d => {
      const row = document.createElement("label");
      row.className = "dataset-option " + type;
      row.title = d.dataset;
      row.innerHTML = '<input type="checkbox" checked><span aria-hidden="true"></span>';
      row.append(label(d.dataset));
      const input = row.firstElementChild;
      input.value = d.dataset;
      list.append(row);
      return input;
    });
    toggle.oninput = () => {
      for (const input of members) input.checked = toggle.checked;
    };
    groups.push({toggle, count, members});
  }
  const inputs = groups.flatMap(group => group.members);
  function sync() {
    for (const {toggle, count, members} of groups) {
      const n = members.filter(input => input.checked).length;
      toggle.checked = n === members.length;
      toggle.indeterminate = n > 0 && !toggle.checked;
      count.textContent = n + " / " + members.length;
    }
    box.value = inputs.filter(input => input.checked).map(input => input.value);
    box.querySelector(".dataset-heading span").textContent = box.value.length + " / " + inputs.length;
    let number = 0;
    for (const input of inputs) input.nextElementSibling.textContent = input.checked ? ++number : "";
  }
  box.addEventListener("input", sync);
  sync();
  return box;
}

const scales = {
  "Cube root": {map: Math.cbrt, rings: [0.01, 0.1, 0.4, 1]},
  "Square root": {map: Math.sqrt, rings: [0.04, 0.16, 0.36, 0.64, 1]},
  "Linear": {map: x => x, rings: [0.25, 0.5, 0.75, 1]}
};
const percent = value => Number((100 * value).toPrecision(3)) + "%";
const throughput = qps => qps.toLocaleString("en-US", {maximumFractionDigits: qps < 10 ? 2 : 0}) + " QPS";
const status = d => d.max_recall == null ? "No run" : "Below recall";
const reading = d => d.qps == null ? status(d) : percent(d.ratio) + " · " + throughput(d.qps);
const tagsOf = row => row.tags?.match(/\S+/g) ?? [];

function tagFilter(catalog, onChange) {
  const box = document.createElement("details");
  box.className = "tag-filter";
  box.open = !matchMedia("(max-width: 900px)").matches;
  box.innerHTML = `
    <summary class="dataset-heading"><strong>Algorithm tags</strong><span aria-live="polite"></span></summary>
    <label class="tag-option"><input type="checkbox" checked>All tags</label>
    <div class="tag-options"></div>`;
  const total = box.querySelector("summary span");
  const all = box.querySelector("input");
  const options = box.querySelector(".tag-options");
  const tags = new Set(Array.from(catalog).flatMap(tagsOf));
  const inputs = [...tags].sort().map(tag => {
    const row = document.createElement("label");
    row.className = "tag-option";
    row.innerHTML = '<input type="checkbox" checked><span></span>';
    const [input, badge] = row.children;
    input.value = tag;
    badge.dataset.tag = tag;
    badge.textContent = tag;
    options.append(row);
    return input;
  });
  box.onchange = event => {
    if (event.target === all) {
      for (const input of inputs) input.checked = all.checked;
    }
    all.checked = inputs.every(input => input.checked);
    all.indeterminate = !all.checked && inputs.some(input => input.checked);
    onChange();
  };
  function apply(groups) {
    const hidden = new Set(inputs.filter(input => !input.checked).map(input => input.value));
    const visible = groups.filter(group => !tagsOf(group[0]).some(tag => hidden.has(tag)));
    total.textContent = visible.length + " / " + groups.length;
    return visible;
  }
  return {box, apply};
}

export function createOverview(d3, tagCatalog) {
  const element = document.createElement("div");
  element.className = "benchmark";
  element.innerHTML = `
    <div class="comparison-bar">
      <div class="comparison-options">
        <div class="comparison-view" role="group" aria-label="Chart type">
          <button type="button" aria-pressed="true">Radars</button>
          <button type="button" aria-pressed="false">Heatmap</button>
        </div>
        <label>Scale <select class="scale-choice"></select></label>
        <span class="comparison-scale"></span>
        <div class="comparison-key"><span><b>×</b> Below recall</span><span><b>□</b> No run</span></div>
      </div>
      <div class="comparison-detail">
        <label>Highlight <select class="dataset-choice"></select></label>
        <span class="dataset-best"></span>
      </div>
    </div>
    <div class="comparison-body"></div>
    <div class="benchmark-tip" role="tooltip" hidden></div>`;
  const scale = element.querySelector(".scale-choice");
  const choice = element.querySelector(".dataset-choice");
  const buttons = element.querySelectorAll(".comparison-view button");
  const body = d3.select(element).select(".comparison-body");
  const tip = element.querySelector(".benchmark-tip");
  const best = element.querySelector(".dataset-best");
  const legend = element.querySelector(".comparison-scale");
  // Keep each device's tag selections while sharing the chart controls.
  const filters = new Map([false, true].map(gpu => [
    gpu, tagFilter(tagCatalog.filter(d => d.gpu === gpu), draw)
  ]));
  for (const name of Object.keys(scales)) scale.add(new Option(name));
  let matrix = false, gpu = false;
  let allGroups = [], groups = [], axes = [], pinned, active;
  let marks, captions;

  function highlight(i) {
    if (i === active) return;
    if (active != null) marks[active].classed("inspected", false);
    active = i;
    marks[i].classed("inspected", true);
    choice.selectedIndex = i;
    const winner = allGroups.find(g => g[i].ratio === 1);
    best.textContent = winner ? `Fastest ${gpu ? "GPU" : "CPU"}  ·  ${winner[i].algorithm}  ·  ${throughput(winner[i].qps)}` : "No qualifying result";
    if (!matrix) captions.text(group => group[i].qps == null ? status(group[i]) : throughput(group[i].qps));
  }

  function inspect(event, d) {
    highlight(d.index);
    if (event.type === "click") pinned = d.dataset;
    const details = d.qps != null ? d.params : d.max_recall == null ? "" : "Best recall " + percent(d.max_recall);
    tip.textContent = [d.algorithm + " · " + d.dataset, reading(d), details].filter(Boolean).join("\n");
    tip.hidden = false;
    const {width, height} = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(event.clientX + 14, innerWidth - width - 8)) + "px";
    tip.style.top = (event.clientY + height + 18 > innerHeight ? event.clientY - height - 12 : event.clientY + 14) + "px";
  }
  function reset() {
    tip.hidden = true;
    if (groups.length) highlight(axes.findIndex(d => d.dataset === pinned));
  }
  choice.onchange = () => {
    pinned = choice.value;
    reset();
  };
  scale.onchange = draw;
  buttons.forEach((button, i) => {
    button.onclick = () => {
      matrix = i === 1;
      buttons.forEach(b => b.setAttribute("aria-pressed", b === button));
      draw();
    };
  });
  body.on("pointerout", event => {
    if (!event.relatedTarget?.closest?.("svg, td")) reset();
  });
  body.on("pointerleave", reset);
  element.onkeydown = event => {
    if (event.key === "Escape") reset();
  };
  element.onpointerdown = () => { tip.hidden = true; };

  function draw() {
    active = null;
    tip.hidden = true;
    body.selectAll("*").remove();
    const {map, rings} = scales[scale.value];
    legend.textContent = matrix ? "Throughput (% of fastest)" : "Rings · " + rings.map(percent).join("  ·  ");
    // Apply display filters after scoring to keep the same reference speed and order.
    groups = filters.get(gpu).apply(allGroups);
    element.querySelector(".comparison-detail").hidden = !groups.length;
    if (!groups.length) {
      body.append("p").attr("class", "benchmark-empty").text(axes.length
        ? "No algorithms match. Check more tags or select All tags."
        : "Select at least one dataset to compare algorithms.");
      return;
    }
    if (matrix) drawHeatmap(body, groups, axes, map, inspect, gpu);
    else captions = drawRadars(body, groups, axes, map, rings, inspect, d3);
    marks = axes.map((_, i) => body.selectAll('[data-spoke="' + i + '"]'));
    reset();
  }
  function update(data, isGpu) {
    gpu = isGpu;
    // SQL orders the rows by mean performance, then by the selector's spoke order.
    allGroups = Array.from(d3.group(data, d => d.algorithm).values());
    allGroups.forEach(group => group.forEach((d, i) => {d.index = i;}));
    axes = allGroups[0] || [];
    choice.replaceChildren(...axes.map((d, i) => new Option((i+1) + " · " + label(d.dataset), d.dataset)));
    if (!axes.some(d => d.dataset === pinned)) pinned = axes[0]?.dataset;
    draw();
  }
  return {element, filters: gpu => filters.get(gpu).box, update};
}

function algorithmTags(headings) {
  headings.append("div").attr("class", "algorithm-tags")
    .selectAll("span").data(group => tagsOf(group[0]))
    .join("span").attr("data-tag", tag => tag).text(tag => tag);
}

function drawRadars(body, groups, axes, map, rings, inspect, d3) {
  const count = axes.length;
  const step = 2 * Math.PI / count;
  const angle = d => step * d.index;
  const radius = d => 86 * map(d.ratio);
  const rotate = d => "rotate(" + 360 * d.index / count + ")";
  const arc = (inner, outer, factor) => d3.arc()
    .innerRadius(inner).outerRadius(outer)
    .startAngle(d => angle(d) - step * factor)
    .endAngle(d => angle(d) + step * factor);

  const items = body.append("div").attr("class", "radar-grid")
    .selectAll("figure").data(groups).join("figure");
  const headings = items.append("figcaption");
  headings.append("strong").text(g => g[0].algorithm);
  headings.call(algorithmTags);
  const radar = items.append("svg").attr("viewBox", "-110 -110 220 220")
    .attr("role", "img").attr("aria-label", g => g[0].algorithm + " relative throughput");
  radar.selectAll(".ring").data(rings).join("circle")
    .attr("class", "ring").attr("r", d => 86 * map(d));
  const axesLayer = radar.append("g");
  const spokes = axesLayer.selectAll("g").data(g => g).join("g")
    .attr("data-spoke", d => d.index).attr("class", d => "spoke " + distribution(d));
  spokes.append("path").attr("class", "rim").attr("d", arc(87, 90, 0.48));
  spokes.append("line").attr("transform", rotate).attr("y2", -86)
    .attr("stroke-dasharray", d => d.qps == null ? "3 3" : null);
  const labels = spokes.append("g").attr("transform", d =>
    "translate(" + d3.pointRadial(angle(d), 100) + ")");
  labels.append("circle").attr("r", 9);
  labels.append("text").attr("dy", "0.35em").text(d => d.index + 1);

  // Join only adjacent qualifying results. Leaving gaps avoids inventing zero speeds.
  if (count > 2) {
    const pairs = g => g.map((d,i) => [d,g[(i+1)%count]])
      .filter(pair => pair.every(d => d.qps != null));
    const line = d3.lineRadial().angle(angle).radius(radius);
    radar.append("path").attr("class", "radar-area")
      .attr("d", g => pairs(g).map(pair => line(pair) + "L0,0Z").join(""));
    radar.append("path").attr("class", "radar-edge")
      .attr("d", g => pairs(g).map(line).join(""));
  }
  const points = radar.append("g").selectAll("g").data(g => g).join("g")
    .attr("data-spoke", d => d.index).attr("class", d => "radar-point " + distribution(d))
    .attr("transform", d => "translate(" + d3.pointRadial(angle(d), d.qps == null ? 75 : radius(d)) + ")");
  points.filter(d => d.qps != null).append("circle").attr("r", 3);
  points.filter(d => d.qps == null).append("text").attr("dy","0.33em")
    .text(d => d.max_recall == null ? "□" : "×");
  radar.append("g").selectAll("path").data(g => g).join("path")
    .attr("fill", "transparent").attr("d", arc(1, 110, 0.5))
    .on("pointerenter click", inspect);
  return items.append("div").attr("class", "radar-reading");
}

function drawHeatmap(body, groups, axes, map, inspect, gpu) {
  const table = body.append("div").attr("class", "throughput-scroll")
    .append("table").attr("aria-label", `Throughput as a percentage of the best ${gpu ? "GPU" : "CPU"} algorithm`);
  const header = table.append("thead").append("tr");
  header.append("th").text("Algorithm");
  header.selectAll("th.dataset-column").data(axes).join("th")
    .attr("class", d => "dataset-column " + distribution(d)).attr("scope","col")
    .attr("data-spoke", d => d.index).attr("title", d => d.dataset)
    .text(d => d.index+1);
  const rows = table.append("tbody").selectAll("tr").data(groups).join("tr");
  rows.append("th").attr("scope", "row").text(g => g[0].algorithm).call(algorithmTags);
  rows.selectAll("td").data(g => g).join("td")
    .attr("data-spoke", d => d.index)
    .attr("aria-label", d => d.dataset + " · " + reading(d))
    .style("--intensity", d => map(d.ratio) * 100 + "%")
    .classed("dark-cell", d => map(d.ratio) > 0.6)
    .text(d => d.qps == null ? (d.max_recall == null ? "□" : "×") :
      d.ratio < 0.001 ? "<0.1" : Number((d.ratio * 100).toPrecision(2)))
    .on("pointerenter click", inspect);
}
