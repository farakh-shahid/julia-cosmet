const test = require("node:test");
const assert = require("node:assert/strict");
const { SCREEN_KEY, readSavedScreen, saveScreen } = require("../lib/screen-state");

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
  };
}

test("reopens the tab the user last selected", () => {
  const storage = memoryStorage();
  saveScreen(storage, "order");
  assert.equal(storage.getItem(SCREEN_KEY), "order");
  assert.equal(readSavedScreen(storage), "order");
});

test("falls back to the table tab when the saved tab is missing or unknown", () => {
  assert.equal(readSavedScreen(memoryStorage()), "table");
  assert.equal(readSavedScreen(memoryStorage({ [SCREEN_KEY]: "unknown" })), "table");
});

test("reopens the history tab when that was the last selected tab", () => {
  const storage = memoryStorage();
  saveScreen(storage, "history");
  assert.equal(readSavedScreen(storage), "history");
});
