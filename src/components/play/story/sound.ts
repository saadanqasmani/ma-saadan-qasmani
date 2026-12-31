import { kitOf } from "@/lib/play/fight/rules";
import type { SceneId } from "@/lib/play/story/levels";
import { STREET, TERRACE, type Song } from "../race/band";
import { Sound } from "../fight/sound";
import type { Engine, Stage as Phase } from "../fight/engine";
import type { Line, Story, StoryEvent } from "./engine";

/** Every place has a tune of its own. */
const SONGS: Record<SceneId, Song> = {
  home: { bpm: 74, form: ["a"], parts: { a: { full: 0, lead: "ney", chords: ["Dm", "Am", "F", "E"], tune: ["D4 - - - F4 - - -", "E4 - - - - - . .", "F4 - - - A4 - G4 -", "E4 - - - - - . ."] } } },
  street: STREET,
  jungle: { bpm: 104, form: ["a", "b", "a", "c"], parts: {
    a: { full: 2, lead: "ney", chords: ["Em", "Em", "F", "Em"], tune: ["E4 . E4 . G4 - F4 E4", "B4 - . A4 G4 - F4 -", "A4 . A4 . C5 - B4 A4", "G4 - F4 - E4 - . ."] },
    b: { full: 3, lead: "both", chords: ["Am", "Em", "F", "Em"], tune: ["C5 - B4 A4 C5 - E5 -", "B4 - G4 E4 G4 - B4 -", "A4 C5 A4 F4 A4 C5 A4 F4", "E4 - . E4 G4 F4 E4 -"] },
    c: { full: 1, lead: "none", chords: ["Em", "F", "Em", "F"], tune: [". . . . . . . .", ". . . . . . . .", ". . . . . . . .", ". . . . . . . ."] },
  } },
  clock: { bpm: 120, form: ["a", "a", "b", "c"], parts: {
    a: { full: 1, lead: "saz", chords: ["Cm", "Cm", "Ab", "G"], tune: ["C4 . G4 . Eb4 . G4 .", "C4 . G4 . Eb4 . G4 .", "C4 . Ab4 . Eb4 . Ab4 .", "B3 . G4 . D4 . G4 ."] },
    b: { full: 3, lead: "both", chords: ["Cm", "Bb", "Ab", "G"], tune: ["G5 - Eb5 C5 Eb5 - G5 -", "F5 - D5 Bb4 D5 - F5 -", "Eb5 - C5 Ab4 C5 - Eb5 -", "D5 - B4 G4 B4 - D5 -"] },
    c: { full: 2, lead: "ney", chords: ["Fm", "Cm", "Fm", "G"], tune: ["Ab4 - - - C5 - - -", "G4 - - - Eb4 - - -", "F4 - Ab4 - C5 - Eb5 -", "D5 - - - B4 - . ."] },
  } },
  desert: { bpm: 132, form: ["a", "b", "a", "c"], parts: {
    a: { full: 3, lead: "saz", chords: ["E", "E", "F", "E"], tune: ["E4 E4 F4 G#4 F4 E4 F4 G#4", "A4 - G#4 F4 G#4 - E4 -", "A4 A4 C5 A4 G#4 A4 F4 -", "E4 F4 G#4 F4 E4 - . ."] },
    b: { full: 3, lead: "both", chords: ["Am", "G", "F", "E"], tune: ["E5 - C5 A4 C5 - E5 -", "D5 - B4 G4 B4 - D5 -", "C5 - A4 F4 A4 - C5 -", "B4 - G#4 E4 F4 - G#4 -"] },
    c: { full: 2, lead: "ney", chords: ["Dm", "E", "Dm", "E"], tune: ["D5 - - - F5 - E5 D5", "E5 - - - - - . .", "D5 - C5 - B4 - A4 -", "G#4 - - - E4 - . ."] },
  } },
  roof: { bpm: 126, form: ["a", "b", "a", "b"], parts: {
    a: { full: 2, lead: "saz", chords: ["Am", "C", "G", "Am"], tune: ["A4 . C5 D5 E5 - D5 C5", "E5 - G5 - E5 D5 C5 -", "D5 . D5 E5 D5 C5 A4 -", "C5 - A4 G4 A4 - . ."] },
    b: { full: 3, lead: "both", chords: ["F", "G", "Am", "G"], tune: ["A5 - G5 E5 G5 - E5 D5", "D5 - E5 G5 E5 - D5 -", "C5 D5 E5 - A4 - C5 -", "D5 - - C5 A4 - G4 -"] },
  } },
  palace: { ...TERRACE, bpm: 134 },
};

export class StorySound extends Sound {
  constructor(private story: Story) {
    // The ring's own ears, pointed at a different sort of evening.
    super({
      get f() { const foe = story.foes().sort((a, b) => a.hp / a.max - b.hp / b.max)[0]; return [story.me, { hp: foe ? Math.max(40, (foe.hp / foe.max) * 100) : 100 }]; },
      get stage(): Phase { return story.mode === "play" ? "fight" : "over"; },
      get special() { return story.special; },
      get t() { return story.life; },
      clock: 99,
    } as unknown as Engine);
    this.song = SONGS[story.level.scene];
  }
  /** There is nobody out here to cheer. */
  crowd(k: number, len = 1.4) { if (k > 1.25) super.crowd(k * 0.3, len); }

  private meow(text: string) {
    text.split(/\s+/).forEach((_, i) => this.mouth(560 + (i % 2) * 90, i % 2 ? 480 : 820, 0.36, 0.3, ["i", "a"], i * 0.42));
  }
  private line(l: Line) {
    this.talk.cut();
    if (l.look === "lulu") { if (this.live) this.meow(l.text); return; }
    const { voice, throat } = kitOf(l.look);
    this.talk.add({ text: l.text, voice: { ...voice, ...(l.lang ? { lang: l.lang } : {}) }, hz: throat, room: 12, long: l.long, wait: 9 });
  }

  hear(e: StoryEvent) {
    if (e.e === "line") return this.line(e.line);
    if (e.e === "ko") {
      if (!this.live) return;
      const main = e.who === this.story.me || e.who.look !== "soldier";
      this.thud(1.2);
      if (main) this.boom(0.9);
      return this.grunt(e.who, main ? "ko" : "ow");
    }
    if (!this.live && e.e !== "say" && e.e !== "super") return;
    switch (e.e) {
      case "shoot": this.n(2600, 0.06, 0.4, 600); return this.t(230, 70, 0.08, 0.3, "square");
      case "ping": if (e.blocked) return this.ding(1900, 0.25, 0.14); this.thud(0.7); return this.grunt(this.story.me, "hurt");
      case "life": if (e.got) { this.run([0, 4, 7, 12, 16, 19, 24], 523, 0.07, 0.5, 0.16); return this.ding(2093, 1, 0.16, 0.5); } return this.run([7, 5, 3, 0, -5], 262, 0.17, 0.5, 0.17, "square");
      case "plate": return this.ding(1568, 0.4, 0.12);
      case "gas": return this.fart(0.9, 1.3, 78 + Math.random() * 30);
      case "vape": this.n(900, 0.9, 0.3, 2600); return this.n(600, 1.6, 0.7, 1300, "bandpass", 1);
      case "stomp": this.boom(1.5); return this.thud(1.4);
      case "live": this.run([0, 0, 7, 5], 440, 0.09, 0.12, 0.16, "square"); return this.t(1250, 1250, 0.14, 0.2);
      case "poof": return this.n(1800, 0.3, 0.35, 400);
      case "grow": this.t(60, 240, 1, 0.4, "sawtooth"); return this.boom(1.4);
      case "climb": return this.n(700, 0.08, 0.25, 1400);
      case "flee": return this.mouth(420, 700, 0.5, 0.26, ["a", "a"], 0, 0.1);
      case "blade": this.ding(330, 1.4, 0.4); return this.thud(1.2);
      case "go": this.run([0, 7], 784, 0.09, 0.2, 0.14); return;
      case "wave": this.t(110, 110, 0.5, 0.3, "sawtooth"); return this.ding(392, 1.2, 0.26);
      case "clear": this.notes([0, 4, 7, 12, 7, 12, 16], 392, 0.11, 0.35, 0.16, "sawtooth"); return;
      case "over": this.notes([12, 8, 7, 3, 0], 196, 0.28, 0.9, 0.22, "triangle"); return;
      default: return this.play(e);
    }
  }
  thunder() { if (this.live) this.n(260, 2.2, 0.35, 50, "lowpass", 0.4); }
}
