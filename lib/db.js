const Database = require("better-sqlite3");
const { DB_PATH, ensureDirs } = require("./paths");

let db;

function getDb() {
  if (db) return db;
  ensureDirs();
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS pdfs (
      id TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      page_count INTEGER DEFAULT 0,
      status TEXT NOT NULL,
      progress_page INTEGER DEFAULT 0,
      progress_message TEXT DEFAULT '',
      product_count INTEGER DEFAULT 0,
      error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pdf_pages (
      pdf_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      image_path TEXT NOT NULL,
      render_width INTEGER NOT NULL,
      render_height INTEGER NOT NULL,
      pdf_width REAL NOT NULL,
      pdf_height REAL NOT NULL,
      rotation INTEGER DEFAULT 0,
      PRIMARY KEY (pdf_id, page_number)
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      pdf_id TEXT NOT NULL,
      product_code TEXT,
      product_name TEXT NOT NULL,
      brand TEXT,
      size_variant TEXT,
      page_number INTEGER NOT NULL,
      text_x REAL,
      text_y REAL,
      text_w REAL,
      text_h REAL,
      qty_x REAL,
      qty_y REAL,
      qty_w REAL,
      qty_h REAL,
      qty_pdf_x REAL,
      qty_pdf_y REAL,
      qty_pdf_w REAL,
      qty_pdf_h REAL,
      box_status TEXT NOT NULL DEFAULT 'detected',
      current_quantity TEXT,
      search_text TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      pdf_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      formatted_quantity TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (pdf_id, product_id)
    );

    CREATE INDEX IF NOT EXISTS idx_products_pdf ON products(pdf_id);

    CREATE TABLE IF NOT EXISTS order_history (
      pdf_id TEXT PRIMARY KEY,
      pdf_name TEXT NOT NULL,
      ordered_at TEXT NOT NULL,
      product_count INTEGER NOT NULL,
      confirmed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS order_history_items (
      pdf_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      brand TEXT,
      size_variant TEXT,
      quantity INTEGER NOT NULL,
      formatted_quantity TEXT NOT NULL,
      page_number INTEGER,
      PRIMARY KEY (pdf_id, product_id)
    );
  `);
  const historyColumns = db.prepare("PRAGMA table_info(order_history)").all();
  if (!historyColumns.some((column) => column.name === "confirmed")) {
    db.exec("ALTER TABLE order_history ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0");
  }
  return db;
}

module.exports = { getDb };
