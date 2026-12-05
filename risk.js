"use strict";

const riskPolicy = Object.freeze({
  comparableYears: 2,
  completedProjects: 3,
  contractPremium: 0.1,
  materiality: 0.03,
  generalContractShare: 0.15,
  enforcementShare: 0.3,
});

const riskLevels = {
  low: { label: "Низкий риск", summary: "По доступным критериям сигналы не выявлены." },
  medium: { label: "Требует внимания", summary: "По отдельным критериям нужна дополнительная проверка." },
  high: { label: "Высокий риск", summary: "Выявлены существенные негативные сигналы." },
};

const checkGroups = {
  reliability: "Благонадёжность",
  relations: "Связанность",
  project: "Проект и договор",
};

const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "UTC" });
const years = new Intl.NumberFormat("ru-RU", { style: "unit", unit: "year", unitDisplay: "long" });

function formatMoney(value) {
  if (value >= 1_000_000_000) return decimal.format(value / 1_000_000_000) + " млрд ₽";
  if (value >= 1_000_000) return decimal.format(value / 1_000_000) + " млн ₽";
  return rubles.format(value);
}

function formatDate(value) {
  return dateFormat.format(new Date(value + "T00:00:00Z"));
}

function check(group, title, source, triggered, evidence, severity = "warning") {
  const status = triggered == null ? "unknown" : triggered ? severity : "pass";
  return { group, title, source, status, evidence };
}

function flag(group, title, source, value, found, cleared, severity = "critical") {
  const evidence = value == null ? "В демонстрационной базе нет сведений по этому критерию." : value ? found : cleared;
  return check(group, title, source, value, evidence, severity);
}

function recordedEvent(title, source, value, found, cleared) {
  const evidence = {
    summary: found,
    facts: [
      ["Дата события", value?.date ? formatDate(value.date) : "Нет сведений"],
      ["Основание", value?.basis ?? "Нет сведений"],
    ],
  };
  return flag("reliability", title, source, value, evidence, cleared);
}

function isRelevantRelation(relation) {
  switch (relation.type) {
    case "founder":
      return relation.contractorShare >= 20 && relation.contractorShare <= 100
        && relation.borrowerShare >= 20 && relation.borrowerShare <= 100;
    case "control":
      return relation.share >= 50 && relation.share <= 100;
    default:
      return true;
  }
}

function describeRelation(relation, client, context) {
  let description;
  switch (relation.type) {
    case "beneficiary":
    case "founder": {
      const label = relation.type === "beneficiary" ? "Общий бенефициар" : "Общий учредитель-юрлицо";
      const name = relation.name ?? "Имя не указано";
      const contractorShare = relation.contractorShare == null ? "доля не указана" : relation.contractorShare + "%";
      const borrowerShare = relation.borrowerShare == null ? "доля не указана" : relation.borrowerShare + "%";
      description = `${label}: ${name}. ${client.name} — ${contractorShare}, ${context.borrower} — ${borrowerShare}`;
      break;
    }
    case "developer":
      description = "Застройщики входят в одну группу компаний";
      break;
    case "control":
      description = `${relation.direction}, доля ${relation.share}%`;
      break;
    default:
      description = relation.evidence ?? "Похожий признак связанности";
  }
  return relation.code ? `${description} (${relation.code})` : description;
}

function projectEvidence(client, comparableOnly) {
  const projects = client.projectHistory?.filter((project) => !comparableOnly || project.comparable);
  const facts = [["Общий стаж работы", client.totalExperienceYears == null ? "Нет сведений" : years.format(client.totalExperienceYears)]];

  if (comparableOnly) {
    facts.push(["Стаж в аналогичных проектах", client.experienceYears == null ? "Нет сведений" : years.format(client.experienceYears)]);
    facts.push(["Демо-минимум", years.format(riskPolicy.comparableYears)]);
  } else {
    facts.push(["Успешно завершено проектов", client.projectHistory?.length ?? client.completedProjects ?? "Нет сведений"]);
    facts.push(["Демо-минимум", riskPolicy.completedProjects + " проекта"]);
  }

  return {
    facts,
    summary: projects == null ? "История реализованных проектов недоступна."
      : projects.length === 0 ? "Реализованных проектов для этого критерия нет." : undefined,
    table: projects?.length ? {
      caption: comparableOnly ? "Реализованные аналогичные проекты" : "Все реализованные проекты",
      columns: ["Жилой комплекс", "С кем работал", "Выполненные работы", "Год завершения"],
      rows: projects.map(({ name, customer, work, year }) => [name, customer, work, year]),
    } : undefined,
  };
}

function budgetEvidence(client, approvedBudget, difference, hasBudgetSignal) {
  const facts = [
    ["Вид работ", client.work],
    ["Сумма договора", formatMoney(client.contractAmount)],
    ["Согласованный бюджет работ", formatMoney(approvedBudget)],
  ];
  if (difference !== 0) {
    const gap = Math.abs(difference);
    facts.push(["Отклонение", `${difference > 0 ? "Выше" : "Ниже"} бюджета на ${formatMoney(gap)} (${percent.format(gap / approvedBudget)})`]);
  }
  const threshold = percent.format(riskPolicy.contractPremium);
  facts.push(["Демо-порог сигнала", hasBudgetSignal ? `Превышение выше порога в ${threshold}` : `Превышение свыше ${threshold} не выявлено`]);
  return {
    summary: difference > 0
      ? "Сумма договора превышает согласованный бюджет для указанного объёма работ."
      : "Сумма договора укладывается в согласованный бюджет для указанного объёма работ.",
    facts,
  };
}

function assessClient(client, context) {
  const data = client.adverse ?? {};
  const contractShare = context.projectBudget > 0 && client.contractAmount != null
    ? client.contractAmount / context.projectBudget : null;
  const enforcementShare = data.monthlyRevenue > 0 && data.enforcementDebt != null
    ? data.enforcementDebt / data.monthlyRevenue : null;
  const upfrontReasons = [];
  if (client.generalContractor && client.contractorChanged) {
    upfrontReasons.push("Смена генподрядчика");
  }
  if (client.generalContractor && contractShare > riskPolicy.generalContractShare) {
    upfrontReasons.push(`Доля договора генподряда ${percent.format(contractShare)} превышает 15% бюджета проекта`);
  }

  const relations = client.relations?.filter(isRelevantRelation);
  const hasRelations = relations == null ? null : relations.length > 0;
  const affiliation = relations == null ? "Сведений о связях с заёмщиком нет в базе." : {
    facts: [["Юридическая аффилированность", "legal"], ["Экономическая аффилированность", "economic"]]
      .map(([label, type]) => {
        const matches = relations.filter((relation) => (relation.affiliation ?? "legal") === type);
        return [label, matches.length ? matches.map((relation) => describeRelation(relation, client, context)) : "Признаков не выявлено."];
      }),
  };
  const relatedPayments = client.transactions?.relatedPayments;
  const detailedPayments = Array.isArray(relatedPayments) ? relatedPayments : [];
  const relatedTotal = Array.isArray(relatedPayments)
    ? relatedPayments.reduce((total, payment) => total + payment.amount, 0) : relatedPayments;
  const hasRelatedPayments = relatedTotal == null ? null : relatedTotal > 0;
  const paymentsEvidence = hasRelatedPayments == null ? "Сведения о переводах недоступны."
    : !hasRelatedPayments ? "Переводов связанным лицам в демо-периоде нет." : {
      summary: `Плательщик — ${client.name}. Общая сумма переводов — ${formatMoney(relatedTotal)}.`,
      table: detailedPayments.length ? {
        caption: "Переводы связанным лицам",
        columns: ["Получатель", "Дата перевода", "Сумма"],
        rows: detailedPayments.map(({ recipient, date, amount }) => [recipient, formatDate(date), rubles.format(amount)]),
      } : undefined,
    };
  const hasEnforcementRisk = data.enforcementDebt === 0 ? false
    : enforcementShare == null ? null : data.enforcementDebt > data.monthlyRevenue * riskPolicy.enforcementShare;
  const hasCardFile = Object.hasOwn(data, "cardFile") ? data.cardFile != null : null;
  const approvedBudget = client.approvedWorkBudget ?? client.benchmarkAmount;
  const budgetDifference = approvedBudget > 0 && client.contractAmount != null ? client.contractAmount - approvedBudget : null;
  const hasBudgetSignal = budgetDifference == null ? null : budgetDifference > approvedBudget * riskPolicy.contractPremium;
  const completedProjects = client.projectHistory?.length ?? client.completedProjects;
  const missingSro = client.sroRequired === false ? false
    : client.sroRequired === true && client.sroActive != null ? !client.sroActive : null;
  const sroSummary = client.sroRequired === false ? "Для этого вида работ членство в СРО не требуется по условиям демо."
    : missingSro == null ? "Сведения о требованиях или членстве в СРО недоступны."
      : missingSro ? "Для указанного вида работ требуется действующее членство в СРО. Оно отсутствует."
        : "Членство в СРО действует для указанного вида работ.";
  const sroEvidence = {
    summary: sroSummary,
    table: client.sroMemberships?.length ? {
      caption: "Сведения о членстве в СРО",
      columns: ["СРО, оформившая допуск", "Уровень ответственности", "Виды работ", "Статус"],
      rows: client.sroMemberships.map(({ issuer, level, works, active }) => [
        issuer, `${level}-й уровень`, works, active ? "Действует" : "Прекращено",
      ]),
    } : undefined,
  };
  let mandatoryCheck = null;
  if (upfrontReasons.length) {
    mandatoryCheck = true;
  } else if (client.generalContractor === false || (client.generalContractor && client.contractorChanged != null && contractShare != null)) {
    mandatoryCheck = false;
  }
  const mandatorySummary = mandatoryCheck == null ? "Недостаточно данных о смене генподрядчика или сумме договора."
    : mandatoryCheck ? upfrontReasons : "Условия обязательной проверки не сработали. Проверяется факт смены генподрядчика и доля договора свыше 15% бюджета проекта.";
  const scope = client.generalContractScope;
  const mandatoryEvidence = client.generalContractor ? {
    summary: mandatorySummary,
    facts: [
      ["Условие генподряда", "Генподрядчик должен самостоятельно выполнять основные строительно-монтажные работы."],
      ["Выполнение основных СМР", scope?.selfPerformsMainWorks == null ? "Нет сведений"
        : scope.selfPerformsMainWorks ? "Условие выполнено. Работы выполняет генподрядчик." : "Условие не выполнено. Работы переданы субподрядчику."],
      ["Основные работы", scope?.mainWorks ?? "Нет сведений"],
      ["Основание", scope?.basis ?? "Нет сведений"],
    ],
  } : mandatorySummary;

  const checks = [
    recordedEvent("Процедура банкротства", "АС Пуаро / ЕФРСБ", data.bankruptcy,
      "В ЕФРСБ есть сведения о процедуре банкротства.", "В ЕФРСБ нет сведений о процедуре банкротства."),
    recordedEvent("Иски о банкротстве", "АС Пуаро / судебные дела", data.bankruptcyClaim,
      "Есть открытое дело или судебное решение по заявлению о банкротстве.",
      "Иски и судебные решения по заявлениям о банкротстве не выявлены."),
    recordedEvent("Ликвидация или прекращение деятельности", "АС Пуаро", data.liquidation,
      "Есть сведения о ликвидации или прекращении деятельности.", "Сведений о ликвидации или прекращении деятельности нет."),
    check("reliability", "Исполнительные производства", "АС Пуаро / отчётность ФНС", hasEnforcementRisk,
      enforcementShare == null
        ? data.enforcementDebt === 0 ? "Действующих исполнительных производств нет." : "Недостаточно данных о долге и среднемесячной выручке."
        : `Открытые производства на ${formatMoney(data.enforcementDebt)} при среднемесячной выручке ${formatMoney(data.monthlyRevenue)}. Доля ${percent.format(enforcementShare)}, порог свыше 30%.`,
      "critical"),
    check("reliability", "Требования в картотеке", "АС Пуаро", hasCardFile,
      hasCardFile == null ? "Сведений о картотеке нет в базе."
        : hasCardFile ? `Требование на ${formatMoney(data.cardFile.amount)} с ${formatDate(data.cardFile.date)}.` : "Открытых требований в картотеке нет.",
      "critical"),
    flag("reliability", "Реальность деятельности", "АС Пуаро", data.noRealOperations,
      "Есть признаки отсутствия реальной деятельности.", "Признаков отсутствия реальной деятельности нет."),
    check("relations", "Аффилированность с заёмщиком", "АС Пуаро / АС КАП (Crystal View)", hasRelations, affiliation),
    check("relations", "Переводы связанным лицам", "Транзакции проекта", hasRelatedPayments, paymentsEvidence),
    check("project", "Опыт в аналогичных проектах", "Профиль подрядчика", client.experienceYears == null ? null : client.experienceYears < riskPolicy.comparableYears,
      projectEvidence(client, true)),
    check("project", "Завершённые проекты", "Профиль подрядчика", completedProjects == null ? null : completedProjects < riskPolicy.completedProjects,
      projectEvidence(client, false)),
    check("project", "Членство в СРО", "Профиль подрядчика", missingSro, sroEvidence),
    check("project", "Соответствие бюджета объёму работ", "Договор и смета проекта", hasBudgetSignal,
      hasBudgetSignal == null ? "Недостаточно данных о договоре или согласованном бюджете."
        : budgetEvidence(client, approvedBudget, budgetDifference, hasBudgetSignal)),
    check("project", "Материальность договора", "Договор и бюджет проекта", contractShare == null ? null : contractShare >= riskPolicy.materiality,
      contractShare == null ? "Недостаточно данных о договоре или бюджете проекта."
        : `Договор на ${formatMoney(client.contractAmount)} составляет ${percent.format(contractShare)} от бюджета проекта в ${formatMoney(context.projectBudget)}. Демо-порог дополнительной проверки — от 3%.`),
    check("project", "Обязательная проверка генподрядчика", "Условия выдачи", mandatoryCheck, mandatoryEvidence),
  ];

  const counts = { critical: 0, warning: 0, unknown: 0, pass: 0 };
  for (const criterion of checks) counts[criterion.status]++;
  const level = counts.critical ? "high" : counts.warning + counts.unknown ? "medium" : "low";

  return { checks, counts, level, upfrontReasons };
}
