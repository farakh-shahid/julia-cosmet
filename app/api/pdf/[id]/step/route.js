import { NextResponse } from "next/server";
import { processNextPage } from "@/lib/process-pdf";
import { pdfStatus } from "@/lib/pdf-status";
import { getPdf } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(_request, { params }) {
  const pdf = await getPdf(params.id);
  if (!pdf) return NextResponse.json({ error: "PDF not found." }, { status: 404 });
  await processNextPage(params.id);
  const status = await pdfStatus(params.id);
  return NextResponse.json(status);
}
