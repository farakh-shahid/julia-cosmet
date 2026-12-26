const { usePostgres } = require("./cloud");
const { getDb } = require("./db");
const { normalizeProductFields } = require("./units");

let sqlClient = null;
let schemaReady = null;

function sql() {
  if (!sqlClient) {
    const { neon } = require("@neondatabase/serverless");
    sqlClient = neon(process.env.DATABASE_URL, { fetchOptions: { cache: "no-store" } });
  }
  return sqlClient;
}

async function ensurePostgres() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const db = sql();
      await db`CREATE TABLE IF NOT EXISTS pdfs (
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
      )`;
      await db`CREATE TABLE IF NOT EXISTS pdf_pages (
        pdf_id TEXT NOT NULL,
        page_number INTEGER NOT NULL,
        image_path TEXT NOT NULL,
        render_width INTEGER NOT NULL,
        render_height INTEGER NOT NULL,
        pdf_width DOUBLE PRECISION NOT NULL,
        pdf_height DOUBLE PRECISION NOT NULL,
        rotation INTEGER DEFAULT 0,
        PRIMARY KEY (pdf_id, page_number)
      )`;
      await db`CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        pdf_id TEXT NOT NULL,
        product_code TEXT,
        product_name TEXT NOT NULL,
        brand TEXT,
        size_variant TEXT,
        page_number INTEGER NOT NULL,
        text_x DOUBLE PRECISION,
        text_y DOUBLE PRECISION,
        text_w DOUBLE PRECISION,
        text_h DOUBLE PRECISION,
        qty_x DOUBLE PRECISION,
        qty_y DOUBLE PRECISION,
        qty_w DOUBLE PRECISION,
        qty_h DOUBLE PRECISION,
        qty_pdf_x DOUBLE PRECISION,
        qty_pdf_y DOUBLE PRECISION,
        qty_pdf_w DOUBLE PRECISION,
        qty_pdf_h DOUBLE PRECISION,
        box_status TEXT NOT NULL DEFAULT 'detected',
        current_quantity TEXT,
        search_text TEXT NOT NULL
      )`;
      await db`CREATE TABLE IF NOT EXISTS order_items (
        pdf_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        formatted_quantity TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (pdf_id, product_id)
      )`;
      await db`CREATE INDEX IF NOT EXISTS idx_products_pdf ON products(pdf_id)`;
      await db`CREATE TABLE IF NOT EXISTS order_history (
        pdf_id TEXT PRIMARY KEY,
        pdf_name TEXT NOT NULL,
        ordered_at TEXT NOT NULL,
        product_count INTEGER NOT NULL,
        confirmed INTEGER NOT NULL DEFAULT 0
      )`;
      await db`ALTER TABLE order_history ADD COLUMN IF NOT EXISTS confirmed INTEGER NOT NULL DEFAULT 0`;
      await db`CREATE TABLE IF NOT EXISTS order_history_items (
        pdf_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        brand TEXT,
        size_variant TEXT,
        quantity INTEGER NOT NULL,
        formatted_quantity TEXT NOT NULL,
        page_number INTEGER,
        PRIMARY KEY (pdf_id, product_id)
      )`;
    })();
  }
  await schemaReady;
}

function sqlite() {
  return getDb();
}

async function getPdf(id) {
  if (!usePostgres()) return sqlite().prepare("SELECT * FROM pdfs WHERE id = ?").get(id) || null;
  await ensurePostgres();
  const rows = await sql()`SELECT * FROM pdfs WHERE id = ${id}`;
  return rows[0] || null;
}

async function insertPdf(row) {
  if (!usePostgres()) {
    sqlite()
      .prepare(
        `INSERT INTO pdfs (id, original_name, file_path, status, progress_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(row.id, row.original_name, row.file_path, row.status, row.progress_message, row.created_at);
    return;
  }
  await ensurePostgres();
  await sql()`INSERT INTO pdfs (id, original_name, file_path, status, progress_message, created_at)
    VALUES (${row.id}, ${row.original_name}, ${row.file_path}, ${row.status}, ${row.progress_message}, ${row.created_at})`;
}

async function updatePdf(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  if (!usePostgres()) {
    const sqlText = `UPDATE pdfs SET ${keys.map((key) => `${key} = @${key}`).join(", ")} WHERE id = @id`;
    sqlite().prepare(sqlText).run({ id, ...fields });
    return;
  }
  await ensurePostgres();
  const allowed = new Set([
    "original_name",
    "file_path",
    "page_count",
    "status",
    "progress_page",
    "progress_message",
    "product_count",
    "error",
  ]);
  for (const key of keys) {
    if (!allowed.has(key)) throw new Error("Unsupported PDF field.");
  }
  const db = sql();
  if (fields.page_count !== undefined) await db`UPDATE pdfs SET page_count = ${fields.page_count} WHERE id = ${id}`;
  if (fields.status !== undefined) await db`UPDATE pdfs SET status = ${fields.status} WHERE id = ${id}`;
  if (fields.progress_page !== undefined) await db`UPDATE pdfs SET progress_page = ${fields.progress_page} WHERE id = ${id}`;
  if (fields.progress_message !== undefined) {
    await db`UPDATE pdfs SET progress_message = ${fields.progress_message} WHERE id = ${id}`;
  }
  if (fields.product_count !== undefined) await db`UPDATE pdfs SET product_count = ${fields.product_count} WHERE id = ${id}`;
  if (fields.error !== undefined) await db`UPDATE pdfs SET error = ${fields.error} WHERE id = ${id}`;
  if (fields.file_path !== undefined) await db`UPDATE pdfs SET file_path = ${fields.file_path} WHERE id = ${id}`;
}

async function deletePdfRecord(id) {
  if (!usePostgres()) {
    const db = sqlite();
    db.prepare("DELETE FROM order_items WHERE pdf_id = ?").run(id);
    db.prepare("DELETE FROM products WHERE pdf_id = ?").run(id);
    db.prepare("DELETE FROM pdf_pages WHERE pdf_id = ?").run(id);
    db.prepare("DELETE FROM pdfs WHERE id = ?").run(id);
    return;
  }
  await ensurePostgres();
  const db = sql();
  await db`DELETE FROM order_items WHERE pdf_id = ${id}`;
  await db`DELETE FROM products WHERE pdf_id = ${id}`;
  await db`DELETE FROM pdf_pages WHERE pdf_id = ${id}`;
  await db`DELETE FROM pdfs WHERE id = ${id}`;
}

async function listPages(pdfId) {
  if (!usePostgres()) {
    return sqlite()
      .prepare(
        "SELECT page_number, render_width, render_height, pdf_width, pdf_height, rotation FROM pdf_pages WHERE pdf_id = ? ORDER BY page_number"
      )
      .all(pdfId);
  }
  await ensurePostgres();
  return sql()`SELECT page_number, render_width, render_height, pdf_width, pdf_height, rotation
    FROM pdf_pages WHERE pdf_id = ${pdfId} ORDER BY page_number`;
}

async function getPage(pdfId, pageNumber) {
  if (!usePostgres()) {
    return (
      sqlite().prepare("SELECT * FROM pdf_pages WHERE pdf_id = ? AND page_number = ?").get(pdfId, pageNumber) || null
    );
  }
  await ensurePostgres();
  const rows = await sql()`SELECT * FROM pdf_pages WHERE pdf_id = ${pdfId} AND page_number = ${pageNumber}`;
  return rows[0] || null;
}

async function replacePage(row) {
  if (!usePostgres()) {
    const db = sqlite();
    db.prepare("DELETE FROM pdf_pages WHERE pdf_id = ? AND page_number = ?").run(row.pdf_id, row.page_number);
    db.prepare(
      `INSERT INTO pdf_pages (
        pdf_id, page_number, image_path, render_width, render_height, pdf_width, pdf_height, rotation
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      row.pdf_id,
      row.page_number,
      row.image_path,
      row.render_width,
      row.render_height,
      row.pdf_width,
      row.pdf_height,
      row.rotation
    );
    return;
  }
  await ensurePostgres();
  const db = sql();
  await db`DELETE FROM pdf_pages WHERE pdf_id = ${row.pdf_id} AND page_number = ${row.page_number}`;
  await db`INSERT INTO pdf_pages (
      pdf_id, page_number, image_path, render_width, render_height, pdf_width, pdf_height, rotation
    ) VALUES (
      ${row.pdf_id}, ${row.page_number}, ${row.image_path}, ${row.render_width}, ${row.render_height},
      ${row.pdf_width}, ${row.pdf_height}, ${row.rotation}
    )`;
}

async function listPageFiles(pdfId) {
  if (!usePostgres()) {
    return sqlite().prepare("SELECT image_path FROM pdf_pages WHERE pdf_id = ?").all(pdfId);
  }
  await ensurePostgres();
  return sql()`SELECT image_path FROM pdf_pages WHERE pdf_id = ${pdfId}`;
}

async function listProducts(pdfId) {
  if (!usePostgres()) {
    return sqlite().prepare("SELECT * FROM products WHERE pdf_id = ? ORDER BY page_number, qty_y").all(pdfId);
  }
  await ensurePostgres();
  return sql()`SELECT * FROM products WHERE pdf_id = ${pdfId} ORDER BY page_number, qty_y`;
}

async function getProduct(pdfId, productId) {
  if (!usePostgres()) {
    return sqlite().prepare("SELECT * FROM products WHERE id = ? AND pdf_id = ?").get(productId, pdfId) || null;
  }
  await ensurePostgres();
  const rows = await sql()`SELECT * FROM products WHERE id = ${productId} AND pdf_id = ${pdfId}`;
  return rows[0] || null;
}

async function deleteProductsForPage(pdfId, pageNumber) {
  if (!usePostgres()) {
    sqlite().prepare("DELETE FROM products WHERE pdf_id = ? AND page_number = ?").run(pdfId, pageNumber);
    return;
  }
  await ensurePostgres();
  await sql()`DELETE FROM products WHERE pdf_id = ${pdfId} AND page_number = ${pageNumber}`;
}

async function insertProducts(rows) {
  if (!rows.length) return;
  if (!usePostgres()) {
    const db = sqlite();
    const insert = db.prepare(`
      INSERT INTO products (
        id, pdf_id, product_code, product_name, brand, size_variant, page_number,
        text_x, text_y, text_w, text_h, qty_x, qty_y, qty_w, qty_h,
        qty_pdf_x, qty_pdf_y, qty_pdf_w, qty_pdf_h, box_status, current_quantity, search_text
      ) VALUES (
        @id, @pdf_id, @product_code, @product_name, @brand, @size_variant, @page_number,
        @text_x, @text_y, @text_w, @text_h, @qty_x, @qty_y, @qty_w, @qty_h,
        @qty_pdf_x, @qty_pdf_y, @qty_pdf_w, @qty_pdf_h, @box_status, @current_quantity, @search_text
      )
    `);
    const write = db.transaction((items) => {
      for (const row of items) insert.run(row);
    });
    write(rows);
    return;
  }
  await ensurePostgres();
  const db = sql();
  for (const row of rows) {
    await db`INSERT INTO products (
      id, pdf_id, product_code, product_name, brand, size_variant, page_number,
      text_x, text_y, text_w, text_h, qty_x, qty_y, qty_w, qty_h,
      qty_pdf_x, qty_pdf_y, qty_pdf_w, qty_pdf_h, box_status, current_quantity, search_text
    ) VALUES (
      ${row.id}, ${row.pdf_id}, ${row.product_code}, ${row.product_name}, ${row.brand}, ${row.size_variant}, ${row.page_number},
      ${row.text_x}, ${row.text_y}, ${row.text_w}, ${row.text_h}, ${row.qty_x}, ${row.qty_y}, ${row.qty_w}, ${row.qty_h},
      ${row.qty_pdf_x}, ${row.qty_pdf_y}, ${row.qty_pdf_w}, ${row.qty_pdf_h}, ${row.box_status}, ${row.current_quantity}, ${row.search_text}
    )`;
  }
}

async function updateProductBox(productId, box, pdfBox) {
  if (!usePostgres()) {
    sqlite()
      .prepare(
        `UPDATE products SET
          qty_x = ?, qty_y = ?, qty_w = ?, qty_h = ?,
          qty_pdf_x = ?, qty_pdf_y = ?, qty_pdf_w = ?, qty_pdf_h = ?,
          box_status = 'manual'
         WHERE id = ?`
      )
      .run(box.x, box.y, box.w, box.h, pdfBox.x, pdfBox.y, pdfBox.w, pdfBox.h, productId);
    return;
  }
  await ensurePostgres();
  await sql()`UPDATE products SET
    qty_x = ${box.x}, qty_y = ${box.y}, qty_w = ${box.w}, qty_h = ${box.h},
    qty_pdf_x = ${pdfBox.x}, qty_pdf_y = ${pdfBox.y}, qty_pdf_w = ${pdfBox.w}, qty_pdf_h = ${pdfBox.h},
    box_status = 'manual'
    WHERE id = ${productId}`;
}

async function setProductQuantity(productId, formatted) {
  if (!usePostgres()) {
    sqlite().prepare("UPDATE products SET current_quantity = ? WHERE id = ?").run(formatted, productId);
    return;
  }
  await ensurePostgres();
  await sql()`UPDATE products SET current_quantity = ${formatted} WHERE id = ${productId}`;
}

async function repairProducts(pdfId) {
  const rows = usePostgres()
    ? await (async () => {
        await ensurePostgres();
        return sql()`SELECT id, product_name, size_variant, search_text FROM products WHERE pdf_id = ${pdfId}`;
      })()
    : sqlite().prepare("SELECT id, product_name, size_variant, search_text FROM products WHERE pdf_id = ?").all(pdfId);

  let changed = 0;
  for (const row of rows) {
    const next = normalizeProductFields(row);
    if (
      next.product_name !== row.product_name ||
      next.size_variant !== row.size_variant ||
      next.search_text !== row.search_text
    ) {
      if (!usePostgres()) {
        sqlite()
          .prepare("UPDATE products SET product_name = ?, size_variant = ?, search_text = ? WHERE id = ?")
          .run(next.product_name, next.size_variant, next.search_text, row.id);
      } else {
        await sql()`UPDATE products SET product_name = ${next.product_name}, size_variant = ${next.size_variant}, search_text = ${next.search_text} WHERE id = ${row.id}`;
      }
      changed += 1;
    }
  }
  return changed;
}

async function listOrderItems(pdfId) {
  if (!usePostgres()) {
    return sqlite()
      .prepare(
        `SELECT o.quantity, o.formatted_quantity, o.updated_at, p.*
         FROM order_items o
         JOIN products p ON p.id = o.product_id
         WHERE o.pdf_id = ?
         ORDER BY p.page_number, p.product_name`
      )
      .all(pdfId);
  }
  await ensurePostgres();
  return sql()`SELECT o.quantity, o.formatted_quantity, o.updated_at, p.*
    FROM order_items o
    JOIN products p ON p.id = o.product_id
    WHERE o.pdf_id = ${pdfId}
    ORDER BY p.page_number, p.product_name`;
}

async function listExportItems(pdfId) {
  if (!usePostgres()) {
    return sqlite()
      .prepare(
        `SELECT o.formatted_quantity, p.*
         FROM order_items o
         JOIN products p ON p.id = o.product_id
         WHERE o.pdf_id = ?`
      )
      .all(pdfId);
  }
  await ensurePostgres();
  return sql()`SELECT o.formatted_quantity, p.*
    FROM order_items o
    JOIN products p ON p.id = o.product_id
    WHERE o.pdf_id = ${pdfId}`;
}

async function clearOrderItem(pdfId, productId) {
  if (!usePostgres()) {
    sqlite().prepare("DELETE FROM order_items WHERE pdf_id = ? AND product_id = ?").run(pdfId, productId);
  } else {
    await ensurePostgres();
    await sql()`DELETE FROM order_items WHERE pdf_id = ${pdfId} AND product_id = ${productId}`;
  }
  await setProductQuantity(productId, null);
}

async function saveOrderItem(pdfId, productId, quantity, formatted) {
  const updatedAt = new Date().toISOString();
  if (!usePostgres()) {
    sqlite()
      .prepare(
        `INSERT INTO order_items (pdf_id, product_id, quantity, formatted_quantity, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(pdf_id, product_id) DO UPDATE SET
           quantity = excluded.quantity,
           formatted_quantity = excluded.formatted_quantity,
           updated_at = excluded.updated_at`
      )
      .run(pdfId, productId, quantity, formatted, updatedAt);
  } else {
    await ensurePostgres();
    await sql()`INSERT INTO order_items (pdf_id, product_id, quantity, formatted_quantity, updated_at)
      VALUES (${pdfId}, ${productId}, ${quantity}, ${formatted}, ${updatedAt})
      ON CONFLICT (pdf_id, product_id) DO UPDATE SET
        quantity = excluded.quantity,
        formatted_quantity = excluded.formatted_quantity,
        updated_at = excluded.updated_at`;
  }
  await setProductQuantity(productId, formatted);
}

async function replaceOrderHistory(record) {
  if (!usePostgres()) {
    const db = sqlite();
    const write = db.transaction(() => {
      db.prepare("DELETE FROM order_history_items WHERE pdf_id = ?").run(record.pdfId);
      db.prepare(
        `INSERT INTO order_history (pdf_id, pdf_name, ordered_at, product_count, confirmed)
         VALUES (?, ?, ?, ?, 1)
         ON CONFLICT(pdf_id) DO UPDATE SET
           pdf_name = excluded.pdf_name,
           ordered_at = excluded.ordered_at,
           product_count = excluded.product_count,
           confirmed = 1`
      ).run(record.pdfId, record.pdfName, record.orderedAt, record.items.length);
      const insert = db.prepare(
        `INSERT INTO order_history_items (
          pdf_id, product_id, product_name, brand, size_variant, quantity, formatted_quantity, page_number
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const item of record.items) {
        insert.run(
          record.pdfId,
          item.productId,
          item.productName,
          item.brand || "",
          item.size || "",
          item.quantity,
          item.formattedQuantity,
          item.pageNumber || null
        );
      }
    });
    write();
    return;
  }
  await ensurePostgres();
  const db = sql();
  await db`DELETE FROM order_history_items WHERE pdf_id = ${record.pdfId}`;
  await db`INSERT INTO order_history (pdf_id, pdf_name, ordered_at, product_count, confirmed)
    VALUES (${record.pdfId}, ${record.pdfName}, ${record.orderedAt}, ${record.items.length}, 1)
    ON CONFLICT (pdf_id) DO UPDATE SET
      pdf_name = excluded.pdf_name,
      ordered_at = excluded.ordered_at,
      product_count = excluded.product_count,
      confirmed = 1`;
  for (const item of record.items) {
    await db`INSERT INTO order_history_items (
      pdf_id, product_id, product_name, brand, size_variant, quantity, formatted_quantity, page_number
    ) VALUES (
      ${record.pdfId}, ${item.productId}, ${item.productName}, ${item.brand || ""}, ${item.size || ""},
      ${item.quantity}, ${item.formattedQuantity}, ${item.pageNumber || null}
    )`;
  }
}

async function getOrderHistory(pdfId) {
  if (!usePostgres()) {
    const header = sqlite().prepare("SELECT * FROM order_history WHERE pdf_id = ?").get(pdfId);
    if (!header) return null;
    const items = sqlite()
      .prepare("SELECT * FROM order_history_items WHERE pdf_id = ? ORDER BY page_number, product_name")
      .all(pdfId);
    return { header, items };
  }
  await ensurePostgres();
  const headers = await sql()`SELECT * FROM order_history WHERE pdf_id = ${pdfId}`;
  if (!headers[0]) return null;
  const items = await sql()`SELECT * FROM order_history_items WHERE pdf_id = ${pdfId} ORDER BY page_number, product_name`;
  return { header: headers[0], items };
}

module.exports = {
  getPdf,
  insertPdf,
  updatePdf,
  deletePdfRecord,
  listPages,
  getPage,
  replacePage,
  listPageFiles,
  listProducts,
  getProduct,
  deleteProductsForPage,
  insertProducts,
  updateProductBox,
  repairProducts,
  listOrderItems,
  listExportItems,
  clearOrderItem,
  saveOrderItem,
  replaceOrderHistory,
  getOrderHistory,
};
