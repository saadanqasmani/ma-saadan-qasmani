import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { IRIS_COOKIE, tokenIsValid } from "@/lib/irisGate";
import { OPS_COOKIE, opsTokenIsValid } from "@/lib/ops/gate";
import { defaultLocale, isLocale } from "@/lib/i18n/config";

/**
 * Three jobs, on three unrelated paths.
 *
 * The language one is the reason every request comes through here. English
 * keeps the bare paths the site has always had, so /work is still /work and
 * nothing already linked or indexed moves; the app underneath is organised
 * by language, so /work is rewritten to /en/work on the way in. A rewrite
 * rather than a redirect: the reader's URL does not change, and the
 * prerendered English page is the one that answers.
 *
 * Nobody is redirected by their browser's language header. A visitor who
 * asked for a page in English gets it in English, and the switcher in the
 * header is what changes that. Guessing would break shared links and give
 * search engines a different page than the one they asked for.
 *
 * The admin gate keeps the session cookie fresh and turns away anonymous
 * visitors before a dashboard page renders; the layout checks the admins
 * allowlist as well, so this is the cheap first gate rather than the only
 * one.
 *
 * The IRIS gate refuses the explainer film to anyone who has not entered the
 * access code. It has to live here because the film is a file in public/,
 * and a page cannot guard a file it does not serve.
 *
 * The IRIS app at /iris is the product itself, built from iris/ into
 * public/iris. It sits behind the same access code as the film until
 * IRIS_APP_PUBLIC is set to "true", and every address inside it is answered
 * with its one page, because it routes in the browser.
 *
 * And one redirect: Edveko was built here and now lives at edveko.com, so
 * the paths it used are sent on rather than left to 404.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Edveko lived here, under two names, until it moved to a domain of its
  // own. Anybody still holding a link to either is sent on rather than
  // shown a 404, which costs one line and is the difference between a
  // bookmark that works and one that looks like the thing was abandoned.
  if (pathname === "/edviko" || pathname.startsWith("/edviko/") ||
      pathname === "/taraki" || pathname.startsWith("/taraki/")) {
    return NextResponse.redirect("https://edveko.com", 308);
  }

  if (pathname === "/iris-explainer.html") return irisGate(request);
  if (pathname === "/iris" || pathname.startsWith("/iris/")) return irisApp(request);
  if (pathname.startsWith("/admin")) return adminGate(request);
  if (pathname.startsWith("/ops")) return opsGate(request);
  // Game night has its own root layout outside the language tree. The page
  // asks for the word itself, so it only needs to skip the language rewrite.
  if (pathname === "/play" || pathname.startsWith("/play/")) return NextResponse.next();

  return languageRewrite(request);
}

/** Puts the English site back under the locale segment it now lives in. */
function languageRewrite(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split("/")[1];

  // Already asking for a language by name: that segment is the locale.
  if (isLocale(first)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/${defaultLocale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

/** The workroom. Nothing is served without the code, not even a login screen. */
async function opsGate(request: NextRequest) {
  if (await opsTokenIsValid(request.cookies.get(OPS_COOKIE)?.value)) return NextResponse.next();
  if (request.nextUrl.pathname === "/ops/unlock") return NextResponse.next();
  return new NextResponse(null, { status: 404 });
}

/**
 * The IRIS app. Without the code, a page request is sent to the code box
 * (and back here once it is entered) and a file request is refused.
 */
async function irisApp(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isFile = /\.[^/]+$/.test(pathname);
  const open =
    process.env.IRIS_APP_PUBLIC === "true" ||
    (await tokenIsValid(request.cookies.get(IRIS_COOKIE)?.value));

  if (!open) {
    if (isFile) return new NextResponse(null, { status: 404 });
    const url = request.nextUrl.clone();
    url.pathname = "/work/iris";
    url.search = "?next=iris";
    url.hash = "film";
    return NextResponse.redirect(url);
  }

  if (isFile) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/iris/index.html";
  return NextResponse.rewrite(url);
}

/** Sends an uncoded visitor back to the page that asks for the code. */
async function irisGate(request: NextRequest) {
  const unlocked = await tokenIsValid(request.cookies.get(IRIS_COOKIE)?.value);
  if (unlocked) return NextResponse.next();

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = "/work/iris";
  redirectUrl.search = "";
  redirectUrl.hash = "film";
  return NextResponse.redirect(redirectUrl);
}

async function adminGate(request: NextRequest) {
  const response = NextResponse.next({ request });

  // Accept both the public names and the ones the Vercel/Supabase
  // integration injects, so the gate works whichever way the project was set
  // up. Read inline rather than imported: middleware runs on the edge.
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim();
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim();

  // Not configured: let the page render its own "not connected" notice.
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isLogin = request.nextUrl.pathname.startsWith("/admin/login");

  if (!user && !isLogin) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin/login";
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  /**
   * Everything except the framework's own paths, the API, and files served
   * from public/ — a request for /logo.png is not a page and has no
   * language. The IRIS film is the one file that is matched anyway, because
   * it is the one file behind a gate, and so are the IRIS app's own files.
   */
  matcher: [
    "/((?!_next/|api/|.*\\.[^/]+$).*)",
    "/iris-explainer.html",
    "/iris/:path*",
  ],
};
