import localFont from "next/font/local";
import type { Locale } from "@/lib/i18n/config";

/**
 * A typeface set per script.
 *
 * The Latin faces carry the site's voice, and none of them draw an Arabic,
 * Urdu or Cyrillic glyph. Falling back silently would leave a reader with
 * whatever their system happened to have, which for Nastaliq usually means
 * Naskh and for Cyrillic usually means something that does not match the
 * page at all. So each script gets faces chosen for it rather than
 * inherited: Amiri for Arabic, because the site is literary and Amiri is a
 * book Naskh; Nastaliq for Urdu, because Urdu readers read Nastaliq and a
 * Naskh Urdu page reads as a foreign one; Literata for Russian, drawn for
 * long-form screen reading and cut with a Cyrillic that belongs to the same
 * design rather than being bolted on.
 *
 * Only the Latin faces preload. The rest are fetched by the pages that name
 * them, so an English visitor never pays for an Arabic font.
 *
 * The files are self-hosted in src/fonts (from Google Fonts, under the SIL
 * Open Font License, which each file carries), so a build never depends on
 * reaching Google. Latin faces are cut to Google's latin and latin-ext
 * ranges, with Cyrillic added for Literata and Inter.
 */

const instrumentSerif = localFont({
  src: [
    { path: "../../fonts/instrument-serif/instrument-serif-400-italic.woff2", weight: "400", style: "italic" },
    { path: "../../fonts/instrument-serif/instrument-serif-400.woff2", weight: "400", style: "normal" },
  ],
  variable: "--font-latin-display",
});

const newsreader = localFont({
  src: [
    { path: "../../fonts/newsreader/newsreader-300-italic.woff2", weight: "300", style: "italic" },
    { path: "../../fonts/newsreader/newsreader-400-italic.woff2", weight: "400", style: "italic" },
    { path: "../../fonts/newsreader/newsreader-500-italic.woff2", weight: "500", style: "italic" },
    { path: "../../fonts/newsreader/newsreader-600-italic.woff2", weight: "600", style: "italic" },
    { path: "../../fonts/newsreader/newsreader-300.woff2", weight: "300", style: "normal" },
    { path: "../../fonts/newsreader/newsreader-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/newsreader/newsreader-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/newsreader/newsreader-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-latin-serif",
});

const instrumentSans = localFont({
  src: [
    { path: "../../fonts/instrument-sans/instrument-sans-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/instrument-sans/instrument-sans-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/instrument-sans/instrument-sans-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-latin-sans",
});

const amiri = localFont({
  src: [
    { path: "../../fonts/amiri/amiri-400-italic.woff2", weight: "400", style: "italic" },
    { path: "../../fonts/amiri/amiri-700-italic.woff2", weight: "700", style: "italic" },
    { path: "../../fonts/amiri/amiri-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/amiri/amiri-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-arabic-serif",
  display: "swap",
  preload: false,
});

const notoSansArabic = localFont({
  src: [
    { path: "../../fonts/noto-sans-arabic/noto-sans-arabic-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/noto-sans-arabic/noto-sans-arabic-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/noto-sans-arabic/noto-sans-arabic-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-arabic-sans",
  display: "swap",
  preload: false,
});

const notoNastaliqUrdu = localFont({
  src: [
    { path: "../../fonts/noto-nastaliq-urdu/noto-nastaliq-urdu-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/noto-nastaliq-urdu/noto-nastaliq-urdu-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/noto-nastaliq-urdu/noto-nastaliq-urdu-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-urdu",
  display: "swap",
  preload: false,
});

const literata = localFont({
  src: [
    { path: "../../fonts/literata/literata-300-italic.woff2", weight: "300", style: "italic" },
    { path: "../../fonts/literata/literata-400-italic.woff2", weight: "400", style: "italic" },
    { path: "../../fonts/literata/literata-500-italic.woff2", weight: "500", style: "italic" },
    { path: "../../fonts/literata/literata-600-italic.woff2", weight: "600", style: "italic" },
    { path: "../../fonts/literata/literata-300.woff2", weight: "300", style: "normal" },
    { path: "../../fonts/literata/literata-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/literata/literata-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/literata/literata-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-cyrillic-serif",
  display: "swap",
  preload: false,
});

const inter = localFont({
  src: [
    { path: "../../fonts/inter/inter-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/inter/inter-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/inter/inter-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-cyrillic-sans",
  display: "swap",
  preload: false,
});

/** The Latin faces load on every page: the wordmark and the logo use them. */
const latin = `${instrumentSerif.variable} ${newsreader.variable} ${instrumentSans.variable}`;

const byLocale: Record<Locale, string> = {
  en: latin,
  de: latin,
  tr: latin,
  ar: `${latin} ${amiri.variable} ${notoSansArabic.variable}`,
  ur: `${latin} ${notoNastaliqUrdu.variable}`,
  ru: `${latin} ${literata.variable} ${inter.variable}`,
};

/**
 * The class list for <html>: the font variables this language needs, plus a
 * script class that globals.css uses to point --font-display and friends at
 * them.
 */
export function fontClassNames(locale: Locale): string {
  const script =
    locale === "ar" ? "script-arabic" : locale === "ur" ? "script-urdu" : locale === "ru" ? "script-cyrillic" : "script-latin";
  return `${byLocale[locale]} ${script}`;
}
