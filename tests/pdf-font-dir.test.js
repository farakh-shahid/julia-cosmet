const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { standardFontPath } = require("../lib/pdf-render");

test("finds PDF stamp fonts from the app directory used on deploy", () => {
  const fontPath = standardFontPath("LiberationSans-Bold.ttf");
  assert.equal(fs.existsSync(fontPath), true);
  assert.equal(fontPath, path.join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts", "LiberationSans-Bold.ttf"));
});
