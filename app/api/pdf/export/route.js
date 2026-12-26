import { NextResponse } from "next/server";
import fs from "fs";
import { Readable } from "stream";
import { prepareExportPdf } from "@/lib/export-pdf";
import { debugExportLookup, listExportItems } from "@/lib/store";
import { orderPdfDownloadFilename } from "@/lib/download-filename";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request) {
  try {
    const { pdfId, debug } = await request.json();
    if (!pdfId) return NextResponse.json({ error: "pdfId is required." }, { status: 400 });
    if (debug) {
      const items = await listExportItems(pdfId);
      return NextResponse.json({
        exportCount: items.length,
        lookup: await debugExportLookup(pdfId),
      });
    }

    const { outputPath } = await prepareExportPdf(pdfId);
    const stream = Readable.toWeb(fs.createReadStream(outputPath));
    const filename = orderPdfDownloadFilename();
    return new NextResponse(stream, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("[export]", error);
    return NextResponse.json(
      { error: error.message || "Could not update the PDF.", ...(error.extra || {}) },
      { status: error.status || 500 }
    );
  }
}
