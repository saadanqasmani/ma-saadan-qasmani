"use client";

import { useState } from "react";
import { castOf } from "@/lib/play/race/cast";
import { portrait, type Mood } from "@/lib/play/race/moods";

/** Every face they can pull is kept loaded, so a change never blinks. */
export function Face({ look, mood }: { look: string; mood: Mood }) {
  const [seen, setSeen] = useState<string[]>([]);
  const src = portrait(castOf(look).id, mood);
  if (!seen.includes(src)) setSeen([...seen, src]);
  return (
    <span className="race__pic">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {seen.map((s) => <img key={s} src={s} alt="" className={s === src ? "" : "race__hid"} />)}
    </span>
  );
}
