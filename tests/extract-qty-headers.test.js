const test = require("node:test");
const assert = require("node:assert/strict");
const { extractProductsFromPage, findQtyHeaders } = require("../lib/extract");

function layoutWith(columns, width = 1800, heightOrLines = 1200, vLines = []) {
  const height = Array.isArray(heightOrLines) ? 1200 : heightOrLines;
  const lines = Array.isArray(heightOrLines) ? heightOrLines : vLines;
  return {
    width,
    height,
    data: Buffer.alloc(width * height, 255),
    vLines: lines,
    columns,
  };
}

test("still finds QUANTITY when other headers sit on the same row", () => {
  const headers = findQtyHeaders([
    { text: "DESCRIPTION", x0: 200, x1: 360, y0: 180, y1: 200 },
    { text: "SIZE", x0: 861, x1: 916, y0: 180, y1: 200 },
    { text: "QUANTITY", x0: 1381, x1: 1508, y0: 180, y1: 200 },
    { text: "EXTENSION", x0: 1560, x1: 1700, y0: 180, y1: 200 },
  ]);
  assert.equal(headers.length, 1);
  assert.equal(headers[0].text, "QUANTITY");
});

test("finds QUANTITY headers and ignores ORDER FORM titles", () => {
  const headers = findQtyHeaders([
    { text: "WHOLESALE ORDER FORM", x0: 900, x1: 1400, y0: 20, y1: 40 },
    { text: "QUANTITY", x0: 1190, x1: 1310, y0: 200, y1: 220 },
    { text: "COST", x0: 1440, x1: 1500, y0: 200, y1: 220 },
    { text: "TOTAL", x0: 1640, x1: 1720, y0: 200, y1: 220 },
  ]);
  assert.equal(headers.length, 1);
  assert.equal(headers[0].text, "QUANTITY");
});

test("moves a fallback quantity box off TOTAL and onto the QUANTITY header", () => {
  const layout = layoutWith([
    { x0: 70, x1: 1760, role: "item", qty: { x: 1578, w: 146 }, hLines: [], lines: [] },
  ]);
  const items = [
    { text: "QUANTITY", x0: 1192, x1: 1312, y0: 200, y1: 220 },
    { text: "COST", x0: 1441, x1: 1507, y0: 200, y1: 220 },
    { text: "TOTAL", x0: 1643, x1: 1719, y0: 200, y1: 220 },
  ];
  const lines = [
    { text: "BRAZILIAN BLOWOUT ORIGINAL 34 oz", bbox: { x0: 200, y0: 260, x1: 900, y1: 280 } },
  ];
  const products = extractProductsFromPage({ ocr: { lines }, layout, pageNumber: 1, items });
  assert.equal(products.length, 1);
  assert.ok(products[0].quantityBox.x >= 1160 && products[0].quantityBox.x < 1400);
  assert.ok(products[0].quantityBox.x + products[0].quantityBox.w <= 1441);
});

test("uses the QUANTITY header that sits above each table section", () => {
  const layout = layoutWith([
    { x0: 70, x1: 1760, role: "item", qty: { x: 1578, w: 146 }, hLines: [], lines: [] },
  ]);
  const items = [
    { text: "QUANTITY", x0: 1195, x1: 1314, y0: 200, y1: 220 },
    { text: "COST", x0: 1440, x1: 1507, y0: 200, y1: 220 },
    { text: "TOTAL", x0: 1643, x1: 1720, y0: 200, y1: 220 },
    { text: "QUANTITY", x0: 1143, x1: 1262, y0: 500, y1: 520 },
    { text: "COST", x0: 1307, x1: 1373, y0: 500, y1: 520 },
    { text: "TOTAL", x0: 1649, x1: 1725, y0: 500, y1: 520 },
  ];
  const lines = [
    { text: "IONIC CLEANSER 16 oz", bbox: { x0: 200, y0: 250, x1: 800, y1: 270 } },
    { text: "VOLUME SHAMPOO 12 oz", bbox: { x0: 200, y0: 560, x1: 800, y1: 580 } },
  ];
  const products = extractProductsFromPage({ ocr: { lines }, layout, pageNumber: 1, items });
  assert.equal(products.length, 2);
  assert.ok(products[0].quantityBox.x >= 1160);
  assert.ok(products[1].quantityBox.x >= 1100 && products[1].quantityBox.x < 1160);
});

test("writes Pulse-style quantities under Qty rather than Line total", () => {
  const layout = layoutWith([
    { x0: 70, x1: 1760, role: "item", qty: { x: 1578, w: 146 }, hLines: [], lines: [] },
  ]);
  const items = [
    { text: "Price", x0: 1262, x1: 1315, y0: 300, y1: 320 },
    { text: "Qty", x0: 1377, x1: 1413, y0: 300, y1: 320 },
    { text: "Line total", x0: 1608, x1: 1705, y0: 300, y1: 320 },
  ];
  const lines = [
    { text: "Raw honey 500 g, case of 12", bbox: { x0: 120, y0: 360, x1: 700, y1: 380 } },
  ];
  const products = extractProductsFromPage({ ocr: { lines }, layout, pageNumber: 1, items });
  assert.equal(products.length, 1);
  assert.ok(products[0].quantityBox.x >= 1340 && products[0].quantityBox.x < 1500);
  assert.ok(products[0].quantityBox.x + products[0].quantityBox.w < 1608);
});

test("moves Formula quantity boxes from SIZE onto QUANTITY ORDERED", () => {
  const layout = layoutWith(
    [
      { x0: 81, x1: 954, role: "item", qty: { x: 822, w: 132 }, hLines: [], lines: [81, 822, 954] },
      { x0: 954, x1: 1133, role: "price", qty: null, hLines: [], lines: [954, 1133] },
      { x0: 954, x1: 1215, role: "item", qty: { x: 1133, w: 82 }, hLines: [], lines: [954, 1215] },
    ],
    1836,
    [81, 822, 954, 1133, 1215, 1377, 1512, 1781]
  );
  const items = [
    { text: "SIZE", x0: 861, x1: 916, y0: 180, y1: 200 },
    { text: "QUANTITY", x0: 1381, x1: 1508, y0: 170, y1: 190 },
    { text: "ORDERED", x0: 1382, x1: 1507, y0: 200, y1: 220 },
    { text: "EXTENSION", x0: 1560, x1: 1700, y0: 180, y1: 200 },
  ];
  const lines = [
    { text: "SPECTRUM LETS DRED Bees wax 4 oz.", bbox: { x0: 100, y0: 250, x1: 700, y1: 270 } },
  ];
  const products = extractProductsFromPage({ ocr: { lines }, layout, pageNumber: 1, items });
  assert.equal(products.length, 1);
  assert.ok(products[0].quantityBox.x >= 1360 && products[0].quantityBox.x < 1520);
});

test("keeps an already aligned QTY/PCS box and three HAZ quantity columns", () => {
  const afro = layoutWith(
    [
      { x0: 54, x1: 434, role: "brand", qty: null, hLines: [], lines: [54, 434] },
      { x0: 434, x1: 1391, role: "item", qty: { x: 1581, w: 132 }, hLines: [], lines: [434, 1581] },
      { x0: 1391, x1: 1581, role: "price", qty: null, hLines: [], lines: [1391, 1581] },
    ],
    1786,
    [54, 434, 1391, 1581, 1713]
  );
  const afroProducts = extractProductsFromPage({
    ocr: {
      lines: [{ text: "JAMAICAN SHAMPOO 16oz", bbox: { x0: 460, y0: 220, x1: 900, y1: 240 } }],
    },
    layout: afro,
    pageNumber: 1,
    items: [{ text: "QTY / PCS", x0: 1587, x1: 1698, y0: 160, y1: 180 }],
  });
  assert.equal(afroProducts[0].quantityBox.x, 1581);

  const haz = layoutWith(
    [
      { x0: 42, x1: 598, role: "item", qty: { x: 510, w: 88 }, hLines: [], lines: [42, 598] },
      { x0: 741, x1: 1168, role: "item", qty: { x: 1081, w: 87 }, hLines: [], lines: [741, 1168] },
      { x0: 1311, x1: 1739, role: "item", qty: { x: 1651, w: 88 }, hLines: [], lines: [1311, 1739] },
    ],
    1786,
    [42, 170, 510, 598, 741, 1081, 1168, 1311, 1651, 1739]
  );
  const hazProducts = extractProductsFromPage({
    ocr: {
      lines: [
        { text: "HAZ - HS050 Hand Sanitizer 50ml", bbox: { x0: 180, y0: 580, x1: 480, y1: 600 } },
        { text: "AD-110 Darkest Brown 2oz", bbox: { x0: 760, y0: 580, x1: 1040, y1: 600 } },
        { text: "AP-T Permanent Tray 2oz", bbox: { x0: 1330, y0: 580, x1: 1600, y1: 600 } },
      ],
    },
    layout: haz,
    pageNumber: 1,
    items: [
      { text: "QTY", x0: 535, x1: 574, y0: 540, y1: 556 },
      { text: "QTY", x0: 1105, x1: 1144, y0: 540, y1: 556 },
      { text: "QTY", x0: 1676, x1: 1715, y0: 540, y1: 556 },
    ],
  });
  assert.deepEqual(
    hazProducts.map((product) => product.quantityBox.x),
    [510, 1081, 1651]
  );
});

test("leaves DEC geometry unchanged when the sheet has no quantity header", () => {
  const layout = layoutWith(
    [
      { x0: 85, x1: 607, role: "item", qty: { x: 538, w: 69 }, hLines: [], lines: [85, 607] },
      { x0: 607, x1: 1140, role: "item", qty: { x: 1072, w: 68 }, hLines: [], lines: [607, 1140] },
      { x0: 1140, x1: 1693, role: "item", qty: { x: 1615, w: 78 }, hLines: [], lines: [1140, 1693] },
    ],
    1786,
    [85, 106, 119, 538, 607, 630, 1072, 1140, 1173, 1615, 1693]
  );
  const products = extractProductsFromPage({
    ocr: {
      lines: [
        { text: "AFR69 Honey Extra Hold Setting Foam 8oz", bbox: { x0: 90, y0: 200, x1: 500, y1: 220 } },
        { text: "KE26 Oil Moisturizer With Jojoba Oil 8oz", bbox: { x0: 620, y0: 200, x1: 1040, y1: 220 } },
      ],
    },
    layout,
    pageNumber: 1,
    items: [{ text: "ORDER FORM", x0: 1400, x1: 1600, y0: 40, y1: 60 }],
  });
  assert.deepEqual(
    products.map((product) => product.quantityBox.x),
    [538, 1072]
  );
});

test("extracts Freezeframe-style products that have a QTY header but no size", () => {
  const layout = layoutWith([
    { x0: 70, x1: 1714, role: "item", qty: { x: 1535, w: 142 }, hLines: [], lines: [] },
  ]);
  const items = [
    { text: "Category", x0: 140, x1: 220, y0: 400, y1: 418 },
    { text: "QTY", x0: 1606, x1: 1660, y0: 400, y1: 418 },
  ];
  const lines = [
    { text: "freezeframe REVITALEYES", bbox: { x0: 280, y0: 450, x1: 620, y1: 470 } },
    { text: "freezeframe BOOST", bbox: { x0: 280, y0: 490, x1: 560, y1: 510 } },
  ];
  const products = extractProductsFromPage({ ocr: { lines }, layout, pageNumber: 1, items });
  assert.equal(products.length, 2);
  assert.ok(products.every((product) => product.quantityBox.x >= 1560));
});
