const CATEGORY_COLORS = {
  chat: "#ff7000",
  completion: "#2ea3ff",
  vibe_code: "#7c5cff",
  ocr: "#3ecf8e",
  audio: "#ffb25e",
  audio_characters: "#f97066",
  audio_agents: "#ff5c5c",
  connectors: "#00c2d1",
  libraries_api: "#c084fc",
};

const state = { data: null, isSample: false };

function formatMoney(value, currency) {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  try {
    return new Intl.NumberFormat("it-IT", { style: "currency", currency: currency || "EUR" }).format(value);
  } catch (e) {
    return value.toFixed(2) + " " + (currency || "");
  }
}

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  return new Intl.NumberFormat("it-IT").format(Math.round(value));
}

function formatPercent(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  return (value * 100).toFixed(1) + "%";
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function kpiCard(label, value, sub) {
  const div = document.createElement("div");
  div.className = "kpi-card";
  const l = document.createElement("div");
  l.className = "label";
  l.textContent = label;
  const v = document.createElement("div");
  v.className = "value";
  v.textContent = value;
  const s = document.createElement("div");
  s.className = "sub";
  s.textContent = sub || "";
  div.appendChild(l);
  div.appendChild(v);
  div.appendChild(s);
  return div;
}

function renderKpis(d) {
  const grid = document.getElementById("kpi-grid");
  grid.innerHTML = "";
  const period = d.billing_period || {};
  grid.appendChild(kpiCard("Spesa totale periodo", formatMoney(d.totals && d.totals.cost, d.currency), `${period.start_date || "?"} → ${period.end_date || "?"}`));
  grid.appendChild(kpiCard("Token input", formatNumber(d.totals && d.totals.input_tokens), "tutti i servizi"));
  grid.appendChild(kpiCard("Token output", formatNumber(d.totals && d.totals.output_tokens), "tutti i servizi"));
  grid.appendChild(kpiCard("Piano", (d.plan && d.plan.name) || "-", d.organization || ""));
}

function renderQuotas(d) {
  const currency = d.currency || "EUR";
  const plan = d.plan || {};
  const totals = d.totals || {};

  const vibeCost = sumCategory(d, "vibe_code") + sumCategory(d, "chat") + sumCategory(d, "libraries_api");
  const apiCost = (totals.cost || 0) - vibeCost;

  renderQuotaBar("vibe", "bar-vibe", "text-vibe", vibeCost, plan.vibe_monthly_allowance, currency);
  renderQuotaBar("api", "bar-api", "text-api", apiCost, plan.api_monthly_allowance, currency);

  const credits = d.credits || {};
  setText("credits-balance", credits.balance !== undefined && credits.balance !== null ? formatMoney(credits.balance, credits.currency || currency) : "-");
  setText("credits-note", credits.balance !== undefined && credits.balance !== null ? "saldo crediti prepagati (pay-as-you-go)" : "nessun credito prepagato configurato");
}

function sumCategory(d, name) {
  const c = (d.categories || []).find((x) => x.name === name);
  return c ? c.cost || 0 : 0;
}

function renderQuotaBar(kind, barId, textId, used, allowance, currency) {
  const bar = document.getElementById(barId);
  const text = document.getElementById(textId);
  if (!bar || !text) return;
  if (!allowance || allowance <= 0) {
    bar.style.width = "0%";
    text.textContent = `usato ${formatMoney(used, currency)} — nessuna quota mensile inclusa nel piano`;
    return;
  }
  const ratio = Math.min(used / allowance, 1);
  bar.style.width = (ratio * 100).toFixed(1) + "%";
  bar.style.background = ratio >= 1 ? "var(--bad)" : ratio >= 0.8 ? "var(--warn)" : kind === "vibe" ? "var(--vibe)" : "var(--api)";
  text.textContent = `${formatMoney(used, currency)} di ${formatMoney(allowance, currency)} (${formatPercent(used / allowance)})`;
}

function baseChartOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { color: "#e8eaf0" } } },
    scales: {
      x: { ticks: { color: "#9aa3b2" }, grid: { color: "#262b36" } },
      y: { ticks: { color: "#9aa3b2" }, grid: { color: "#262b36" }, beginAtZero: true },
    },
  };
}

function renderDailyChart(d) {
  const canvas = document.getElementById("chart-daily");
  if (!canvas || !window.Chart) return;
  const daily = d.daily || [];
  const currency = d.currency || "EUR";
  new Chart(canvas, {
    type: "line",
    data: {
      labels: daily.map((x) => x.date),
      datasets: [
        { label: "Totale", data: daily.map((x) => x.cost), borderColor: "#ff7000", backgroundColor: "rgba(255,112,0,0.15)", fill: true, tension: 0.3 },
        { label: "Vibe", data: daily.map((x) => x.vibe_cost || 0), borderColor: "#7c5cff", tension: 0.3 },
        { label: "API", data: daily.map((x) => x.api_cost || 0), borderColor: "#2ea3ff", tension: 0.3 },
      ],
    },
    options: {
      ...baseChartOptions(),
      plugins: {
        legend: { labels: { color: "#e8eaf0" } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${formatMoney(ctx.parsed.y, currency)}` } },
      },
    },
  });
}

function renderCategoryChart(d) {
  const canvas = document.getElementById("chart-categories");
  if (!canvas || !window.Chart) return;
  const categories = (d.categories || []).filter((c) => c.cost > 0).sort((a, b) => b.cost - a.cost);
  const currency = d.currency || "EUR";
  new Chart(canvas, {
    type: "doughnut",
    data: {
      labels: categories.map((c) => c.name),
      datasets: [{
        data: categories.map((c) => c.cost),
        backgroundColor: categories.map((c) => CATEGORY_COLORS[c.name] || "#6b7280"),
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: "#e8eaf0" } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${formatMoney(ctx.parsed, currency)}` } },
      },
    },
  });
}

function renderModelChart(d) {
  const canvas = document.getElementById("chart-models");
  if (!canvas || !window.Chart) return;
  const models = (d.by_model || []).filter((m) => m.cost > 0).sort((a, b) => b.cost - a.cost).slice(0, 10);
  const currency = d.currency || "EUR";
  new Chart(canvas, {
    type: "bar",
    data: {
      labels: models.map((m) => m.model),
      datasets: [{ label: "Spesa", data: models.map((m) => m.cost), backgroundColor: "#2ea3ff" }],
    },
    options: {
      ...baseChartOptions(),
      indexAxis: "y",
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => formatMoney(ctx.parsed.x, currency) } },
      },
    },
  });
}

function renderVibe(d) {
  const grid = document.getElementById("vibe-grid");
  const vibe = d.vibe || {};
  grid.innerHTML = "";
  grid.appendChild(kpiCard("Sessioni Vibe", formatNumber(vibe.sessions), "nel periodo"));
  grid.appendChild(kpiCard("Utenti attivi", formatNumber(vibe.active_users), "nel periodo"));
  grid.appendChild(kpiCard("Token input Vibe", formatNumber(vibe.input_tokens), `cached: ${formatNumber(vibe.cached_tokens)}`));
  grid.appendChild(kpiCard("Token output Vibe", formatNumber(vibe.output_tokens), `tool calls: ${formatNumber(vibe.tool_calls)}`));

  const canvas = document.getElementById("chart-vibe-daily");
  if (!canvas || !window.Chart) return;
  const daily = vibe.daily || [];
  new Chart(canvas, {
    type: "bar",
    data: {
      labels: daily.map((x) => x.date),
      datasets: [
        { label: "Sessioni", data: daily.map((x) => x.sessions), backgroundColor: "#7c5cff" },
        { label: "Token output", data: daily.map((x) => x.output_tokens), backgroundColor: "#ff7000", yAxisID: "y1" },
      ],
    },
    options: {
      ...baseChartOptions(),
      scales: {
        x: { ticks: { color: "#9aa3b2" }, grid: { color: "#262b36" } },
        y: { ticks: { color: "#9aa3b2" }, grid: { color: "#262b36" }, beginAtZero: true, position: "left" },
        y1: { ticks: { color: "#9aa3b2" }, grid: { display: false }, beginAtZero: true, position: "right" },
      },
    },
  });
}

async function loadData() {
  try {
    const res = await fetch("data/usage.json", { cache: "no-store" });
    if (!res.ok) throw new Error("usage.json non trovato");
    return { data: await res.json(), isSample: false };
  } catch (e) {
    const res = await fetch("data/usage.sample.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Nessun file dati trovato: esegui fetch_usage.py oppure aggiungi data/usage.json");
    return { data: await res.json(), isSample: true };
  }
}

async function init() {
  try {
    const { data, isSample } = await loadData();
    state.data = data;
    state.isSample = isSample;

    setText("org-line", `${data.organization || "Organizzazione"} — piano ${data.plan && data.plan.name ? data.plan.name : "-"}`);
    setText("generated-at", data.generated_at ? `aggiornato: ${new Date(data.generated_at).toLocaleString("it-IT")}` : "");
    setText("source-badge", isSample ? "dati di esempio" : `fonte: ${data.source || "usage.json"}`);
    setText("period-line", `Periodo: ${data.billing_period ? data.billing_period.start_date + " → " + data.billing_period.end_date : "-"} — valuta ${data.currency || "EUR"}`);

    if (isSample) {
      const notice = document.getElementById("notice");
      notice.classList.remove("hidden");
      notice.textContent = "Stai vedendo dati di esempio (data/usage.sample.json). Genera data/usage.json con: python3 fetch_usage.py --input tuo_export.json  oppure  ADMIN_API_KEY=... python3 fetch_usage.py";
    }

    renderKpis(data);
    renderQuotas(data);
    renderDailyChart(data);
    renderCategoryChart(data);
    renderModelChart(data);
    renderVibe(data);
  } catch (err) {
    const notice = document.getElementById("notice");
    notice.classList.remove("hidden");
    notice.textContent = String(err.message || err);
  }
}

init();
