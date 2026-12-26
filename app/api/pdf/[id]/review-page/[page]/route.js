import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getPdf, listExportItems, listOrderItems, debugExportLookup } from "@/lib/store";
import { exportWorkPath } from "@/lib/files";
import { prepareExportPdf } from "@/lib/export-pdf";
import { renderPdfPage, stampQuantitiesOnImage } from "@/lib/pdf-render";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_request, { params }) {
  const pdf = await getPdf(params.id);
  if (!pdf) return NextResponse.json({ error: "PDF not found." }, { status: 404 });

  const pageNumber = Number(params.page);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pdf.page_count) {
    return NextResponse.json({ error: "Page preview not found." }, { status: 404 });
  }

  try {
    let exportPath = exportWorkPath(params.id);
    if (new URL(_request.url).searchParams.get("rebuild") === "1" || !fs.existsSync(exportPath)) {
      ({ outputPath: exportPath } = await prepareExportPdf(params.id));
    }

    const outputDir = path.join(path.dirname(exportPath), `${params.id}-review`);
    const rendered = await renderPdfPage(exportPath, outputDir, pageNumber, 2);
    const items = (await listExportItems(pdf.id)).filter((item) => Number(item.page_number) === pageNumber);
    await stampQuantitiesOnImage(rendered.imagePath, rendered, items);
    const bytes = fs.readFileSync(rendered.imagePath);
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[review-page]", error);
    let debug = null;
    try {
      const [exportItems, orderItems] = await Promise.all([
        listExportItems(params.id),
        listOrderItems(params.id),
      ]);
      debug = {
        idType: typeof params.id,
        id: params.id,
        pdfId: pdf.id,
        exportCount: Array.isArray(exportItems) ? exportItems.length : null,
        orderCount: Array.isArray(orderItems) ? orderItems.length : null,
        exportIsArray: Array.isArray(exportItems),
        postgres: Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim()),
        exportExists: fs.existsSync(exportWorkPath(params.id)),
        lookup: await debugExportLookup(params.id),
      };
    } catch (debugError) {
      debug = { debugError: debugError.message || "debug failed" };
    }
    return NextResponse.json(
      { error: error.message || "Could not open the review PDF.", debug },
      { status: error.status || 500 }
    );
  }
}
