const test = require("node:test");
const assert = require("node:assert/strict");
const { groupDigitalLines } = require("../lib/pdf-render");

test("keeps products from separate columns on separate lines", () => {
  const items = [
    { text: "AFR04R", x0: 40, x1: 80, y0: 100, y1: 112, baseline: 110 },
    { text: "Organic Relaxer Kit Regular", x0: 84, x1: 220, y0: 100, y1: 112, baseline: 110 },
    { text: "AFR69", x0: 260, x1: 300, y0: 100, y1: 112, baseline: 110 },
    { text: "Honey Extra Hold Setting Foam 8oz", x0: 304, x1: 430, y0: 100, y1: 112, baseline: 110 },
  ];
  const columns = [
    { x0: 20, x1: 240 },
    { x0: 250, x1: 460 },
  ];
  const lines = groupDigitalLines(items, columns);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, "AFR04R Organic Relaxer Kit Regular");
  assert.equal(lines[1].text, "AFR69 Honey Extra Hold Setting Foam 8oz");
});
