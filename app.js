"use strict";

const form = document.querySelector("#search-form");
const input = document.querySelector("#inn");
const searchMessage = document.querySelector("#search-message");
const examplesList = document.querySelector("#examples-list");
const report = document.querySelector("#report");
const overview = document.querySelector("#overview");
const mandatory = document.querySelector("#mandatory");
const checkFilters = document.querySelector("#check-filters");
const checksList = document.querySelector("#checks-list");
const signalsOnly = document.querySelector("#signals-only");
const empty = document.querySelector("#empty");
const announcement = document.querySelector("#announcement");
const searchHint = searchMessage.textContent;

const scenarios = demoClients.map((client) => ({ client, result: assessClient(client, demoContext) }));
const statusLabels = {
  pass: { symbol: "✓", label: "Без сигнала" },
  warning: { symbol: "!", label: "Внимание" },
  critical: { symbol: "!", label: "Существенный сигнал" },
  unknown: { symbol: "?", label: "Нет данных" },
};
const statusOrder = { critical: 0, warning: 1, unknown: 2, pass: 3 };

let activeScenario;
let activeGroup = "all";

examplesList.innerHTML = scenarios.map(({ client, result }) => `
  <button type="button" class="example" data-inn="${client.inn}" aria-pressed="false">
    <span class="risk-dot ${result.level}" aria-hidden="true"></span>
    <span><strong>${client.exampleLabel}</strong><span class="example-inn">${client.inn}</span></span>
  </button>
`).join("");

checkFilters.innerHTML = Object.entries({ all: "Все проверки", ...checkGroups }).map(([group, label]) => `
  <button type="button" data-group="${group}" aria-pressed="${group === activeGroup}">${label}</button>
`).join("");

document.querySelector("#result-date").textContent = "Срез данных от " + formatDate(demoContext.snapshotDate);

function escapeEvidence(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function renderEvidenceText(value, tag = "p") {
  if (Array.isArray(value)) {
    return `<ul>${value.map((item) => `<li>${escapeEvidence(item)}</li>`).join("")}</ul>`;
  }
  return `<${tag}>${escapeEvidence(value)}</${tag}>`;
}

function renderEvidence(evidence) {
  if (typeof evidence === "string" || Array.isArray(evidence)) return renderEvidenceText(evidence);

  const { summary, facts, table } = evidence;
  const factsMarkup = facts?.length ? `
    <dl class="evidence-facts">
      ${facts.map(([label, value]) => `<div><dt>${escapeEvidence(label)}</dt><dd>${renderEvidenceText(value, "span")}</dd></div>`).join("")}
    </dl>` : "";
  let tableMarkup = "";
  if (table) {
    const { caption, columns, rows } = table;
    tableMarkup = `
      <table class="evidence-table" role="table">
        <caption>${escapeEvidence(caption)}</caption>
        <thead role="rowgroup"><tr role="row">
          ${columns.map((label) => `<th scope="col" role="columnheader">${escapeEvidence(label)}</th>`).join("")}
        </tr></thead>
        <tbody role="rowgroup">
          ${rows.map((row) => `
            <tr role="row">${row.map((value, index) => `
              <td role="cell">
                <span class="evidence-cell-label" aria-hidden="true">${escapeEvidence(columns[index])}</span>
                <span>${escapeEvidence(value)}</span>
              </td>`).join("")}</tr>`).join("")}
        </tbody>
      </table>`;
  }

  return `<div class="evidence-detail">${summary ? renderEvidenceText(summary) : ""}${factsMarkup}${tableMarkup}</div>`;
}

function renderChecks() {
  for (const button of checkFilters.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.group === activeGroup));
  }

  const checks = activeScenario.result.checks
    .filter(({ group, status }) => (activeGroup === "all" || group === activeGroup) && (!signalsOnly.checked || status !== "pass"))
    .sort((first, second) => statusOrder[first.status] - statusOrder[second.status]);
  if (!checks.length) {
    checksList.innerHTML = '<p class="no-checks">В этом разделе сигналы не выявлены.</p>';
    return;
  }

  checksList.innerHTML = checks.map(({ title, source, status, evidence }) => {
    const { symbol, label } = statusLabels[status];
    return `
      <details class="check">
        <summary>
          <span class="check-icon ${status}" aria-hidden="true">${symbol}</span>
          <span class="check-main"><strong>${title}</strong><span>${source} · демо</span></span>
          <span class="check-status ${status}">${label}</span>
          <span class="chevron" aria-hidden="true"></span>
        </summary>
        <div class="check-evidence">${renderEvidence(evidence)}</div>
      </details>
    `;
  }).join("");
}

function showScenario(scenario, announce = true) {
  const { client, result } = scenario;
  const { level, counts, checks, upfrontReasons } = result;
  const { label, summary } = riskLevels[level];
  const signalCount = counts.critical + counts.warning;

  activeScenario = scenario;
  activeGroup = "all";
  signalsOnly.checked = false;
  input.value = client.inn;
  input.removeAttribute("aria-invalid");
  searchMessage.textContent = searchHint;
  searchMessage.classList.remove("error");
  empty.hidden = true;
  report.hidden = false;

  for (const button of examplesList.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.inn === client.inn));
  }

  overview.innerHTML = `
    <article class="profile">
      <div class="profile-top">
        <div>
          <p class="profile-role"><span class="building-icon" aria-hidden="true"></span>${client.role}</p>
          <h3>${client.name}</h3>
          <p class="profile-inn">ИНН <span>${client.inn}</span></p>
        </div>
      </div>
      <dl class="facts">
        <div><dt>Проект</dt><dd>${demoContext.project}</dd></div>
        <div><dt>Заёмщик</dt><dd>${demoContext.borrower}</dd></div>
        <div><dt>Сумма договора</dt><dd>${formatMoney(client.contractAmount)}</dd></div>
      </dl>
    </article>
    <article class="assessment ${level}">
      <div class="assessment-heading">
        <p>Уровень риска</p>
        <span class="risk-scale" aria-hidden="true"><i></i><i></i><i></i></span>
      </div>
      <h3>${label}</h3>
      <p class="assessment-summary">${summary}</p>
      <dl class="assessment-stats">
        <div><dt>Сигналы</dt><dd>${signalCount}</dd></div>
        <div><dt>Критерии</dt><dd>${checks.length}</dd></div>
        ${counts.unknown ? `<div><dt>Нет данных</dt><dd>${counts.unknown}</dd></div>` : ""}
      </dl>
    </article>
  `;

  mandatory.hidden = !upfrontReasons.length;
  mandatory.innerHTML = upfrontReasons.length ? `
    <span class="check-icon warning" aria-hidden="true">!</span>
    <div><h3>Обязательная проверка генподрядчика</h3><ul>${upfrontReasons.map((reason) => `<li>${reason}</li>`).join("")}</ul></div>
  ` : "";
  renderChecks();
  if (announce) {
    announcement.textContent = `${client.name}. ${label}. Сигналы: ${signalCount}.`;
    report.dispatchEvent(new Event("resultready"));
  }
}

function showSearchError(message, invalid) {
  activeScenario = undefined;
  report.hidden = true;
  empty.textContent = "Выберите демонстрационный пример или введите другой ИНН.";
  empty.hidden = false;
  searchMessage.textContent = message;
  searchMessage.classList.add("error");
  if (invalid) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
  for (const button of examplesList.querySelectorAll("button")) button.setAttribute("aria-pressed", "false");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const inn = input.value.replace(/\s/g, "");
  if (!/^(?:[0-9]{10}|[0-9]{12})$/.test(inn)) {
    showSearchError("Введите ИНН из 10 или 12 цифр.", true);
    input.focus();
    return;
  }
  const scenario = scenarios.find(({ client }) => client.inn === inn);
  if (scenario) showScenario(scenario);
  else showSearchError("ИНН не найден в демонстрационной базе.", false);
});

input.addEventListener("input", () => {
  if (!searchMessage.classList.contains("error")) return;
  input.removeAttribute("aria-invalid");
  searchMessage.classList.remove("error");
  searchMessage.textContent = searchHint;
});

examplesList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-inn]");
  if (button) showScenario(scenarios.find(({ client }) => client.inn === button.dataset.inn));
});

checkFilters.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-group]");
  if (!button) return;
  activeGroup = button.dataset.group;
  renderChecks();
});

signalsOnly.addEventListener("change", renderChecks);

document.querySelector('a[href="#method"]').addEventListener("click", () => {
  document.querySelector("#method").open = true;
});

showScenario(scenarios[1], false);
