import { NextResponse } from "next/server";
import fs from "fs";
import { Readable } from "stream";
import { getPdf, listExportItems } from "@/lib/store";
import { materialize, pdfWorkPath, exportWorkPath } from "@/lib/files";
import { writeQuantitiesToPdf } from "@/lib/pdf-write";
import { orderPdfDownloadFilename } from "@/lib/download-filename";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request) {
  try {
    const { pdfId } = await request.json();
    if (!pdfId) return NextResponse.json({ error: "pdfId is required." }, { status: 400 });
    const pdf = await getPdf(pdfId);
    if (!pdf) return NextResponse.json({ error: "PDF not found." }, { status: 404 });

    const items = await listExportItems(pdfId);
    if (!items.length) {
      return NextResponse.json({ error: "Add at least one product quantity first." }, { status: 400 });
    }

    const blocked = items.filter(
      (item) =>
        item.qty_pdf_x == null ||
        item.box_status === "uncertain" ||
        item.qty_pdf_w == null
    );
    if (blocked.length) {
      return NextResponse.json(
        {
          error: "Some quantity boxes are uncertain. Set them on the PDF preview before download.",
          products: blocked.map((item) => ({
            id: item.id,
            name: item.product_name,
            page: item.page_number,
          })),
        },
        { status: 409 }
      );
    }

    const sourcePath = await materialize(pdf.file_path, pdfWorkPath(pdfId));
    const outputPath = exportWorkPath(pdfId);
    await writeQuantitiesToPdf({
      sourcePath,
      outputPath,
      items: items.map((item) => ({
        ...item,
        manual_position: item.box_status === "manual" || item.box_status === "detected" || item.box_status === "estimated",
      })),
    });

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
    return NextResponse.json({ error: error.message || "Could not update the PDF." }, { status: 500 });
  }
}
