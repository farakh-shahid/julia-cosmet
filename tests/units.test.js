const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeOzText } = require("../lib/units");
const { searchManual } = require("../lib/match");

test("turns OCR 0z sizes back into oz", () => {
  assert.equal(normalizeOzText("Setting Foam 80z"), "Setting Foam 8oz");
  assert.equal(normalizeOzText("Leave In Conditioner 120z"), "Leave In Conditioner 12oz");
  assert.equal(normalizeOzText("Edge Gel 7.50z"), "Edge Gel 7.5oz");
  assert.equal(normalizeOzText("Body Oil 250ml"), "Body Oil 250ml");
  assert.equal(normalizeOzText("Cocoa Butter Cream Jar 1602"), "Cocoa Butter Cream Jar 16oz");
  assert.equal(normalizeOzText("Cocoa Butter Lotion 3202"), "Cocoa Butter Lotion 32oz");
  assert.equal(normalizeOzText("5n1 Wonder Spray 8o0z"), "5n1 Wonder Spray 8oz");
  assert.equal(normalizeOzText("Baby Blue 4o0z"), "Baby Blue 4oz");
  assert.equal(normalizeOzText("Eyelash Glue Black 20z__"), "Eyelash Glue Black 2oz__");
  assert.equal(normalizeOzText("Shaper plus Hair Spray 10.5 0z"), "Shaper plus Hair Spray 10.5oz");
  assert.equal(normalizeOzText("Intensive Coconut Butter Creme 750z"), "Intensive Coconut Butter Creme 7.5oz");
  assert.equal(normalizeOzText("Intensive Coconut Buter Créme 75oz"), "Intensive Coconut Buter Créme 7.5oz");
  assert.equal(normalizeOzText("Sulfate Free Moisture Soft Shampoo 13502"), "Sulfate Free Moisture Soft Shampoo 13.5oz");
  assert.equal(normalizeOzText("Leave In Conditioner 12502"), "Leave In Conditioner 12.5oz");
  assert.equal(normalizeOzText("Your Curly Smoothie t202"), "Your Curly Smoothie 12oz");
  assert.equal(normalizeOzText("Braiding Gel Peppermint So0z (2 DOZ)"), "Braiding Gel Peppermint 5oz (2 DOZ)");
  assert.equal(normalizeOzText("Hair Spray 10oz"), "Hair Spray 10oz");
  assert.equal(normalizeOzText("Shampoo 15oz"), "Shampoo 15oz");
  assert.equal(normalizeOzText("Argan Oil Intensive Treat 1.75oz"), "Argan Oil Intensive Treat 1.75oz");
  assert.equal(normalizeOzText("Argan Oil Intensive Treat 1.7.5oz"), "Argan Oil Intensive Treat 1.75oz");
  assert.equal(normalizeOzText("Wave Gel Regular 4 0oz"), "Wave Gel Regular 10oz");
});

test("exact product code search returns only that code", () => {
  const products = [
    { id: "1", product_code: "MSH11", product_name: "Glycerine With Rose Water 250ml", brand: "HAIRTEX", search_text: "MSH11 Glycerine" },
    { id: "2", product_code: "MSH12", product_name: "Glycerine Liquid 250ml", brand: "HAIRTEX", search_text: "MSH12 Glycerine" },
    { id: "3", product_code: "KE26", product_name: "Oil Moisturizer 8oz", brand: "", search_text: "KE26 8oz" },
    { id: "4", product_code: "WH13", product_name: "Sample Exact Code 8oz", brand: "", search_text: "WH13 Sample" },
  ];
  const hits = searchManual(products, "MSH11", 8);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, "1");
  const codeHits = searchManual(products, "WH13", 8);
  assert.equal(codeHits.length, 1);
  assert.equal(codeHits[0].product_code, "WH13");
});

test("8oz search matches products stored as 80z", () => {
  const products = [
    { id: "1", product_code: "AFR13", product_name: "Soft All Over Multi Use Oil 80z", brand: "", search_text: "AFR13 Soft All Over Multi Use Oil 80z" },
    { id: "2", product_code: "MSH11", product_name: "Glycerine With Rose Water 250ml", brand: "", search_text: "MSH11" },
    { id: "3", product_code: "AFR75", product_name: "Curl Custard 15oz", brand: "", search_text: "AFR75 Curl Custard 15oz" },
  ];
  const hits = searchManual(products, "8oz", 8);
  assert.equal(hits[0].id, "1");
  assert.equal(hits.some((hit) => hit.id === "3"), false);
});

test("7.5oz search does not match 15oz or 27.5oz", () => {
  const products = [
    { id: "1", product_code: "AFR104", product_name: "Intensive Coconut Butter Creme 7.5oz", brand: "", search_text: "AFR104 7.5oz" },
    { id: "2", product_code: "AFR75", product_name: "Curl Custard 15oz", brand: "", search_text: "AFR75 15oz" },
    { id: "3", product_code: "MN26", product_name: "Herbal Gro Shampoo 27.5oz", brand: "", search_text: "MN26 27.5oz" },
  ];
  const hits = searchManual(products, "7.5oz", 8);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, "1");
});
