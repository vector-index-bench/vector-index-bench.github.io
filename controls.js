export function gpuToggle(catalog) {
  const hasGPU = catalog.some(d => d.gpu);
  const hasCPU = catalog.some(d => !d.gpu);
  const toggle = document.createElement("label");
  toggle.className = "device-toggle form-switch";
  toggle.innerHTML = '<input class="form-check-input" type="checkbox" role="switch"> GPU algorithms';
  const input = toggle.querySelector("input");
  input.checked = !hasCPU;
  input.disabled = !hasGPU || !hasCPU;
  if (!hasGPU) toggle.append(" (no results)");
  Object.defineProperty(toggle, "value", {get: () => input.checked});
  return toggle;
}

export function highlightPicker(rows, gpu, palette) {
  const picker = document.createElement("details");
  picker.className = "highlight-picker";
  picker.open = !matchMedia("(max-width: 900px)").matches;
  picker.innerHTML = `<summary class="dataset-heading"><strong>Highlights</strong><span aria-live="polite"></span></summary>
    <p>Choose up to ${palette.length} algorithms to highlight.</p>`;
  const count = picker.querySelector("summary span");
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
    count.textContent = colors.size + " / " + inputs.length;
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
