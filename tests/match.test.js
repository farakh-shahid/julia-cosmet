const test = require("node:test");
const assert = require("node:assert/strict");
const { usefulOcrText, extractBarcodeDigits } = require("../lib/ocr-text");
const { searchProducts, searchManual } = require("../lib/match");

test("cleans noisy OCR into searchable words", () => {
  const cleaned = usefulOcrText("= | Cocoa BUTTE PN fh SOFTENS ORIGINAL soLID FORMUMA");
  assert.match(cleaned, /cocoa/);
  assert.match(cleaned, /butte/);
  assert.match(cleaned, /solid/);
});

test("ranks a solid cocoa butter jar above cocoa lip balm", () => {
  const products = [
    { id: "jar", product_code: "PA01", product_name: "Cocoa Butter Jar 100g", brand: "PALMER'S", search_text: "PA01 Cocoa Butter Jar 100g" },
    { id: "balm", product_code: "PA59", product_name: "Cocoa Butter Lip Balm", brand: "PALMER'S", search_text: "PA59 Cocoa Butter Lip Balm" },
    { id: "cream", product_code: "MX05", product_name: "Cocoa Butter Lemon Cream 500ml", brand: "AMERICAN DREAM", search_text: "MX05 Cocoa Butter Lemon Cream" },
  ];
  const hits = searchProducts(
    products,
    "cocoa butte solid formu balm repair marks",
    3
  );
  assert.equal(hits[0].id, "jar");
  assert.notEqual(hits[0].id, "balm");
});

test("ranks cocoa butter jar above unrelated butter products", () => {
  const products = [
    { id: "1", product_code: "MSQ02", product_name: "Cocoa Butter Cream Jar 16oz", brand: "PALMER'S", search_text: "MSQ02 Cocoa Butter Cream Jar 16oz" },
    { id: "2", product_code: "TH02", product_name: "Shea Body Butter Vanilla", brand: "TREE HUT", search_text: "TH02 Shea Body Butter Vanilla" },
    { id: "3", product_code: "AFR62", product_name: "Kids Organic Shea Butter Shampoo", brand: "AFRICA'S BEST", search_text: "AFR62 Shea Butter Shampoo" },
  ];
  const hits = searchProducts(products, "cocoa butte skin tone softens original solid formula", 3);
  assert.equal(hits[0].id, "1");
  assert.equal(hits.some((hit) => hit.id === "2"), false);
});

test("manual search finds partial brand text and product codes", () => {
  const products = [
    { id: "1", product_code: "CH07", product_name: "Iron Guard", brand: "cHINFRA", search_text: "CH07 Iron Guard cHINFRA" },
    { id: "2", product_code: "KE26", product_name: "Oil Moisturizer", brand: "KeraCare", search_text: "KE26 Oil Moisturizer" },
  ];
  assert.equal(searchManual(products, "infra", 5)[0].id, "1");
  assert.equal(searchManual(products, "CH07", 5)[0].id, "1");
  assert.equal(searchManual(products, "KE26", 5)[0].id, "2");
  assert.equal(searchManual(products, "palmers", 5).length, 0);
});

test("manual search ignores apostrophes and close spellings", () => {
  const products = [
    { id: "1", product_code: "PA29", product_name: "Cocoa Butter Body Oil", brand: "PALMER'S BODY OIL", search_text: "PA29 Cocoa Butter Body Oil PALMER'S" },
    { id: "2", product_code: "FA23", product_name: "Aloe Polisher Spray", brand: "FANTASIA", search_text: "FA23 Aloe Polisher Spray" },
    { id: "3", product_code: "MS098", product_name: "Aloe Shampoo", brand: "", search_text: "MS098 Aloe Shampoo" },
  ];
  assert.equal(searchManual(products, "palmers cocoa", 5)[0].id, "1");
  assert.equal(searchManual(products, "Aloe Polishere", 5)[0].id, "2");
});

test("extracts barcode digit runs when present", () => {
  assert.deepEqual(extractBarcodeDigits("code 1018114008 end"), ["1018114008"]);
});
