import { NextResponse } from "next/server";
import fs from "fs";
import crypto from "crypto";
import { isHosted } from "@/lib/cloud";
import { getPdf, listProducts, repairProducts } from "@/lib/store";
import { photoWorkPath, readBytes } from "@/lib/files";
import { preprocessProductPhoto } from "@/lib/preprocess";
import { recognizeImage } from "@/lib/ocr";
import { searchProducts } from "@/lib/match";
import { usefulOcrText, extractBarcodeDigits } from "@/lib/ocr-text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let pdfId = "";
    let bytes = null;

    if (contentType.includes("application/json")) {
      if (!isHosted()) {
        return NextResponse.json({ error: "Hosted picture upload is not configured." }, { status: 400 });
      }
      const body = await request.json();
      pdfId = body.pdfId;
      if (!body.blobUrl) {
        return NextResponse.json({ error: "Choose or capture a product picture." }, { status: 400 });
      }
      bytes = await readBytes(body.blobUrl);
    } else {
      const form = await request.formData();
      pdfId = form.get("pdfId");
      const file = form.get("file");
      if (!file || typeof file === "string") {
        return NextResponse.json({ error: "Choose or capture a product picture." }, { status: 400 });
      }
      bytes = Buffer.from(await file.arrayBuffer());
    }

    if (!pdfId) return NextResponse.json({ error: "Upload and process a PDF first." }, { status: 400 });
    const pdf = await getPdf(pdfId);
    if (!pdf || pdf.status !== "ready") {
      return NextResponse.json({ error: "Process the order PDF before matching a product." }, { status: 400 });
    }

    const id = crypto.randomUUID();
    const originalPath = photoWorkPath(`${id}-original`);
    const processedPath = photoWorkPath(`${id}-ocr.png`);
    fs.writeFileSync(originalPath, bytes);

    let photo;
    try {
      photo = await preprocessProductPhoto(originalPath, processedPath);
    } catch (error) {
      console.error("[match] preprocess", error);
      return NextResponse.json({ error: "Could not read that picture." }, { status: 400 });
    }

    if (photo.blurry) {
      return NextResponse.json(
        {
          error: "The product picture looks blurry. Retake it in better light, closer to the label.",
          blurry: true,
          stdev: photo.stdev,
        },
        { status: 422 }
      );
    }

    const ocrPasses = [];
    ocrPasses.push(await recognizeImage(processedPath, { psm: 11 }));
    ocrPasses.push(await recognizeImage(processedPath, { psm: 6 }));
    if (photo.cropPath) {
      ocrPasses.push(await recognizeImage(photo.cropPath, { psm: 6 }));
      ocrPasses.push(await recognizeImage(photo.cropPath, { psm: 4 }));
    }
    const rawText = ocrPasses
      .map((pass) => pass.text || "")
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const text = usefulOcrText(rawText);
    const barcodes = extractBarcodeDigits(rawText);
    if (!text && !barcodes.length) {
      return NextResponse.json(
        { error: "No readable text was found on the product picture.", ocrText: rawText },
        { status: 422 }
      );
    }

    await repairProducts(pdfId);
    const products = await listProducts(pdfId);
    const query = [text, ...barcodes].filter(Boolean).join(" ");
    const matches = searchProducts(products, query, 16);
    if (!matches.length) {
      return NextResponse.json({
        error: barcodes.length
          ? "Barcode digits were read, but products are matched by name, not barcode. Try manual search."
          : "Product not found. Try manual search.",
        ocrText: text || rawText,
        barcodes,
        matches: [],
        photoId: id,
      });
    }

    const best = matches[0];
    const bestToken = best.tokenScore || 0;
    const similar = matches.filter((item) => (item.tokenScore || 0) >= bestToken - 0.2);
    return NextResponse.json({
      ocrText: text || rawText,
      barcodes,
      photoId: id,
      best,
      matches,
      multipleSimilar: similar.length > 1,
    });
  } catch (error) {
    console.error("[match]", error);
    return NextResponse.json({ error: "OCR processing failure while reading the product picture." }, { status: 500 });
  }
}
