import type { Fighter } from "./engine";

/*
 * One mouth at a time. A line is shown when somebody starts saying it, stays
 * for as long as it takes, and the next one waits its turn.
 */

type Voice = { pitch: number; rate: number; lang?: string };
type Line = {
  text: string; voice: Voice; hz: number;
  /** Nobody in particular: the announcer, who gets no bubble. */
  who?: Fighter; double?: boolean;
  /** Said by both of him at once. */
  both?: boolean;
  /** Seconds before the script moves on, and seconds to show it for if there is no voice. */
  room: number; long: number;
  /** Not worth saying any more after this long in the line. */
  wait: number;
  /** From the railing: anybody in the ring talks over it. */
  aside?: boolean;
  at: number;
};
type Show = { say(who: Fighter, text: string, double?: boolean): void; hush(who: Fighter): void };

/** Malayalam looks like nothing else. A phone that cannot read it mumbles, which is what everybody hears anyway. */
const tongue = (text: string) => (/[\u0d00-\u0d7f]/.test(text) ? "ml-IN" : undefined);

/** About how long a phone takes over it, at an ordinary pace. */
function lengthOf(text: string) {
  const wide = (text.match(/[\u3000-\u9fff]/g) ?? []).length;
  return 0.35 + wide / 4 + (text.length - wide) / 14.5;
}

export class Talk {
  show: Show | null = null;
  muted = false;
  private queue: Line[] = [];
  private now: Line | null = null;
  /** Held on to: browsers forget to say it is over when nobody does. */
  private saying: SpeechSynthesisUtterance | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private voices: SpeechSynthesisVoice[] = [];
  private quit: () => void = () => undefined;

  /** `mumble` makes the noise of talking, where there is no voice to do it. */
  constructor(private mumble: (text: string, hz: number, rate: number) => void) {
    if (typeof speechSynthesis === "undefined") return;
    const get = () => { this.voices = speechSynthesis.getVoices(); };
    get();
    speechSynthesis.addEventListener?.("voiceschanged", get);
    this.quit = () => speechSynthesis.removeEventListener?.("voiceschanged", get);
  }

  add(l: Omit<Line, "at">) {
    const last = this.queue.at(-1) ?? this.now;
    if (l.double && last && last.text === l.text && last.who === l.who && !last.double) {
      last.both = true;
      if (last === this.now) this.show?.say(l.who!, l.text, true);
      return;
    }
    if (this.now?.aside && !l.aside) this.cut();
    // Small talk is only for when nobody is speaking.
    if (l.wait <= 0 && (this.now || this.queue.length)) return;
    this.queue.push({ ...l, at: performance.now() });
    this.next();
  }
  /** Something bigger is starting: whoever is speaking finishes, and the rest is forgotten. */
  clear() {
    this.queue = [];
  }

  private next() {
    if (this.now) return;
    let l = this.queue.shift();
    while (l && (performance.now() - l.at) / 1000 > Math.max(l.wait, 0.1)) l = this.queue.shift();
    if (!l) return;
    this.now = l;
    if (l.who) {
      this.show?.say(l.who, l.text, l.double);
      if (l.both) this.show?.say(l.who, l.text, true);
    }
    const line = l;
    const over = () => { if (this.now === line) this.end(); };
    const has = this.muted ? [] : this.voices.filter((q) => q.lang.toLowerCase().startsWith((tongue(line.text) ?? line.voice.lang ?? "en").slice(0, 2)));
    if (!has.length) {
      if (!this.muted) this.mumble(line.text, line.hz, line.voice.rate);
      this.timer = setTimeout(over, Math.max(line.who ? line.long : 0.5, 0.5) * 1000);
      return;
    }
    const u = new SpeechSynthesisUtterance(line.text);
    // The lower ones get a lower voice to start from, when there is a choice.
    const deep = has.filter((q) => /male|daniel|fred|alex|arthur|aaron|rishi|david|mark|guy/i.test(q.name) && !/female/i.test(q.name));
    const light = has.filter((q) => /female|samantha|karen|moira|tessa|zira|ting|mei/i.test(q.name));
    u.voice = (line.hz < 200 ? deep[0] : light[0]) ?? has[0];
    u.lang = u.voice.lang;
    u.pitch = line.voice.pitch;
    // A long line in a short scene is said faster, within reason.
    const need = lengthOf(line.text);
    u.rate = Math.max(line.voice.rate, Math.min(1.4, need / Math.max(0.5, line.room)));
    let began = false;
    u.onstart = () => { began = true; };
    u.onend = over;
    // Not allowed to speak yet: the words still get their time on the screen.
    u.onerror = () => { if (this.now !== line) return; if (!began && !this.muted) this.mumble(line.text, line.hz, line.voice.rate); if (began || this.muted) over(); else { clearTimeout(this.timer); this.timer = setTimeout(over, line.long * 1000); } };
    this.saying = u;
    // Some never say when they are done.
    this.timer = setTimeout(() => { if (this.now !== line) return; this.end(); speechSynthesis.cancel(); }, ((need / u.rate) * 2 + 2) * 1000);
    speechSynthesis.speak(u);
  }
  private end() {
    const l = this.now;
    clearTimeout(this.timer);
    this.now = this.saying = null;
    if (l?.who) this.show?.hush(l.who);
    this.next();
  }

  get busy() { return this.now !== null; }
  /** Yes, yes. Next. */
  cut() {
    this.queue = [];
    if (!this.now) return;
    if (this.saying) { this.saying.onend = this.saying.onerror = null; speechSynthesis.cancel(); }
    this.end();
  }

  mute(on: boolean) {
    this.muted = on;
    if (!on || !this.saying) return;
    // Cut off, but left up long enough to read.
    const line = this.now;
    this.saying.onend = this.saying.onerror = null;
    this.saying = null;
    clearTimeout(this.timer);
    speechSynthesis.cancel();
    this.timer = setTimeout(() => { if (this.now === line) this.end(); }, 900);
  }
  stop() {
    this.queue = [];
    this.now = this.show = null;
    clearTimeout(this.timer);
    if (this.saying) { this.saying.onend = this.saying.onerror = null; this.saying = null; }
    this.quit();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }
}
