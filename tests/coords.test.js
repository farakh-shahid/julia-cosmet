const test = require("node:test");
const assert = require("node:assert/strict");
const { imageBoxToPdf } = require("../lib/coords");

test("converts image box to PDF bottom-left coordinates", () => {
  const page = { renderWidth: 1190, renderHeight: 1684, pdfWidth: 595, pdfHeight: 842 };
  const box = { x: 100, y: 200, w: 40, h: 20 };
  const pdf = imageBoxToPdf(box, page);
  assert.equal(pdf.x, 50);
  assert.equal(pdf.w, 20);
  assert.equal(pdf.h, 10);
  assert.equal(pdf.y, 842 - 110);
});
