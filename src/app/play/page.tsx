import { cookies } from "next/headers";
import { PlayApp } from "@/components/play/PlayApp";
import { PlayGate } from "@/components/play/PlayGate";
import { PLAY_COOKIE, playTokenIsValid } from "@/lib/play/gate";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export default async function PlayPage() {
  const store = await cookies();
  const unlocked = await playTokenIsValid(store.get(PLAY_COOKIE)?.value);
  if (!unlocked) return <PlayGate />;
  return <PlayApp realtime={supabaseUrl && supabaseAnonKey ? { url: supabaseUrl, key: supabaseAnonKey } : null} />;
}
