const HISTORY_IDS_KEY = "julia-cosmet-history-ids";
const HISTORY_IDS_LIMIT = 40;

function readHistoryIds(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(HISTORY_IDS_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id) => typeof id === "string" && id).slice(0, HISTORY_IDS_LIMIT);
  } catch {
    return [];
  }
}

function rememberHistoryId(storage, id) {
  if (!id) return readHistoryIds(storage);
  const next = [id, ...readHistoryIds(storage).filter((item) => item !== id)].slice(0, HISTORY_IDS_LIMIT);
  storage.setItem(HISTORY_IDS_KEY, JSON.stringify(next));
  return next;
}

function zonedDate(value, timeZone) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type) => parts.find((part) => part.type === type)?.value || "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

function addDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}

function weekdayIndex(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 6 : weekday - 1;
}

function weekRange(week, now = new Date(), timeZone = "UTC") {
  const today = zonedDate(now, timeZone);
  const monday = addDays(today, -weekdayIndex(today));
  const offset = week === "last" ? -7 : week === "older" ? -14 : 0;
  const start = addDays(monday, offset);
  return { start, end: addDays(start, 6) };
}

function filterHistory(orders, { week = "all", date = "", now = new Date(), timeZone = "UTC" } = {}) {
  const list = Array.isArray(orders) ? orders : [];
  if (date) {
    return list.filter((order) => zonedDate(order.orderedAt, timeZone) === date);
  }
  if (!week || week === "all") return list;
  const range = weekRange(week, now, timeZone);
  return list.filter((order) => {
    const day = zonedDate(order.orderedAt, timeZone);
    return day >= range.start && day <= range.end;
  });
}

function isConfirmedHistory(record) {
  return Boolean(record) && Number(record.confirmed) === 1 && Number(record.productCount ?? record.product_count) > 0;
}

function groupHistoryItems(items) {
  const groups = [];
  for (const item of items || []) {
    const brand = String(item.brand || "Other products").trim() || "Other products";
    let group = groups.find((entry) => entry.brand === brand);
    if (!group) {
      group = { brand, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

function historyDateLabel(orderedAt, timeZone) {
  const date = new Date(orderedAt);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
  }).format(date);
}

module.exports = {
  HISTORY_IDS_KEY,
  readHistoryIds,
  rememberHistoryId,
  weekRange,
  filterHistory,
  groupHistoryItems,
  isConfirmedHistory,
  historyDateLabel,
  zonedDate,
};
