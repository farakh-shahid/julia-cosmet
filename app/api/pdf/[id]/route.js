import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getPdf, deletePdfRecord, listPageFiles } from "@/lib/store";
import { pdfStatus } from "@/lib/pdf-status";
import { removeStored, pageWorkDir, pdfWorkPath, exportWorkPath } from "@/lib/files";
import { PAGE_DIR } from "@/lib/paths";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const status = await pdfStatus(params.id);
  if (!status) return NextResponse.json({ error: "PDF not found." }, { status: 404 });
  return NextResponse.json(status);
}

export async function DELETE(_request, { params }) {
  const pdf = await getPdf(params.id);
  if (!pdf) return NextResponse.json({ error: "PDF not found." }, { status: 404 });

  const pages = await listPageFiles(params.id);
  await deletePdfRecord(params.id);

  await removeStored(pdf.file_path);
  for (const page of pages) await removeStored(page.image_path);

  const pageDir = pageWorkDir(params.id);
  if (fs.existsSync(pageDir)) fs.rmSync(pageDir, { recursive: true, force: true });
  const localPageDir = path.join(PAGE_DIR, params.id);
  if (localPageDir !== pageDir && fs.existsSync(localPageDir)) {
    fs.rmSync(localPageDir, { recursive: true, force: true });
  }
  const workPdf = pdfWorkPath(params.id);
  if (fs.existsSync(workPdf)) fs.unlinkSync(workPdf);
  const exportPath = exportWorkPath(params.id);
  if (fs.existsSync(exportPath)) fs.unlinkSync(exportPath);

  return NextResponse.json({ ok: true });
}
