/**
 * GET /api/iris/app/file?t=<ticket>  →  redirect to GitHub's temporary
 * download address for one private release file. The ticket comes from
 * POST /api/iris/app after the download code was checked, and expires
 * after 30 minutes. See src/lib/irisAppDownloads.ts.
 */
import { NextRequest, NextResponse } from "next/server";
import { assetDownloadUrl, readTicket } from "@/lib/irisAppDownloads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const assetId = readTicket(request.nextUrl.searchParams.get("t"));
  if (assetId === null) {
    return new NextResponse("This download link has expired. Enter the code again on the download page.", {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }
  try {
    const url = await assetDownloadUrl(assetId);
    if (!url) throw new Error("no redirect");
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[iris-app] file redirect failed", err);
    return new NextResponse("The download is unavailable right now.", { status: 502 });
  }
}
