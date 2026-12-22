# Julia Cosmet

Proof of concept for matching cosmetic products to a weekly scanned supplier order PDF and writing quantities back into the original quantity boxes.

## Requirements

- Node.js 18 or newer
- npm

## Install and run

```bash
cd "/Users/apple/Desktop/Julia Cosmet"
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The first OCR run downloads the Tesseract English language data.

## Production

```bash
npm install
npm run build
npm start
```

Start the server from this folder. Uploads, page renders, photos, exports, and `orders.db` are stored in `./data` unless `JULIA_DATA_DIR` points at another writable folder.

The host needs a long-running Node.js server, a writable persistent disk, enough memory for PDF rendering and OCR, and outbound network on the first OCR run if the English language data is not already cached. Serverless hosts that discard local files will lose the order sheet. Anyone with the link can open the app. There is no login.

On Vercel, set `DATABASE_URL` to the Neon database and connect the private Blob store so `BLOB_STORE_ID` and `BLOB_WEBHOOK_PUBLIC_KEY` are present. The browser then uploads the PDF and product pictures straight to Blob, order records stay in Neon, and each request reads one PDF page. Local runs without those variables still use `./data`.

## How to use

1. Upload the supplier order PDF.
2. Wait until processing finishes and the extracted product count appears.
3. Upload or capture a product photograph, or use manual search.
4. Confirm the match, enter a quantity, and click **Add to Order**.
5. Preview the page. If a quantity box is uncertain, set it manually.
6. Download the updated PDF. The original layout is preserved; quantities are drawn into the detected boxes.

Quantities `1`–`9` are written as `01`–`09`. `10` and above stay unpadded.

## Sample file

A local test copy of the scanned sample lives at:

`samples/CamScanner 21-12-2026 10.55.pdf`

That file is for testing only. Product names and coordinates are extracted at runtime.

## Tests

```bash
npm test
```

## Data

Uploads, page renders, SQLite, photos, and exports are stored under `data/`.
