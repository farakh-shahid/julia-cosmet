const test = require("node:test");
const assert = require("node:assert/strict");
const { detectColumns, extractProductsFromPage } = require("../lib/extract");

test("splits a left brand column from the item and qty columns", () => {
  const columns = detectColumns([36, 290, 927, 1054, 1142], 1191);
  assert.equal(columns[0].role, "brand");
  assert.equal(columns[0].x0, 36);
  assert.equal(columns[0].x1, 290);
  assert.equal(columns.find((column) => column.role === "item")?.qty.x, 1054);
});

test("puts quantity in the empty column when the neighboring column already has prices", () => {
  const columns = detectColumns([54, 435, 1391, 1581, 1713], 1786, [0.11, 0.45, 0.45, 0.06]);
  const item = columns.find((column) => column.role === "item");
  const price = columns.find((column) => column.role === "price");
  assert.equal(item.qty.x, 1581);
  assert.equal(item.qty.w, 132);
  assert.equal(price.x0, 1391);
  assert.equal(price.x1, 1581);
});

test("keeps DEC-style product columns without a brand split", () => {
  const columns = detectColumns([85, 106, 119, 538, 607, 630, 1072, 1141, 1173, 1615, 1693], 1786);
  assert.equal(columns.length, 3);
  assert.ok(columns.every((column) => column.role === "item"));
});

test("ignores price-column lines and keeps the product in its brand cell", () => {
  const layout = {
    width: 1786,
    height: 800,
    data: Buffer.alloc(1786 * 800, 255),
    columns: [
      { x0: 54, x1: 435, role: "brand", qty: null, hLines: [100, 220], lines: [54, 435] },
      { x0: 435, x1: 1391, role: "item", qty: { x: 1581, w: 132 }, hLines: [100, 140, 180, 220], lines: [435, 1391] },
      { x0: 1391, x1: 1581, role: "price", qty: null, hLines: [100, 140, 180, 220], lines: [1391, 1581] },
    ],
  };
  const lines = [
    { text: "SHEA MOISTURE", bbox: { x0: 140, y0: 150, x1: 280, y1: 168 } },
    { text: "JAMAICAN SHAMPOO 16oz", bbox: { x0: 460, y0: 108, x1: 900, y1: 128 } },
    { text: "54.99", bbox: { x0: 1526, y0: 108, x1: 1578, y1: 128 } },
    { text: "COCONUT MOUSSE 7.5oz", bbox: { x0: 460, y0: 188, x1: 900, y1: 208 } },
    { text: "59.99", bbox: { x0: 1526, y0: 188, x1: 1578, y1: 208 } },
  ];
  const products = extractProductsFromPage({ ocr: { lines }, layout, pageNumber: 1 });
  assert.deepEqual(
    products.map((product) => [product.brand, product.productName, product.quantityBox.x]),
    [
      ["SHEA MOISTURE", "JAMAICAN SHAMPOO 16oz", 1581],
      ["SHEA MOISTURE", "COCONUT MOUSSE 7.5oz", 1581],
    ]
  );
});

test("assigns products to the brand cell they sit in, including rows above a centered label", () => {
  const layout = {
    width: 1200,
    height: 800,
    data: Buffer.alloc(1200 * 800, 255),
    columns: [
      { x0: 36, x1: 290, role: "brand", qty: null, hLines: [100, 220, 340], lines: [36, 290] },
      { x0: 290, x1: 1054, role: "item", qty: { x: 927, w: 127 }, hLines: [100, 140, 180, 220, 260, 300, 340], lines: [290, 927, 1054] },
    ],
  };
  const lines = [
    { text: "SHEA MOISTURE", bbox: { x0: 80, y0: 150, x1: 220, y1: 168 } },
    { text: "JAMAICAN SHAMPOO 16oz", bbox: { x0: 310, y0: 108, x1: 700, y1: 128 } },
    { text: "COCONUT MOUSSE 7.5oz", bbox: { x0: 310, y0: 188, x1: 700, y1: 208 } },
    { text: "CAMILLE ROSE", bbox: { x0: 90, y0: 270, x1: 210, y1: 288 } },
    { text: "CURL MAKER 12oz", bbox: { x0: 310, y0: 228, x1: 620, y1: 248 } },
    { text: "FRESH CURL 8oz", bbox: { x0: 310, y0: 308, x1: 620, y1: 328 } },
  ];
  const products = extractProductsFromPage({ ocr: { lines }, layout, pageNumber: 1 });
  assert.deepEqual(
    products.map((product) => [product.brand, product.productName]),
    [
      ["SHEA MOISTURE", "JAMAICAN SHAMPOO 16oz"],
      ["SHEA MOISTURE", "COCONUT MOUSSE 7.5oz"],
      ["CAMILLE ROSE", "CURL MAKER 12oz"],
      ["CAMILLE ROSE", "FRESH CURL 8oz"],
    ]
  );
});
