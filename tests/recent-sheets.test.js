const test = require("node:test");
const assert = require("node:assert/strict");
const { rememberRecentSheet, readRecentSheets, recentSheetAge } = require("../lib/recent-sheets");
const { pdfLimitError, MAX_PDF_BYTES } = require("../lib/pdf-limit");

function memoryStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
  };
}

test("keeps the latest order sheet first", () => {
  const storage = memoryStorage();
  rememberRecentSheet(storage, { id: "a", name: "one.pdf", pageCount: 3, productCount: 18 });
  rememberRecentSheet(storage, { id: "b", name: "two.pdf", pageCount: 3, productCount: 17 });
  rememberRecentSheet(storage, { id: "a", name: "one.pdf", pageCount: 3, productCount: 18 });
  assert.deepEqual(readRecentSheets(storage).map((item) => item.id), ["a", "b"]);
});

test("describes how long ago a sheet was used", () => {
  const now = Date.parse("2026-12-26T00:00:00.000Z");
  assert.equal(recentSheetAge("2026-12-26T00:00:00.000Z", now), "Today");
  assert.equal(recentSheetAge("2026-12-19T00:00:00.000Z", now), "Last week");
  assert.equal(recentSheetAge("2026-12-12T00:00:00.000Z", now), "2 weeks ago");
});

test("rejects a PDF larger than 30 MB", () => {
  assert.equal(pdfLimitError({ name: "sheet.pdf", type: "application/pdf", size: MAX_PDF_BYTES }), "");
  assert.equal(pdfLimitError({ name: "sheet.pdf", type: "application/pdf", size: MAX_PDF_BYTES + 1 }), "PDF must be 30 MB or smaller.");
  assert.equal(pdfLimitError({ name: "sheet.txt", type: "text/plain", size: 10 }), "Choose a PDF file.");
});
