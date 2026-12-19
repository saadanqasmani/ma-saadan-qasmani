/**
 * POST /api/iris/app  { code }  →  short-lived download links for the IRIS
 * apps, once the code matches IRIS_APP_CODE. See src/lib/irisAppDownloads.ts.
 */
import { NextRequest, NextResponse } from "next/server";
import { appCodeIsCorrect, downloadsConfigured, latestDownloads } from "@/lib/irisAppDownloads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A light brake on guessing: 8 wrong tries per address per 10 minutes.
const tries = new Map<string, { n: number; since: number }>();
const WINDOW = 10 * 60_000;
const MAX_WRONG = 8;

function tooMany(ip: string): boolean {
  const t = tries.get(ip);
  return Boolean(t && Date.now() - t.since < WINDOW && t.n >= MAX_WRONG);
}

function wrong(ip: string) {
  const t = tries.get(ip);
  if (!t || Date.now() - t.since >= WINDOW) tries.set(ip, { n: 1, since: Date.now() });
  else t.n += 1;
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const noStore = { "Cache-Control": "no-store" };
  if (!downloadsConfigured()) {
    return NextResponse.json({ error: "Downloads are not open yet." }, { status: 503, headers: noStore });
  }
  if (tooMany(ip)) {
    return NextResponse.json({ error: "Too many tries. Wait a few minutes." }, { status: 429, headers: noStore });
  }
  let code: unknown;
  try {
    code = ((await request.json()) as { code?: unknown }).code;
  } catch {
    code = undefined;
  }
  if (!appCodeIsCorrect(code)) {
    wrong(ip);
    return NextResponse.json({ error: "That code isn't right." }, { status: 401, headers: noStore });
  }
  tries.delete(ip);
  try {
    const downloads = await latestDownloads(request.nextUrl.origin);
    return NextResponse.json({ downloads, ios: null }, { headers: noStore });
  } catch (err) {
    console.error("[iris-app] listing downloads failed", err);
    return NextResponse.json({ error: "Downloads are unavailable right now." }, { status: 502, headers: noStore });
  }
}
