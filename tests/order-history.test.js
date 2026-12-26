const test = require("node:test");
const assert = require("node:assert/strict");
const {
  HISTORY_IDS_KEY,
  filterHistory,
  groupHistoryByDay,
  groupHistoryItems,
  historyDayNumber,
  historyDaySummary,
  historyMonthShort,
  historyRelativeAge,
  historyWeekdayDate,
  isConfirmedHistory,
  readHistoryIds,
  rememberHistoryId,
  weekRange,
} = require("../lib/order-history");

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
  };
}

const orders = [
  {
    pdfId: "this-week",
    pdfName: "AFRO COSMETICS ORDER SHEET 01 NOV 26.pdf",
    orderedAt: "2026-12-26T08:00:00.000Z",
    items: [
      { productName: "SHAMPOO 16oz", brand: "AS I AM", size: "16oz", quantity: "01" },
      { productName: "SHAMPOO 384ml", brand: "AS I AM", size: "384ml", quantity: "01" },
    ],
  },
  {
    pdfId: "last-week",
    pdfName: "Afro_Cosmetics_Order_Sheet_19_Dec.pdf",
    orderedAt: "2026-12-19T08:00:00.000Z",
    items: [{ productName: "LEAVE-IN 8oz", brand: "AS I AM", size: "8oz", quantity: "02" }],
  },
  {
    pdfId: "older",
    pdfName: "Afro_Cosmetics_Order_Sheet_12_Dec.pdf",
    orderedAt: "2026-12-12T08:00:00.000Z",
    items: [{ productName: "GEL 12oz", brand: "CANTU", size: "12oz", quantity: "03" }],
  },
];

test("remembers each ordered PDF once and keeps the newest first", () => {
  const storage = memoryStorage();
  rememberHistoryId(storage, "sheet-a");
  rememberHistoryId(storage, "sheet-b");
  rememberHistoryId(storage, "sheet-a");
  assert.deepEqual(readHistoryIds(storage), ["sheet-a", "sheet-b"]);
  assert.equal(storage.getItem(HISTORY_IDS_KEY), JSON.stringify(["sheet-a", "sheet-b"]));
});

test("this week and last week use Monday to Sunday", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");
  assert.deepEqual(weekRange("this", now, "UTC"), { start: "2026-12-21", end: "2026-12-27" });
  assert.deepEqual(weekRange("last", now, "UTC"), { start: "2026-12-14", end: "2026-12-20" });
  assert.deepEqual(weekRange("older", now, "UTC"), { start: "2026-12-07", end: "2026-12-13" });
});

test("filters saved orders by week and by one date", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");
  assert.deepEqual(
    filterHistory(orders, { week: "last", now, timeZone: "UTC" }).map((order) => order.pdfId),
    ["last-week"]
  );
  assert.deepEqual(
    filterHistory(orders, { date: "2026-12-26", now, timeZone: "UTC" }).map((order) => order.pdfId),
    ["this-week"]
  );
  assert.deepEqual(
    filterHistory(orders, { week: "all", now, timeZone: "UTC" }).map((order) => order.pdfId),
    ["this-week", "last-week", "older"]
  );
});

test("keeps an order out of history until download confirms it", () => {
  assert.equal(isConfirmedHistory({ confirmed: 0, productCount: 2 }), false);
  assert.equal(isConfirmedHistory({ confirmed: 1, productCount: 2 }), true);
  assert.equal(isConfirmedHistory({ confirmed: 1, productCount: 0 }), false);
});

test("groups an order by brand and keeps the PDF product count", () => {
  const groups = groupHistoryItems(orders[0].items);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].brand, "AS I AM");
  assert.equal(groups[0].items.length, 2);
  assert.equal(orders[0].items.length, 2);
});

test("groups history by calendar day and labels the date instead of the PDF", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");
  const days = groupHistoryByDay(orders, "UTC");
  assert.deepEqual(
    days.map((day) => day.key),
    ["2026-12-26", "2026-12-19", "2026-12-12"]
  );
  assert.equal(historyDayNumber(orders[1].orderedAt, "UTC"), "19");
  assert.equal(historyMonthShort(orders[1].orderedAt, "UTC"), "DEC");
  assert.equal(historyWeekdayDate(orders[1].orderedAt, "UTC"), "Sat 19 Dec");
  assert.equal(historyRelativeAge(orders[1].orderedAt, now, "UTC"), "1 week ago");
  assert.equal(historyDaySummary(days[0]), "1 order · 2 products · 2 units");
});
