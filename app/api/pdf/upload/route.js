import { NextResponse } from "next/server";
import crypto from "crypto";
import { isHosted } from "@/lib/cloud";
import { insertPdf } from "@/lib/store";
import { readBytes, saveBytes } from "@/lib/files";
import { startProcessing } from "@/lib/process-pdf";
import { MAX_PDF_BYTES, MAX_PDF_LABEL } from "@/lib/pdf-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function assertPdf(bytes, name, type) {
  if (!name.toLowerCase().endsWith(".pdf") && type !== "application/pdf") {
    throw new Error("Invalid PDF file.");
  }
  if (bytes.length < 8 || bytes.slice(0, 4).toString() !== "%PDF") {
    throw new Error("Invalid PDF file.");
  }
  if (bytes.length > MAX_PDF_BYTES) {
    const error = new Error(`PDF must be ${MAX_PDF_LABEL} or smaller.`);
    error.status = 400;
    throw error;
  }
}

export async function POST(request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    const id = crypto.randomUUID();
    let name = "order.pdf";
    let stored = "";

    if (contentType.includes("application/json")) {
      if (!isHosted()) {
        return NextResponse.json({ error: "Hosted upload is not configured." }, { status: 400 });
      }
      const body = await request.json();
      name = body.name || "order.pdf";
      if (!body.blobUrl) return NextResponse.json({ error: "Choose a PDF file to upload." }, { status: 400 });
      const bytes = await readBytes(body.blobUrl);
      assertPdf(bytes, name, "application/pdf");
      stored = body.blobUrl;
    } else {
      const form = await request.formData();
      const file = form.get("file");
      if (!file || typeof file === "string") {
        return NextResponse.json({ error: "Choose a PDF file to upload." }, { status: 400 });
      }
      name = file.name || "order.pdf";
      const bytes = Buffer.from(await file.arrayBuffer());
      assertPdf(bytes, name, file.type || "");
      stored = await saveBytes(`uploads/${id}.pdf`, bytes, "application/pdf");
    }

    await insertPdf({
      id,
      original_name: name,
      file_path: stored,
      status: "queued",
      progress_message: "Upload saved. Waiting to process…",
      created_at: new Date().toISOString(),
    });

    if (!isHosted()) startProcessing(id);
    return NextResponse.json({ id, name, status: "queued" });
  } catch (error) {
    console.error("[upload]", error);
    return NextResponse.json({ error: error.message || "Could not upload the PDF." }, { status: error.status || 500 });
  }
}
