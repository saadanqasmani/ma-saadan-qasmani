import { NextResponse } from "next/server";
import { playCookieFrom, playTokenIsValid } from "@/lib/play/gate";
import { PlayError, handle } from "@/lib/play/server";

/**
 * Game night's one door. Every call carries the play cookie (or gets a 404,
 * like the rest of /play) and, inside a room, the player's own token.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await playTokenIsValid(playCookieFrom(request)))) return new NextResponse(null, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad-request" }, { status: 400 });
  }

  try {
    const result = await handle(body);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof PlayError) {
      return NextResponse.json({ error: error.code }, { status: error.status });
    }
    console.error("play", error);
    return NextResponse.json({ error: "server" }, { status: 500 });
  }
}
