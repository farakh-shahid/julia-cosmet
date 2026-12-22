const test = require("node:test");
const assert = require("node:assert/strict");
const { formatQuantity, parseQuantity } = require("../lib/quantity");

test("formats quantities as specified", () => {
  assert.equal(formatQuantity(1), "01");
  assert.equal(formatQuantity(2), "02");
  assert.equal(formatQuantity(5), "05");
  assert.equal(formatQuantity(10), "10");
  assert.equal(formatQuantity(100), "100");
});

test("rejects invalid quantities", () => {
  assert.equal(parseQuantity("0").ok, false);
  assert.equal(parseQuantity("-1").ok, false);
  assert.equal(parseQuantity("1.5").ok, false);
  assert.equal(parseQuantity("abc").ok, false);
  assert.equal(parseQuantity("1").formatted, "01");
});
