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
import { createHmac } from "node:crypto";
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

// ── Private GitHub releases (current store) ────────────────────────────────
// The app build publishes the installers as release files in a PRIVATE repo.
// IRIS_RELEASES_TOKEN (Vercel env, fine-grained, Contents: read on that repo)
// lets the server read them. Visitors get a link to /api/iris/app/file that
// carries a signed 30-minute ticket; it redirects to GitHub's own temporary
// download address, so the files never get a permanent public URL.
export const RELEASES_REPO = "saadanqasmani/iris-app-releases";
const ASSET_NAME: Record<Platform, RegExp> = { windows: /\.exe$/i, android: /\.apk$/i };

function releasesToken(): string | null {
  return process.env.IRIS_RELEASES_TOKEN?.trim() || null;
}

async function gh(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${releasesToken()}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "iris-downloads",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
}

interface GhAsset { id: number; name: string; size: number; updated_at: string }

async function newestAssets(): Promise<Partial<Record<Platform, GhAsset>>> {
  const r = await gh(`/repos/${RELEASES_REPO}/releases?per_page=10`, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(`GitHub releases: ${r.status}`);
  const releases = (await r.json()) as { draft: boolean; assets: GhAsset[] }[];
  const out: Partial<Record<Platform, GhAsset>> = {};
  for (const rel of releases) {
    if (rel.draft) continue;
    for (const platform of PLATFORMS) {
      if (out[platform]) continue;
      const a = rel.assets.find((x) => ASSET_NAME[platform].test(x.name));
      if (a) out[platform] = a;
    }
  }
  return out;
}

function ticketKey(): string {
  return `${releasesToken() ?? ""}|${process.env.IRIS_APP_CODE ?? ""}`;
}

function signTicket(assetId: number, validUntil: number): string {
  const body = `${assetId}.${validUntil}`;
  const mac = createHmac("sha256", ticketKey()).update(body).digest("base64url");
  return `${body}.${mac}`;
}

/** The asset id a ticket allows, or null if it is forged or expired. */
export function readTicket(ticket: string | null): number | null {
  if (!ticket || !releasesToken()) return null;
  const [id, until, mac] = ticket.split(".");
  if (!id || !until || !mac || Number(until) < Date.now()) return null;
  const expected = createHmac("sha256", ticketKey()).update(`${id}.${until}`).digest("base64url");
  return sameSecret(mac, expected) ? Number(id) : null;
}

/** GitHub's own short-lived download address for a private release file. */
export async function assetDownloadUrl(assetId: number): Promise<string | null> {
  const r = await gh(`/repos/${RELEASES_REPO}/releases/assets/${assetId}`, {
    headers: { Accept: "application/octet-stream" },
    redirect: "manual",
  });
  return r.headers.get("location");
}

async function githubDownloads(origin: string): Promise<AppDownload[]> {
  const assets = await newestAssets();
  const validUntil = Date.now() + LINK_MINUTES * 60_000;
  const out: AppDownload[] = [];
  for (const platform of PLATFORMS) {
    const a = assets[platform];
    if (!a) continue;
    out.push({
      platform,
      name: a.name,
      url: `${origin}/api/iris/app/file?t=${encodeURIComponent(signTicket(a.id, validUntil))}`,
      size: a.size,
      uploadedAt: new Date(a.updated_at).toISOString(),
    });
  }
  return out;
}

/** The newest installer per platform, each with a fresh short-lived link. */
export async function latestDownloads(origin = "https://www.saadanqasmani.com"): Promise<AppDownload[]> {
  if (releasesToken()) return githubDownloads(origin);
  return blobDownloads();
}

/** Earlier store (Vercel Blob), used only while IRIS_RELEASES_TOKEN is unset. */
async function blobDownloads(): Promise<AppDownload[]> {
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
