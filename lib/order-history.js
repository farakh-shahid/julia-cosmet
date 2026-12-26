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

function historyDayNumber(orderedAt, timeZone) {
  const date = new Date(orderedAt);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric" }).format(date);
}

function historyMonthShort(orderedAt, timeZone) {
  const date = new Date(orderedAt);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone, month: "short" }).format(date).toUpperCase();
}

function historyWeekdayDate(orderedAt, timeZone) {
  const date = new Date(orderedAt);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(date);
  const read = (type) => parts.find((part) => part.type === type)?.value || "";
  return `${read("weekday")} ${read("day")} ${read("month")}`;
}

function daysBetween(fromIso, toIso) {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.round((to - from) / 86400000);
}

function historyRelativeAge(orderedAt, now = new Date(), timeZone = "UTC") {
  const day = zonedDate(orderedAt, timeZone);
  const today = zonedDate(now, timeZone);
  if (!day || !today) return "";
  const diff = daysBetween(day, today);
  if (diff <= 0) return "today";
  if (diff === 1) return "yesterday";
  if (diff < 7) return `${diff} days ago`;
  const weeks = Math.max(1, Math.round(diff / 7));
  return weeks === 1 ? "1 week ago" : `${weeks} weeks ago`;
}

function historyOrderUnits(order) {
  return (order?.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
}

function groupHistoryByDay(orders, timeZone = "UTC") {
  const days = [];
  const byKey = new Map();
  for (const order of Array.isArray(orders) ? orders : []) {
    const key = zonedDate(order.orderedAt, timeZone) || "unknown";
    let day = byKey.get(key);
    if (!day) {
      day = { key, orderedAt: order.orderedAt, orders: [] };
      byKey.set(key, day);
      days.push(day);
    }
    day.orders.push(order);
  }
  return days;
}

function historyDaySummary(day) {
  const orders = day?.orders || [];
  const products = orders.reduce((sum, order) => sum + (Number(order.productCount) || order.items?.length || 0), 0);
  const units = orders.reduce((sum, order) => sum + historyOrderUnits(order), 0);
  const orderLabel = `${orders.length} ${orders.length === 1 ? "order" : "orders"}`;
  const productLabel = `${products} ${products === 1 ? "product" : "products"}`;
  const unitLabel = `${units} ${units === 1 ? "unit" : "units"}`;
  return `${orderLabel} · ${productLabel} · ${unitLabel}`;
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
  historyDayNumber,
  historyMonthShort,
  historyWeekdayDate,
  historyRelativeAge,
  historyOrderUnits,
  groupHistoryByDay,
  historyDaySummary,
  zonedDate,
};
