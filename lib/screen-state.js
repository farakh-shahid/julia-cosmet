const SCREEN_KEY = "julia-cosmet-screen";
const SCREENS = new Set(["products", "table", "scan", "order", "preview", "history"]);

function readSavedScreen(storage) {
  const saved = storage?.getItem(SCREEN_KEY);
  return SCREENS.has(saved) ? saved : "table";
}

function saveScreen(storage, screen) {
  if (!storage || !SCREENS.has(screen)) return;
  storage.setItem(SCREEN_KEY, screen);
}

module.exports = { SCREEN_KEY, readSavedScreen, saveScreen };
