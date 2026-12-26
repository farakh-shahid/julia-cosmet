const RECENT_SHEETS_KEY = "julia-cosmet-recent-sheets";
const RECENT_SHEETS_LIMIT = 6;

function readRecentSheets(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(RECENT_SHEETS_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && item.id && item.name).slice(0, RECENT_SHEETS_LIMIT);
  } catch {
    return [];
  }
}

function rememberRecentSheet(storage, sheet) {
  if (!sheet?.id || !sheet?.name) return readRecentSheets(storage);
  const next = [
    {
      id: sheet.id,
      name: sheet.name,
      pageCount: Number(sheet.pageCount) || 0,
      productCount: Number(sheet.productCount) || 0,
      savedAt: sheet.savedAt || new Date().toISOString(),
    },
    ...readRecentSheets(storage).filter((item) => item.id !== sheet.id),
  ].slice(0, RECENT_SHEETS_LIMIT);
  storage.setItem(RECENT_SHEETS_KEY, JSON.stringify(next));
  return next;
}

function forgetRecentSheet(storage, id) {
  const next = readRecentSheets(storage).filter((item) => item.id !== id);
  storage.setItem(RECENT_SHEETS_KEY, JSON.stringify(next));
  return next;
}

function recentSheetAge(savedAt, now = Date.now()) {
  const then = Date.parse(savedAt);
  if (!Number.isFinite(then)) return "";
  const days = Math.max(0, Math.floor((now - then) / 86400000));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "Last week";
  const weeks = Math.floor(days / 7);
  return `${weeks} weeks ago`;
}

module.exports = {
  RECENT_SHEETS_KEY,
  readRecentSheets,
  rememberRecentSheet,
  forgetRecentSheet,
  recentSheetAge,
};
