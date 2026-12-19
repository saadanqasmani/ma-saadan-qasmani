/**
 * The IRIS app downloads (Windows and Android), kept behind a code.
 *
 * - The code lives only in the IRIS_APP_CODE environment variable. There is
 *   no fallback in the source, which is public. Case and spaces are ignored,
 *   so "DJ Man OTTO" and "djmanotto" both work.
 * - The installers sit in a PRIVATE Vercel Blob store. A visitor with the
 *   right code gets short-lived signed links (30 minutes), never a
 *   permanent address.
 * - Only the app's own build (GitHub Actions in saadanqasmani/pacta-scholastica-ai)
 *   can upload. It proves who it is with GitHub's OIDC token, so no secret
 *   has to be stored in GitHub. IRIS_APP_UPLOAD_KEY is a manual fallback.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";
import { del, issueSignedToken, list, presignUrl } from "@vercel/blob";

export const APP_PREFIX = "iris-apps/";
export const APP_REPO = "saadanqasmani/pacta-scholastica-ai";
export const UPLOAD_AUDIENCE = "saadanqasmani.com/iris-app-upload";
export const PLATFORMS = ["windows", "android"] as const;
export type Platform = (typeof PLATFORMS)[number];

const LINK_MINUTES = 30;

function normalise(code: string): string {
  return code.replace(/\s+/g, "").toLowerCase();
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** null when no code is configured (downloads then stay closed). */
export function downloadsConfigured(): boolean {
  return Boolean(process.env.IRIS_APP_CODE?.trim());
}

export function appCodeIsCorrect(entered: unknown): boolean {
  const expected = process.env.IRIS_APP_CODE;
  if (!expected?.trim() || typeof entered !== "string") return false;
  return sameSecret(normalise(entered), normalise(expected));
}

const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";
const githubKeys = createRemoteJWKSet(new URL(`${GITHUB_ISSUER}/.well-known/jwks`));

/** True for a GitHub Actions OIDC token minted by the app repo, or the manual upload key. */
export async function uploaderIsTrusted(credential: string | null): Promise<boolean> {
  if (!credential) return false;
  const key = process.env.IRIS_APP_UPLOAD_KEY;
  if (key && sameSecret(credential, key)) return true;
  try {
    const { payload } = await jwtVerify(credential, githubKeys, {
      issuer: GITHUB_ISSUER,
      audience: UPLOAD_AUDIENCE,
    });
    // Fork pull requests never receive an id-token, so the repository claim is enough.
    return payload.repository === APP_REPO && payload.repository_owner === APP_REPO.split("/")[0];
  } catch {
    return false;
  }
}

export interface AppDownload {
  platform: Platform;
  name: string;
  url: string;
  size: number;
  uploadedAt: string;
}

/** The newest installer per platform, each with a fresh short-lived link. */
export async function latestDownloads(): Promise<AppDownload[]> {
  const { blobs } = await list({ prefix: APP_PREFIX, limit: 1000 });
  const out: AppDownload[] = [];
  const validUntil = Date.now() + LINK_MINUTES * 60_000;
  for (const platform of PLATFORMS) {
    const newest = blobs
      .filter((b) => b.pathname.startsWith(`${APP_PREFIX}${platform}/`))
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())[0];
    if (!newest) continue;
    const token = await issueSignedToken({ pathname: newest.pathname, operations: ["get"], validUntil });
    const { presignedUrl } = await presignUrl(token, { operation: "get", pathname: newest.pathname, validUntil, access: "private" });
    out.push({
      platform,
      // Uploads carry a random suffix ("IRIS-android-7cyeh….apk"); show the plain name.
      name: (newest.pathname.split("/").pop() ?? newest.pathname).replace(/-[A-Za-z0-9]{20,}(?=\.[a-z]+$)/, ""),
      url: presignedUrl,
      size: newest.size,
      uploadedAt: new Date(newest.uploadedAt).toISOString(),
    });
  }
  return out;
}

/**
 * Before a new build uploads, delete all but the newest installer for that
 * platform. The newest stays as the fallback if the upload fails, so the
 * store holds at most two per platform and stays under the 1 GB Hobby quota.
 */
export async function pruneOldInstallers(platform: Platform): Promise<number> {
  const { blobs } = await list({ prefix: `${APP_PREFIX}${platform}/`, limit: 1000 });
  const stale = blobs
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
    .slice(1)
    .map((b) => b.url);
  if (stale.length) await del(stale);
  return stale.length;
}
