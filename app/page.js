"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { uploadPresigned } from "@vercel/blob/client";

async function hostedMode() {
  const res = await fetch("/api/config");
  const data = await res.json();
  return Boolean(data.hosted);
}

const quantityFieldProps = {
  type: "text",
  inputMode: "numeric",
  pattern: "[0-9]*",
  autoComplete: "off",
  autoCorrect: "off",
  spellCheck: false,
  enterKeyHint: "done",
};

function nextQuantityValue(current, next) {
  const raw = String(next || "");
  if (!raw) return { value: "", invalid: false };
  if (!/^\d+$/.test(raw)) return { value: current, invalid: true };
  return { value: raw.slice(0, 4), invalid: false };
}

function PagePager({ page, pageCount, onPrevious, onNext }) {
  return (
    <div className="hidden flex-wrap items-center gap-2 text-sm sm:flex">
      <button type="button" className="rounded border px-2 py-1" onClick={onPrevious}>
        Previous
      </button>
      <span>
        Page {page} of {pageCount}
      </span>
      <button type="button" className="rounded border px-2 py-1" onClick={onNext}>
        Next
      </button>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default function HomePage() {
  const [pdf, setPdf] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [photoPreview, setPhotoPreview] = useState("");
  const [ocrText, setOcrText] = useState("");
  const [photoPhase, setPhotoPhase] = useState("");
  const [matches, setMatches] = useState([]);
  const [selected, setSelected] = useState(null);
  const [quantity, setQuantity] = useState("1");
  const [order, setOrder] = useState([]);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [previewPage, setPreviewPage] = useState(1);
  const [placing, setPlacing] = useState(false);
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState("find");
  const [catalog, setCatalog] = useState([]);
  const [sheetQty, setSheetQty] = useState({});
  const [sheetDirty, setSheetDirty] = useState(false);
  const [tableSearch, setTableSearch] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editQty, setEditQty] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const pollRef = useRef(null);
  const photoInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const pdfIdRef = useRef(null);
  const sheetSaveTimers = useRef({});
  const sheetPending = useRef({});
  const searchSeq = useRef(0);
  const searchActive = useRef(false);
  const photoStepTimer = useRef(null);

  const ready = pdf?.status === "ready";
  const pdfInputRef = useRef(null);
  const orderTableScrollRef = useRef(null);
  pdfIdRef.current = pdf?.id || null;
  const headingById = useMemo(
    () => productHeadings(catalog, pdf?.pages?.[0]?.render_width),
    [catalog, pdf]
  );

  async function refreshPdf(id) {
    const res = await fetch(`/api/pdf/${id}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not read PDF status.");
    setPdf(data);
    return data;
  }

  async function refreshOrder(id) {
    const res = await fetch(`/api/order?pdfId=${id}`);
    const data = await res.json();
    if (res.ok) {
      const items = data.items || [];
      setOrder(items);
      if (!sheetDirty) {
        const next = {};
        for (const item of items) next[item.id] = item.formatted_quantity;
        setSheetQty(next);
      }
    }
  }

  async function refreshCatalog(id) {
    const res = await fetch(`/api/products?pdfId=${id}`);
    const data = await res.json();
    if (res.ok) setCatalog(data.products || []);
  }

  async function watchPdf(id) {
    if (pollRef.current) clearInterval(pollRef.current);
    try {
      if (await hostedMode()) {
        while (true) {
          const res = await fetch(`/api/pdf/${id}/step`, { method: "POST" });
          const next = await res.json();
          if (!res.ok) throw new Error(next.error || "OCR processing failure.");
          setPdf(next);
          if (next.status === "ready" || next.status === "error") {
            setBusy("");
            if (next.status === "ready") {
              await refreshOrder(id);
              await refreshCatalog(id);
              setPreviewPage(1);
              setTableSearch("");
              setMode("table");
            }
            if (next.status === "error") setError(next.error || "OCR processing failure.");
            return;
          }
        }
      }
    } catch (err) {
      setBusy("");
      setError(err.message);
      return;
    }
    pollRef.current = setInterval(async () => {
      try {
        const next = await refreshPdf(id);
        if (next.status === "ready" || next.status === "error") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setBusy("");
          if (next.status === "ready") {
            await refreshOrder(id);
            await refreshCatalog(id);
            setPreviewPage(1);
            setTableSearch("");
            setMode("table");
          }
          if (next.status === "error") setError(next.error || "OCR processing failure.");
        }
      } catch (err) {
        setError(err.message);
      }
    }, 1200);
  }

  useEffect(() => {
    const savedId = window.localStorage.getItem("julia-cosmet-pdf-id");
    if (!savedId) return;
    (async () => {
      try {
        const status = await refreshPdf(savedId);
        if (status.status === "ready") {
          await refreshOrder(savedId);
          await refreshCatalog(savedId);
          setMode("table");
        }
        if (status.status !== "ready" && status.status !== "error") {
          setBusy("Processing the saved PDF…");
          watchPdf(savedId);
        }
      } catch (err) {
        window.localStorage.removeItem("julia-cosmet-pdf-id");
        setPdf(null);
        setError(err.message || "The saved PDF is no longer available. Upload it again.");
      }
    })();
  }, []);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      clearTimeout(photoStepTimer.current);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  useEffect(() => {
    if (orderTableScrollRef.current) orderTableScrollRef.current.scrollTop = 0;
  }, [previewPage, tableSearch, mode]);

  useEffect(() => {
    if (!pdf?.id || pdf.status !== "ready") return;
    const q = search.trim();
    if (!q) {
      if (searchActive.current) {
        setSearchResults([]);
        setMatches([]);
        setSelected(null);
        setPhotoPhase("");
        setError((current) => (current === "Product not found." ? "" : current));
      }
      searchActive.current = false;
      return;
    }
    searchActive.current = true;
    setPhotoPhase("");
    const seq = ++searchSeq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products?pdfId=${pdf.id}&q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (seq !== searchSeq.current) return;
        if (!res.ok) {
          setError(data.error || "Search failed.");
          return;
        }
        setMatches([]);
        setSearchResults(data.products || []);
        setError(data.products?.length ? "" : "Product not found.");
      } catch (err) {
        if (seq === searchSeq.current) setError(err.message || "Search failed.");
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [search, pdf?.id, pdf?.status]);

  async function onUploadPdf(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setBusy("Uploading PDF…");
    setSelected(null);
    setMatches([]);
    setOrder([]);
    try {
      let res;
      if (await hostedMode()) {
        const blob = await uploadPresigned(`uploads/${file.name || "order.pdf"}`, file, {
          access: "private",
          handleUploadUrl: "/api/blob/upload",
          contentType: file.type || "application/pdf",
        });
        res = await fetch("/api/pdf/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: file.name || "order.pdf", blobUrl: blob.url }),
        });
      } else {
        const form = new FormData();
        form.append("file", file);
        res = await fetch("/api/pdf/upload", { method: "POST", body: form });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid PDF file.");
      window.localStorage.setItem("julia-cosmet-pdf-id", data.id);
      const status = await refreshPdf(data.id);
      setPdf(status);
      watchPdf(data.id);
    } catch (err) {
      setBusy("");
      setError(err.message);
    }
  }

  async function onPhoto(file) {
    if (!file || !pdf?.id) return;
    setError("");
    setBusy("");
    setPhotoPhase("reading");
    setOcrText("");
    setMatches([]);
    setSelected(null);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(URL.createObjectURL(file));
    clearTimeout(photoStepTimer.current);
    photoStepTimer.current = setTimeout(() => setPhotoPhase("finding"), 800);
    try {
      let res;
      if (await hostedMode()) {
        const blob = await uploadPresigned(`photos/${file.name || "product.jpg"}`, file, {
          access: "private",
          handleUploadUrl: "/api/blob/upload",
          contentType: file.type || "image/jpeg",
        });
        res = await fetch("/api/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pdfId: pdf.id, blobUrl: blob.url }),
        });
      } else {
        const form = new FormData();
        form.append("pdfId", pdf.id);
        form.append("file", file);
        res = await fetch("/api/match", { method: "POST", body: form });
      }
      const data = await res.json().catch(() => ({}));
      setOcrText(data.ocrText || "");
      if (!res.ok) {
        throw new Error(
          data.error || (res.status === 504 ? "Reading that picture took too long. Try again." : "OCR processing failure.")
        );
      }
      if (!data.matches?.length) {
        setPhotoPhase("missing");
        setError(data.error || "Product not found.");
        setMatches([]);
      } else {
        setMatches(data.matches);
        setPhotoPhase("found");
        setSelected(null);
        setPreviewPage(data.best?.page_number || data.matches[0]?.page_number || 1);
        if (data.multipleSimilar || data.matches.length > 1) {
          setError("Multiple similar products found. Confirm the correct match.");
        }
      }
    } catch (err) {
      setPhotoPhase("missing");
      setError(err.message === "Failed to fetch" ? "Could not read that picture. Try again." : err.message);
    } finally {
      clearTimeout(photoStepTimer.current);
    }
  }

  async function onSearch(event) {
    event.preventDefault();
    if (!pdf?.id) return;
    if (!search.trim()) {
      setSearchResults([]);
      setMatches([]);
      setSelected(null);
      return;
    }
  }

  async function addToOrder() {
    if (!selected || !pdf?.id) return;
    setError("");
    setBusy("Saving quantity…");
    setNotice("");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id, productId: selected.id, quantity }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid quantity.");
      setSheetDirty(false);
      await refreshOrder(pdf.id);
      setNotice(`Added ${data.formatted} × ${selected.product_name}. The yellow marker shows where it was written. You can photograph or search the next product.`);
      setPreviewPage(selected.page_number || 1);
      setSelected(null);
      setMatches([]);
      setSearchResults([]);
      setSearch("");
      setQuantity("1");
      setOcrText("");
      setPhotoPhase("");
      setPlacing(false);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoPreview("");
      if (photoInputRef.current) photoInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function deletePdf() {
    if (!pdf?.id) return;
    setError("");
    setBusy("Deleting the current PDF…");
    try {
      const res = await fetch(`/api/pdf/${pdf.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not delete the PDF.");
      window.localStorage.removeItem("julia-cosmet-pdf-id");
      for (const timer of Object.values(sheetSaveTimers.current)) clearTimeout(timer);
      sheetSaveTimers.current = {};
      sheetPending.current = {};
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPdf(null);
      setOrder([]);
      setCatalog([]);
      setSheetQty({});
      setSheetDirty(false);
      setTableSearch("");
      setEditingId(null);
      setEditQty("");
      setReviewOpen(false);
      setMode("find");
      setSelected(null);
      setMatches([]);
      setSearchResults([]);
      setSearch("");
      setQuantity("1");
      setOcrText("");
      setPhotoPhase("");
      setPhotoPreview("");
      setNotice("");
      setPreviewPage(1);
      setPlacing(false);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
      if (photoInputRef.current) photoInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function reloadOrderList(id) {
    const res = await fetch(`/api/order?pdfId=${id}`);
    const data = await res.json();
    if (!res.ok) return [];
    const items = data.items || [];
    setOrder(items);
    return items;
  }

  async function persistSheetQuantity(productId) {
    const pdfId = pdfIdRef.current;
    if (!pdfId || !(productId in sheetPending.current)) return true;
    const typed = String(sheetPending.current[productId] || "").trim();
    delete sheetPending.current[productId];
    clearTimeout(sheetSaveTimers.current[productId]);
    delete sheetSaveTimers.current[productId];
    if (typed && (!/^\d+$/.test(typed) || Number(typed) < 1)) {
      setError("Quantity must be a positive whole number.");
      return false;
    }
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId, items: [{ productId, quantity: typed }] }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (!(productId in sheetPending.current)) sheetPending.current[productId] = typed;
        setError(data.error || "Could not save the quantity typed on the PDF.");
        return false;
      }
      setError("");
      const items = await reloadOrderList(pdfId);
      if (!Object.keys(sheetPending.current).length) {
        const next = {};
        for (const item of items) next[item.id] = item.formatted_quantity;
        setSheetQty(next);
        setSheetDirty(false);
      }
      return true;
    } catch (err) {
      if (!(productId in sheetPending.current)) sheetPending.current[productId] = typed;
      setError(err.message || "Could not save the quantity typed on the PDF.");
      return false;
    }
  }

  function scheduleSheetSave(productId, value) {
    sheetPending.current[productId] = value;
    clearTimeout(sheetSaveTimers.current[productId]);
    sheetSaveTimers.current[productId] = setTimeout(() => {
      persistSheetQuantity(productId);
    }, 400);
  }

  async function saveSheetQuantities() {
    const pendingIds = Object.keys(sheetPending.current);
    for (const productId of pendingIds) {
      const ok = await persistSheetQuantity(productId);
      if (!ok) return false;
    }
    if (!pdf?.id) return false;
    const saved = new Map(order.map((item) => [item.id, item.formatted_quantity]));
    const items = [];
    const ids = new Set([...Object.keys(sheetQty), ...saved.keys()]);
    for (const productId of ids) {
      const typed = String(sheetQty[productId] || "").trim();
      const previous = saved.get(productId) || "";
      if (typed === previous) continue;
      items.push({ productId, quantity: typed });
    }
    if (!items.length) {
      setSheetDirty(false);
      return true;
    }
    const res = await fetch("/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pdfId: pdf.id, items }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not save the quantities typed on the PDF.");
      return false;
    }
    setSheetDirty(false);
    await refreshOrder(pdf.id);
    return true;
  }

  async function saveEditedQuantity(item) {
    if (!pdf?.id || !item) return;
    setError("");
    setNotice("");
    setBusy("Saving quantity…");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id, productId: item.id, quantity: editQty }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid quantity.");
      await refreshOrder(pdf.id);
      setSheetQty((current) => ({ ...current, [item.id]: data.formatted }));
      setEditingId(null);
      setEditQty("");
      setPreviewPage(item.page_number || 1);
      setNotice(`Updated ${item.product_name} to ${data.formatted}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function removeOrderLine(item) {
    if (!pdf?.id || !item) return;
    setError("");
    setNotice("");
    setBusy("Removing product…");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id, items: [{ productId: item.id, quantity: "" }] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not remove that product.");
      await refreshOrder(pdf.id);
      setSheetQty((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      if (editingId === item.id) {
        setEditingId(null);
        setEditQty("");
      }
      setNotice(`Removed ${item.product_name} from the order.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function openDownloadReview() {
    if (!pdf?.id) return;
    setError("");
    if (mode === "sheet" || mode === "table") {
      setBusy("Saving quantities…");
      try {
        const ok = await saveSheetQuantities();
        if (!ok) {
          setBusy("");
          return;
        }
      } catch (err) {
        setBusy("");
        setError(err.message);
        return;
      }
      setBusy("");
    }
    const res = await fetch(`/api/order?pdfId=${pdf.id}`);
    const data = await res.json();
    const items = res.ok ? data.items || [] : [];
    if (res.ok) setOrder(items);
    if (!items.length) {
      setError("Add at least one product quantity first.");
      return;
    }
    setReviewOpen(true);
  }

  async function downloadPdf() {
    if (!pdf?.id) return;
    setError("");
    setReviewOpen(false);
    setBusy("Writing quantities into the original PDF…");
    try {
      const res = await fetch("/api/pdf/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdfId: pdf.id }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Could not update the PDF.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "updated-order.pdf";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function onPreviewClick(event) {
    if (!placing || !selected || !pdf?.id) return;
    const img = event.currentTarget;
    const rect = img.getBoundingClientRect();
    const scaleX = img.naturalWidth / rect.width;
    const scaleY = img.naturalHeight / rect.height;
    const x = (event.clientX - rect.left) * scaleX;
    const y = (event.clientY - rect.top) * scaleY;
    const w = selected.qty_w || 28;
    const h = selected.qty_h || 16;
    const res = await fetch("/api/products/position", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pdfId: pdf.id,
        productId: selected.id,
        x: x - w / 2,
        y: y - h / 2,
        w,
        h,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not save the manual position.");
      return;
    }
    setSelected({ ...selected, qty_x: data.box.x, qty_y: data.box.y, qty_w: data.box.w, qty_h: data.box.h, box_status: "manual" });
    setPlacing(false);
  }

  const progressPct = useMemo(() => {
    if (!pdf?.pageCount) return pdf?.status === "ready" ? 100 : 8;
    return Math.round(((pdf.progressPage || 0) / pdf.pageCount) * 100);
  }, [pdf]);

  return (
    <main className={`mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-4 px-4 py-6 sm:px-6 ${ready ? "pb-28 sm:pb-6" : ""}`}>
      <header className="rounded-2xl bg-stone-900 px-5 py-6 text-white">
        <p className="text-sm uppercase tracking-[0.2em] text-stone-300">Julia Cosmet</p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">Cosmetic order sheet</h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-300">
          Upload the weekly supplier PDF. Find a product by photo or search, or type quantities such as 01 or 02 directly on the PDF, then download the sheet with the quantity boxes filled in.
        </p>
      </header>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div> : null}
      {notice ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</div> : null}
      {busy ? <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{busy}</div> : null}

      <Section title="1. Upload order PDF">
        <input
          ref={pdfInputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={onUploadPdf}
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-stone-900 file:px-3 file:py-2 file:text-white"
        />
        {pdf ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p className="text-sm text-stone-600">
              {pdf.name} · {pdf.status}
            </p>
            <button
              type="button"
              onClick={deletePdf}
              className="rounded-lg border border-red-300 px-3 py-1.5 text-sm text-red-700"
            >
              Delete PDF
            </button>
          </div>
        ) : null}
      </Section>

      <Section title="2. PDF processing progress">
        <div className="h-3 overflow-hidden rounded-full bg-stone-200">
          <div className="h-full bg-emerald-600" style={{ width: `${progressPct}%` }} />
        </div>
        <p className="mt-2 text-sm text-stone-600">{pdf?.progressMessage || "No PDF uploaded yet."}</p>
      </Section>

      <Section title="3. Extracted product count">
        <p className="text-3xl font-semibold">{pdf?.productCount ?? 0}</p>
      </Section>

      {ready ? (
        <div className="sticky top-0 z-30 -mx-4 border-b border-stone-200 bg-stone-50/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
          <div role="tablist" aria-label="How to enter quantities" className="flex gap-1 overflow-x-auto">
            {[
              ["table", "Order table"],
              ["find", "Photo or search"],
              ["sheet", "Type on the PDF"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => setMode(value)}
                className="mode-tab"
              >
                {label}
              </button>
            ))}
          </div>
          {mode === "table" ? (
            <label className="mt-2 block text-sm sm:hidden">
              <span className="sr-only">Search this order sheet</span>
              <input
                type="search"
                value={tableSearch}
                onChange={(event) => setTableSearch(event.target.value)}
                placeholder="Search this order sheet"
                autoComplete="off"
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
              />
            </label>
          ) : null}
          {mode === "find" ? (
            <form onSubmit={onSearch} className="mt-2 flex gap-2 sm:hidden">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product"
                aria-label="Manual product search"
                className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base"
              />
              <button className="rounded-lg bg-stone-900 px-4 py-2 text-sm text-white">Search</button>
            </form>
          ) : null}
        </div>
      ) : null}

      {mode === "find" ? (
      <>
      <Section title="4. Upload or capture product image">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Upload picture
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              disabled={!ready || photoPhase === "reading" || photoPhase === "finding"}
              onChange={(e) => onPhoto(e.target.files?.[0])}
              className="mt-1 block w-full text-sm"
            />
          </label>
          <label className="block text-sm">
            Capture from camera
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              disabled={!ready || photoPhase === "reading" || photoPhase === "finding"}
              onChange={(e) => onPhoto(e.target.files?.[0])}
              className="mt-1 block w-full text-sm"
            />
          </label>
        </div>
        {photoPreview ? (
          <img src={photoPreview} alt="Uploaded product" className="mt-3 max-h-56 rounded-xl border object-contain" />
        ) : null}
        <PhotoMatchStatus phase={photoPhase} match={matches[0]} matchCount={matches.length} error={error} />
        {ocrText ? <p className="mt-2 text-xs text-stone-500">OCR text: {ocrText}</p> : null}
        <p className="mt-2 text-xs text-stone-500">
          A clear photo of the product name works best. A barcode picture is not decoded as a product code.
        </p>
        <form onSubmit={onSearch} className="mt-4 hidden flex-col gap-2 sm:flex sm:flex-row">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            disabled={!ready}
            placeholder="Manual product search"
            className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
          <button disabled={!ready} className="rounded-lg bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-40">
            Search
          </button>
        </form>
      </Section>

      <Section title="5. Matching product results">
        <MatchList
          items={matches.length ? matches : searchResults}
          loading={photoPhase === "reading" || photoPhase === "finding"}
          selectedId={selected?.id}
          onSelect={(item) => {
            setSelected(item);
            setPreviewPage(item.page_number);
            setError("");
          }}
        />
      </Section>

      <Section title="6. Quantity input">
        {selected ? (
          <div className="space-y-2 text-sm">
            {photoPreview ? <img src={photoPreview} alt="" className="max-h-32 rounded-lg border object-contain" /> : null}
            <p>
              <span className="font-medium">{selected.product_name}</span>
            </p>
            <p>Code: {selected.product_code || "—"}</p>
            <p>PDF page: {selected.page_number}</p>
            <p>Quantity box: {selected.box_status}</p>
            <label className="block">
              Quantity
              <input
                {...quantityFieldProps}
                value={quantity}
                onChange={(e) => {
                  const next = nextQuantityValue(quantity, e.target.value);
                  setQuantity(next.value);
                  setError(next.invalid ? "Quantity must be a positive whole number." : "");
                }}
                className="mt-1 w-32 rounded-lg border border-stone-300 px-3 py-2"
              />
            </label>
          </div>
        ) : (
          <p className="text-sm text-stone-500">Select a matching product first.</p>
        )}
      </Section>

      <Section title="7. Add to order">
        <button
          onClick={addToOrder}
          disabled={!selected || !ready}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Add to Order
        </button>
      </Section>
      </>
      ) : null}

      {mode === "table" && ready ? (
        <Section title="Order table">
          <div className="space-y-3">
            <label className="hidden text-sm sm:block">
              Search this order sheet
              <input
                type="search"
                value={tableSearch}
                onChange={(event) => setTableSearch(event.target.value)}
                placeholder="Type a product name or code"
                autoComplete="off"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-base"
              />
            </label>
            {tableSearch.trim() ? null : (
            <PagePager
              page={previewPage}
              pageCount={pdf.pageCount}
              onPrevious={() => setPreviewPage((p) => Math.max(1, p - 1))}
              onNext={() => setPreviewPage((p) => Math.min(pdf.pageCount, p + 1))}
            />
            )}
            <div
              ref={orderTableScrollRef}
              className="order-table-scroll"
              role="region"
              aria-label="Order table products"
            >
            <OrderSheetTable
              page={pdf.pages?.find((page) => page.page_number === previewPage) || pdf.pages?.[0]}
              products={tableSearch.trim() ? catalog.filter((product) => productMatchesTableSearch(product, tableSearch, headingById.get(product.id))) : catalog.filter((product) => product.page_number === previewPage)}
              headingById={headingById}
              showPage={Boolean(tableSearch.trim())}
              values={sheetQty}
              onChange={(productId, value, invalid) => {
                if (invalid) {
                  setError("Quantity must be a positive whole number.");
                  return;
                }
                setError("");
                setSheetDirty(true);
                setSheetQty((current) => ({ ...current, [productId]: value }));
                scheduleSheetSave(productId, value);
              }}
              onCommit={(productId) => {
                if (productId in sheetPending.current) persistSheetQuantity(productId);
              }}
            />
            </div>
            <p className="text-xs text-stone-500">
              {tableSearch.trim()
                ? "Matching products from the whole sheet. Type a quantity such as 02. It saves automatically."
                : "Brand headings match this PDF page. Type a product name in the search box to find it. Type a quantity such as 02. It saves automatically. Empty a box to remove that quantity."}
            </p>
          </div>
        </Section>
      ) : null}

      {mode === "sheet" && ready ? (
        <Section title="Type quantities on the PDF">
          <div className="space-y-3">
            <PagePager
              page={previewPage}
              pageCount={pdf.pageCount}
              onPrevious={() => setPreviewPage((p) => Math.max(1, p - 1))}
              onNext={() => setPreviewPage((p) => Math.min(pdf.pageCount, p + 1))}
            />
            <div className="relative inline-block w-full max-w-full overflow-auto">
              <img
                src={`/api/pdf/${pdf.id}/page/${previewPage}`}
                alt={`PDF page ${previewPage}`}
                className="block w-full rounded-xl border"
              />
              <SheetQuantityInputs
                page={pdf.pages?.find((page) => page.page_number === previewPage)}
                products={catalog.filter((product) => product.page_number === previewPage)}
                values={sheetQty}
                onChange={(productId, value, invalid) => {
                  if (invalid) {
                    setError("Quantity must be a positive whole number.");
                    return;
                  }
                  setError("");
                  setSheetDirty(true);
                  setSheetQty((current) => ({ ...current, [productId]: value }));
                  scheduleSheetSave(productId, value);
                }}
                onCommit={(productId) => {
                  if (productId in sheetPending.current) persistSheetQuantity(productId);
                }}
              />
            </div>
            <p className="text-xs text-stone-500">
              Type a quantity such as 02 in a box. It saves automatically. Empty a box to remove that quantity. Download writes the saved quantities into the original PDF.
            </p>
          </div>
        </Section>
      ) : null}

      <Section title="8. Selected products and quantities">
        {order.length ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b text-stone-500">
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Page</th>
                  <th className="py-2 pr-3">Qty</th>
                  <th className="py-2 pr-3">Edit</th>
                </tr>
              </thead>
              <tbody>
                {order.map((item) => (
                  <tr
                    key={item.id}
                    className="cursor-pointer border-b border-stone-100 hover:bg-yellow-50"
                    onClick={() => setPreviewPage(item.page_number)}
                  >
                    <td className="py-2 pr-3">{item.product_code || "—"}</td>
                    <td className="py-2 pr-3">{item.product_name}</td>
                    <td className="py-2 pr-3">{item.page_number}</td>
                    <td className="py-2 pr-3 font-medium">
                      {editingId === item.id ? (
                        <input
                          {...quantityFieldProps}
                          value={editQty}
                          aria-label={`Edit quantity for ${item.product_code || item.product_name}`}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => {
                            const next = nextQuantityValue(editQty, event.target.value);
                            setEditQty(next.value);
                            setError(next.invalid ? "Quantity must be a positive whole number." : "");
                          }}
                          className="w-16 rounded-lg border border-stone-300 px-2 py-1"
                        />
                      ) : (
                        item.formatted_quantity
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
                        {editingId === item.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => saveEditedQuantity(item)}
                              className="rounded border border-stone-300 px-2 py-1 text-xs"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditQty("");
                                setError("");
                              }}
                              className="rounded border border-stone-300 px-2 py-1 text-xs"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Edit quantity for ${item.product_code || item.product_name}`}
                            title="Edit quantity"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditQty(String(item.quantity || ""));
                              setError("");
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-300 text-stone-700"
                          >
                            <PencilIcon />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete ${item.product_code || item.product_name}`}
                          title="Delete"
                          onClick={() => removeOrderLine(item)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-700"
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-stone-500">No quantities saved yet.</p>
        )}
      </Section>

      {mode === "find" ? (
      <Section title="9. PDF preview">
        {ready ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <PagePager
                page={previewPage}
                pageCount={pdf.pageCount}
                onPrevious={() => setPreviewPage((p) => Math.max(1, p - 1))}
                onNext={() => setPreviewPage((p) => Math.min(pdf.pageCount, p + 1))}
              />
              <button
                className="rounded border px-2 py-1"
                onClick={() => setPlacing((v) => !v)}
                disabled={!selected}
              >
                {placing ? "Click the quantity box" : "Set quantity box manually"}
              </button>
            </div>
            <div className="relative inline-block max-w-full">
              <img
                src={`/api/pdf/${pdf.id}/page/${previewPage}`}
                alt={`PDF page ${previewPage}`}
                onClick={onPreviewClick}
                className={`block max-h-[80vh] max-w-full rounded-xl border ${placing ? "cursor-crosshair" : ""}`}
              />
              <PreviewMarkers
                page={pdf.pages?.find((page) => page.page_number === previewPage)}
                orderItems={order.filter((item) => item.page_number === previewPage)}
                selected={selected?.page_number === previewPage ? selected : null}
              />
            </div>
            <p className="text-xs text-stone-500">
              Yellow markers show quantities already added. The downloaded PDF keeps the normal black quantity text.
            </p>
            <p className="text-xs text-stone-500">
              If automatic quantity-box detection fails, choose the product, tap Set quantity box manually, then click the box on this preview.
            </p>
          </div>
        ) : (
          <p className="text-sm text-stone-500">Preview appears after the PDF is processed.</p>
        )}
      </Section>
      ) : null}

      <Section title="10. Download updated PDF">
        <button
          onClick={openDownloadReview}
          disabled={!ready || (!order.length && !((mode === "sheet" || mode === "table") && sheetDirty))}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Download Updated PDF
        </button>
      </Section>

      {ready && !(mode === "table" && tableSearch.trim()) ? (
        <nav className="page-float" aria-label="PDF pages">
          <button
            type="button"
            className="rounded-full px-3 py-2 text-sm disabled:opacity-40"
            onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
            disabled={previewPage <= 1}
          >
            Previous
          </button>
          <span className="text-sm font-medium">
            Page {previewPage} of {pdf.pageCount}
          </span>
          <button
            type="button"
            className="rounded-full px-3 py-2 text-sm disabled:opacity-40"
            onClick={() => setPreviewPage((p) => Math.min(pdf.pageCount, p + 1))}
            disabled={previewPage >= pdf.pageCount}
          >
            Next
          </button>
        </nav>
      ) : null}

      {reviewOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="download-review-title">
          <div className="max-h-[85vh] w-full max-w-lg overflow-auto rounded-2xl bg-white p-4 shadow-xl">
            <h2 id="download-review-title" className="text-lg font-semibold">Review order before download</h2>
            <p className="mt-1 text-sm text-stone-600">Check every product and quantity. Delete a line if it should not be written on the PDF.</p>
            {order.length ? (
              <ul className="mt-3 space-y-2">
                {order.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 rounded-xl border border-stone-200 px-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{item.product_name}</p>
                      <p className="text-stone-500">
                        {item.product_code || "No code"} · page {item.page_number} · qty {item.formatted_quantity}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeOrderLine(item)}
                      className="rounded-lg border border-red-200 px-2 py-1 text-xs text-red-700"
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-stone-500">No products left in the order.</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadPdf}
                disabled={!order.length}
                className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
              >
                Confirm and download
              </button>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
      <path
        fill="currentColor"
        d="M14.7 2.3a1 1 0 0 1 1.4 0l1.6 1.6a1 1 0 0 1 0 1.4l-9.2 9.2-3.4.8.8-3.4 9.2-9.2zM13.3 4.5 6.2 11.6l-.3 1.3 1.3-.3 7.1-7.1-1-1z"
      />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
      <path
        fill="currentColor"
        d="M7.5 3.5A1.5 1.5 0 0 1 9 2h2a1.5 1.5 0 0 1 1.5 1.5V4H16a.75.75 0 0 1 0 1.5h-.6l-.7 10.1A1.75 1.75 0 0 1 13 17.25H7a1.75 1.75 0 0 1-1.7-1.65L4.6 5.5H4A.75.75 0 0 1 4 4h3.5v-.5zM9 4h2v-.5a.5.5 0 0 0-.5-.5H9.5a.5.5 0 0 0-.5.5V4zm-2.9 1.5.7 9.95c.02.3.27.55.57.55h6.26c.3 0 .55-.25.57-.55l.7-9.95H6.1zM8.25 7.5a.75.75 0 0 1 .75.75v5a.75.75 0 0 1-1.5 0v-5a.75.75 0 0 1 .75-.75zm3.5 0a.75.75 0 0 1 .75.75v5a.75.75 0 0 1-1.5 0v-5a.75.75 0 0 1 .75-.75z"
      />
    </svg>
  );
}

function productMatchesTableSearch(product, query, heading) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return true;
  return [product.product_code, product.product_name, product.brand, heading, product.size_variant]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

function productHeadings(products, pageWidth) {
  const headingById = new Map();
  const pageNumbers = [...new Set(products.map((product) => product.page_number))].sort((a, b) => a - b);
  let carry = "";
  for (const pageNumber of pageNumbers) {
    const columns = sheetColumns(
      products.filter((product) => product.page_number === pageNumber),
      pageWidth
    );
    for (const column of columns) {
      for (const product of column.products) {
        const brand = String(product.brand || "").trim();
        if (brand) carry = brand;
        headingById.set(product.id, brand || carry);
      }
    }
  }
  return headingById;
}

function sheetColumns(products, pageWidth) {
  const threshold = Math.max(80, (pageWidth || 1000) * 0.08);
  const columns = [];
  const sorted = [...products].sort((a, b) => (a.qty_x ?? a.text_x ?? 0) - (b.qty_x ?? b.text_x ?? 0) || (a.qty_y ?? a.text_y ?? 0) - (b.qty_y ?? b.text_y ?? 0));
  for (const product of sorted) {
    const x = product.qty_x ?? product.text_x ?? 0;
    const column = columns.find((item) => Math.abs(item.x - x) <= threshold);
    if (column) column.products.push(product);
    else columns.push({ x, products: [product] });
  }
  for (const column of columns) {
    column.products.sort((a, b) => (a.qty_y ?? a.text_y ?? 0) - (b.qty_y ?? b.text_y ?? 0) || String(a.product_name).localeCompare(String(b.product_name)));
  }
  return columns;
}

function OrderSheetTable({ page, products, headingById, values, onChange, onCommit, showPage }) {
  if (!products.length) {
    return <p className="text-sm text-stone-500">{showPage ? "No matching products." : "No products were read on this page."}</p>;
  }
  const pageNumbers = [...new Set(products.map((product) => product.page_number))].sort((a, b) => a - b);
  return (
    <div className="space-y-4">
      {pageNumbers.map((pageNumber) => {
        const pageProducts = products.filter((product) => product.page_number === pageNumber);
        const columns = sheetColumns(pageProducts, page?.render_width);
        return (
          <div key={pageNumber} className="space-y-2">
            {showPage ? <h3 className="text-sm font-semibold text-stone-800">Page {pageNumber}</h3> : null}
            <div className={`grid gap-3 ${columns.length > 1 ? "lg:grid-cols-2 xl:grid-cols-3" : ""}`}>
              {columns.map((column) => {
                let lastBrand = "";
                return (
                  <div key={`${pageNumber}-${column.x}`} className="overflow-hidden rounded-xl border border-stone-200">
                    <ul>
                      {column.products.map((product) => {
                        const brand = String(headingById?.get(product.id) || product.brand || "").trim();
                        const heading = brand && brand !== lastBrand ? brand : "";
                        if (brand) lastBrand = brand;
                        const value = values[product.id] || "";
                        return (
                          <Fragment key={product.id}>
                            {heading ? (
                              <li className="border-b border-stone-200 bg-stone-900 px-3 py-2 text-sm font-semibold text-white">
                                {heading}
                              </li>
                            ) : null}
                            <li className="flex items-center gap-2 border-b border-stone-100 px-3 py-2 last:border-b-0">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-stone-900">{product.product_name}</p>
                                <p className="text-xs text-stone-500">
                                  {[product.product_code, product.size_variant, showPage ? `Page ${product.page_number}` : ""]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                              <input
                                value={value}
                                {...quantityFieldProps}
                                onChange={(event) => {
                                  const next = nextQuantityValue(value, event.target.value);
                                  onChange(product.id, next.value, next.invalid);
                                }}
                                onBlur={() => onCommit?.(product.id)}
                                aria-label={`Quantity for ${product.product_code || product.product_name}`}
                                className="h-11 w-16 shrink-0 rounded-lg border border-stone-300 bg-white text-center text-base text-stone-900 outline-none focus:border-emerald-600"
                              />
                            </li>
                          </Fragment>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SheetQuantityInputs({ page, products, values, onChange, onCommit }) {
  if (!page?.render_width || !page?.render_height) return null;
  return (
    <>
      {products.map((product) => {
        if (product.qty_x == null || product.qty_w == null) return null;
        const left = `${(product.qty_x / page.render_width) * 100}%`;
        const top = `${(product.qty_y / page.render_height) * 100}%`;
        const width = `${(product.qty_w / page.render_width) * 100}%`;
        const height = `${(product.qty_h / page.render_height) * 100}%`;
        const value = values[product.id] || "";
        return (
          <Fragment key={product.id}>
            <input
              value={value}
              {...quantityFieldProps}
              onChange={(event) => {
                const next = nextQuantityValue(value, event.target.value);
                onChange(product.id, next.value, next.invalid);
              }}
              onBlur={() => onCommit?.(product.id)}
              aria-label={`Quantity for ${product.product_code || product.product_name}`}
              title={`${product.product_code || ""} ${product.product_name}`.trim()}
              className="absolute rounded-sm border border-sky-500 bg-white/80 px-0 text-transparent caret-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              style={{ left, top, width, height }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute z-10 flex items-center justify-center overflow-hidden font-normal text-stone-900"
              style={{
                left,
                top,
                width,
                height,
                containerType: "size",
              }}
            >
              <span style={{ fontSize: "78cqh", lineHeight: 1, fontWeight: 400 }}>{value}</span>
            </span>
          </Fragment>
        );
      })}
    </>
  );
}

function PreviewMarkers({ page, orderItems, selected }) {
  if (!page?.render_width || !page?.render_height) return null;
  const boxStyle = (item) => ({
    left: `${(item.qty_x / page.render_width) * 100}%`,
    top: `${(item.qty_y / page.render_height) * 100}%`,
    width: `${(item.qty_w / page.render_width) * 100}%`,
    height: `${(item.qty_h / page.render_height) * 100}%`,
  });
  return (
    <>
      {selected?.qty_x != null && !orderItems.some((item) => item.id === selected.id) ? (
        <div
          className="pointer-events-none absolute rounded-sm border-2 border-sky-500"
          style={boxStyle(selected)}
        />
      ) : null}
      {orderItems.map((item) =>
        item.qty_x == null ? null : (
          <div
            key={item.id}
            className="pointer-events-none absolute flex items-center justify-center rounded-sm border-2 border-yellow-500 bg-yellow-300/80 text-[10px] font-bold text-stone-900"
            style={boxStyle(item)}
            title={`${item.product_name} · ${item.formatted_quantity}`}
          >
            {item.formatted_quantity}
          </div>
        )
      )}
    </>
  );
}

function PhotoMatchStatus({ phase, match, matchCount, error }) {
  if (!phase) return null;
  if (phase === "reading" || phase === "finding") {
    const steps = [
      { id: "reading", label: "Reading the product picture" },
      { id: "finding", label: "Finding the record" },
    ];
    return (
      <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-3" role="status" aria-live="polite">
        <div className="flex items-center gap-2">
          <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-stone-300 border-t-emerald-700" />
          <p className="text-sm font-medium text-stone-900">
            {phase === "finding" ? "Finding the record…" : "Reading the product picture…"}
          </p>
        </div>
        <ol className="mt-3 space-y-1.5">
          {steps.map((step) => {
            const done = phase === "finding" && step.id === "reading";
            const active = phase === step.id;
            return (
              <li key={step.id} className={`text-sm ${active ? "font-medium text-stone-900" : "text-stone-500"}`}>
                {done ? "Done" : active ? "Now" : "Next"} · {step.label}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }
  if (phase === "found" && match) {
    return (
      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3">
        <p className="text-xs font-medium uppercase tracking-wide text-emerald-800">Record found</p>
        <p className="mt-1 text-sm font-medium text-stone-900">{match.product_name}</p>
        <p className="text-sm text-stone-600">
          {[match.product_code || "No code", match.brand, `page ${match.page_number}`].filter(Boolean).join(" · ")}
        </p>
        {matchCount > 1 ? (
          <p className="mt-2 text-sm text-stone-600">Several similar records were found. Confirm the correct one below.</p>
        ) : (
          <p className="mt-2 text-sm text-stone-600">Select this record below, then enter the quantity.</p>
        )}
      </div>
    );
  }
  if (phase === "missing") {
    return (
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3">
        <p className="text-xs font-medium uppercase tracking-wide text-amber-800">Record not found</p>
        <p className="mt-1 text-sm text-stone-700">{error || "No matching record was found for this picture. Try another picture or search by name."}</p>
      </div>
    );
  }
  return null;
}

function MatchList({ items, loading, selectedId, onSelect }) {
  if (loading) return <p className="text-sm text-stone-500">Finding the record…</p>;
  if (!items?.length) return <p className="text-sm text-stone-500">No matches yet.</p>;
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id}>
          <button
            onClick={() => onSelect(item)}
            className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
              selectedId === item.id ? "border-emerald-600 bg-emerald-50" : "border-stone-200"
            }`}
          >
            <div className="font-medium">{item.product_name}</div>
            <div className="text-stone-500">
              {item.product_code || "No code"} · page {item.page_number}
              {item.brand ? ` · ${item.brand}` : ""}
              {typeof item.score === "number" ? ` · score ${item.score.toFixed(3)}` : ""}
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
