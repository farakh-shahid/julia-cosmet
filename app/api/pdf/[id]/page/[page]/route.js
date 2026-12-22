import { NextResponse } from "next/server";
import { getPage } from "@/lib/store";
import { isRemote, readBytes } from "@/lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const page = await getPage(params.id, Number(params.page));
  if (!page?.image_path) {
    return NextResponse.json({ error: "Page preview not found." }, { status: 404 });
  }
  try {
    if (isRemote(page.image_path)) {
      const { get } = await import("@vercel/blob");
      const result = await get(page.image_path, { access: "private" });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return NextResponse.json({ error: "Page preview not found." }, { status: 404 });
      }
      return new NextResponse(result.stream, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
        },
      });
    }
    const bytes = await readBytes(page.image_path);
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[page]", error);
    return NextResponse.json({ error: "Page preview not found." }, { status: 404 });
  }
}
