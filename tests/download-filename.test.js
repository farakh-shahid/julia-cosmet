const test = require("node:test");
const assert = require("node:assert/strict");
const { orderPdfDownloadFilename, filenameFromContentDisposition } = require("../lib/download-filename");

test("builds DEC_ORDER date and time in Asia/Karachi", () => {
  const instant = new Date("2026-12-23T16:15:00.000Z");
  assert.equal(orderPdfDownloadFilename(instant), "DEC_ORDER_23-12-2026_2115.pdf");
});

test("uses the Karachi calendar date across the UTC day boundary", () => {
  const instant = new Date("2026-12-22T20:30:00.000Z");
  assert.equal(orderPdfDownloadFilename(instant), "DEC_ORDER_23-12-2026_0130.pdf");
});

test("reads the download filename from Content-Disposition", () => {
  assert.equal(
    filenameFromContentDisposition('attachment; filename="DEC_ORDER_23-12-2026_2115.pdf"'),
    "DEC_ORDER_23-12-2026_2115.pdf"
  );
});
