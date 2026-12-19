/**
 * Upload endpoint for the IRIS app build. The build (GitHub Actions in
 * saadanqasmani/pacta-scholastica-ai) sends its OIDC token as the client
 * payload; only then is it given a token to upload straight into the
 * private Blob store. Visitors never use this route.
 */
import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { APP_PREFIX, pruneOldInstallers, uploaderIsTrusted, type Platform } from "@/lib/irisAppDownloads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PATH = /^iris-apps\/(windows|android)\/[\w.-]{1,120}$/;

export async function POST(request: NextRequest) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!pathname.startsWith(APP_PREFIX) || !PATH.test(pathname)) throw new Error("Bad path.");
        if (!(await uploaderIsTrusted(clientPayload))) throw new Error("Not allowed.");
        // Free space first: the store is capped at 1 GB on the Hobby plan.
        await pruneOldInstallers(pathname.split("/")[1] as Platform);
        return {
          allowedContentTypes: [
            "application/vnd.android.package-archive",
            "application/x-msdownload",
            "application/vnd.microsoft.portable-executable",
            "application/octet-stream",
          ],
          maximumSizeInBytes: 600 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
