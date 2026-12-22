const os = require("os");
const path = require("path");
const { createWorker } = require("tesseract.js");

let workerPromise = null;
let queue = Promise.resolve();

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const options = process.env.VERCEL ? { cachePath: path.join(os.tmpdir(), "tesseract") } : undefined;
      const worker = await createWorker("eng", 1, options);
      await worker.setParameters({
        tessedit_pageseg_mode: "6",
        preserve_interword_spaces: "1",
      });
      return worker;
    })();
  }
  return workerPromise;
}

function enqueue(task) {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function recognizeImage(imagePath, options = {}) {
  return enqueue(async () => {
    const worker = await getWorker();
    await worker.setParameters({
      tessedit_pageseg_mode: String(options.psm || "6"),
      preserve_interword_spaces: options.preserveSpaces ? "1" : "0",
      tessedit_char_whitelist: options.whitelist || "",
    });
    const result = await worker.recognize(imagePath);
    const data = result.data || {};
    const text = data.text || "";
    console.log("[ocr] file=%s chars=%s", imagePath, text.length);
    console.log("[ocr] text:\n%s", text);
    return {
      text,
      words: data.words || [],
      lines: data.lines || [],
      confidence: data.confidence || 0,
    };
  });
}

module.exports = { recognizeImage, getWorker };
