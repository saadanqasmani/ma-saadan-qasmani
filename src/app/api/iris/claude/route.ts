import Anthropic from "@anthropic-ai/sdk";
import type { NextRequest } from "next/server";
import { z } from "zod";

/**
 * AI for the IRIS app at /iris (Otto and the analyses).
 *
 * Several providers are tried in order for each request, and the next one is
 * used when one fails before any text was sent (no credit, quota or rate
 * limit, a bad key, a timeout). A provider whose key is not set is skipped:
 *   1. Claude                  ANTHROPIC_API_KEY
 *   2. Google Gemini           GEMINI_API_KEY
 *   3. Groq                    GROQ_API_KEY
 *   4. Vercel AI Gateway       the project's OIDC token on Vercel, or AI_GATEWAY_API_KEY
 *   5. Mistral                 MISTRAL_API_KEY
 *   6. OpenRouter free models  OPENROUTER_API_KEY
 *   7. Cloudflare Workers AI   CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN
 * Each model can be changed with <NAME>_MODEL (for example GEMINI_MODEL); a
 * comma-separated list is tried in order.
 * When every provider fails, IRIS answers with its offline engine.
 *
 * Keys live here, in the server's environment, and never reach a browser.
 * IRIS is unlisted, not locked, so this route needs no code. It is still not
 * a general proxy: it answers only requests made from IRIS's own pages,
 * accepts only the three models IRIS offers, caps what is sent and what
 * comes back, and limits each address per minute and per day, with an
 * hourly ceiling across everyone on top. That stops a script, or one
 * visitor in a loop, from spending the key.
 *
 * It answers with newline-delimited JSON, one event per line:
 *   {"delta":"..."}  {"done":true,"model":"..."}  {"error":"...","code":"..."}
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
/** Models that accept the server-side refusal fallback ("default" routing). */
const FALLBACK_CAPABLE = new Set<string>(["claude-opus-5-5", "claude-sonnet-5-5"]);

const MAX_OUTPUT_TOKENS = 16000;
const MAX_TEXT = 200_000; // characters across the system prompt and messages

const Body = z.object({
  model: z.enum(MODELS).catch("claude-opus-5-5"),
  system: z.string().max(20_000),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(MAX_TEXT),
      })
    )
    .min(1)
    .max(22),
  maxTokens: z.number().int().positive().optional(),
  effort: z.enum(["low", "medium", "high"]).optional(),
});

// Best effort on serverless: each running instance keeps its own counts.
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const PER_MINUTE = 10; // per address (some IRIS screens analyse on open)
const PER_DAY = 200; // per address
const ALL_PER_HOUR = 600; // everyone, per instance
const hits = new Map<string, number[]>();
let everyone: number[] = [];

/** Null when the request may go ahead, otherwise the sentence to answer with. */
function limited(ip: string): string | null {
  const now = Date.now();
  everyone = everyone.filter((t) => now - t < HOUR);
  if (everyone.length >= ALL_PER_HOUR) return "IRIS AI is very busy right now. Try again in a little while.";
  const mine = (hits.get(ip) ?? []).filter((t) => now - t < DAY);
  if (mine.length >= PER_DAY) return "You have reached today's limit for AI answers. Built-in answers are still available.";
  if (mine.filter((t) => now - t < MINUTE).length >= PER_MINUTE) {
    return "You have asked a lot in a short time. Wait a minute and try again.";
  }
  mine.push(now);
  everyone.push(now);
  hits.set(ip, mine);
  if (hits.size > 20000) hits.clear();
  return null;
}

/**
 * The downloaded IRIS apps load the page from inside the app, so their
 * requests come from these origins rather than this site: Android
 * (Capacitor) uses https://localhost, the Windows app (Electron) uses
 * app://bundle ("null" from a file:// page). They get the same answers,
 * with CORS headers.
 */
const APP_ORIGINS = new Set(["https://localhost", "capacitor://localhost", "app://bundle", "null"]);

function appOrigin(request: NextRequest): string | null {
  const origin = request.headers.get("origin");
  return origin && APP_ORIGINS.has(origin) ? origin : null;
}

function corsHeaders(request: NextRequest): Record<string, string> {
  const origin = appOrigin(request);
  return origin
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400", Vary: "Origin" }
    : {};
}

export function OPTIONS(request: NextRequest) {
  const headers = corsHeaders(request);
  return new Response(null, { status: Object.keys(headers).length ? 204 : 403, headers });
}

/** True when the request comes from a page on this same site, or from the IRIS app. */
function sameOrigin(request: NextRequest): boolean {
  if (appOrigin(request)) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const from = request.headers.get("origin") ?? request.headers.get("referer");
  if (!host || !from) return false;
  try {
    return new URL(from).host === host;
  } catch {
    return false;
  }
}

function fail(status: number, code: string, error: string, cors: Record<string, string> = {}) {
  return Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store", ...cors } });
}

/** A sentence a person can act on, from the SDK's typed errors. */
function describe(err: unknown): { code: string; error: string } {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return { code: "key", error: "IRIS AI is not set up correctly on the server. Built-in answers are shown meanwhile." };
  }
  if (err instanceof Anthropic.NotFoundError) {
    return { code: "model", error: "That Claude model is not available. Pick another model in Settings." };
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { code: "rate", error: "IRIS AI is busy right now. Wait a moment and try again." };
  }
  if (err instanceof Anthropic.BadRequestError) {
    return /credit|billing|balance/i.test(err.message)
      ? { code: "credit", error: "IRIS AI has run out of credit. Built-in answers are shown meanwhile." }
      : { code: "request", error: "Claude could not process this request. Try rephrasing it." };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { code: "network", error: "The server could not reach Claude. Try again shortly." };
  }
  if (err instanceof Anthropic.APIError) {
    return { code: "upstream", error: `Claude is temporarily unavailable (error ${err.status ?? "unknown"}). Try again shortly.` };
  }
  return { code: "server", error: "The AI request failed. Try again shortly." };
}

/** Why a provider failed, and whether to rest it for a while. */
class ProviderError extends Error {
  constructor(message: string, public cooldownMs = 0) {
    super(message);
  }
}

type Send = (text: string) => void;

interface Provider {
  name: string;
  /** Streams text through `send`; resolves with the model that answered. */
  run(body: z.infer<typeof Body>, send: Send, signal: AbortSignal): Promise<string>;
}

/** Providers resting after a credit, key or quota failure (per instance). */
const resting = new Map<string, number>();
const FIRST_TEXT_TIMEOUT = 25_000;
const OPEN_MAX_TOKENS = 8192;

function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

function claudeProvider(apiKey: string): Provider {
  return {
    name: "claude",
    async run(body, send, signal) {
      const client = new Anthropic({ apiKey, maxRetries: 0 });
      const stream = client.beta.messages.stream(
        {
          model: body.model,
          max_tokens: Math.min(MAX_OUTPUT_TOKENS, Math.max(1024, body.maxTokens ?? MAX_OUTPUT_TOKENS)),
          system: body.system,
          messages: body.messages,
          output_config: { effort: body.effort ?? "medium" },
          ...(FALLBACK_CAPABLE.has(body.model)
            ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
            : {}),
        },
        { signal }
      );
      stream.on("text", (delta) => send(delta));
      try {
        const message = await stream.finalMessage();
        if (message.stop_reason === "refusal") throw new ProviderError("refusal");
        return message.model;
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        if (
          err instanceof Anthropic.AuthenticationError ||
          err instanceof Anthropic.PermissionDeniedError ||
          (err instanceof Anthropic.BadRequestError && /credit|billing|balance/i.test(err.message))
        ) {
          throw new ProviderError(String(err), 10 * MINUTE);
        }
        if (err instanceof Anthropic.RateLimitError) throw new ProviderError(String(err), MINUTE);
        throw err;
      }
    },
  };
}

/** Hides <think>...</think> blocks that some open models write before answering. */
function thinkFilter(send: Send): { push: Send; flush: () => void } {
  const OPEN = "<think>";
  const CLOSE = "</think>";
  let inside = false;
  let pending = "";
  const push: Send = (chunk) => {
    pending += chunk;
    let out = "";
    for (;;) {
      if (inside) {
        const end = pending.indexOf(CLOSE);
        if (end < 0) {
          pending = pending.slice(-(CLOSE.length - 1));
          break;
        }
        pending = pending.slice(end + CLOSE.length);
        inside = false;
        continue;
      }
      const start = pending.indexOf(OPEN);
      if (start >= 0) {
        out += pending.slice(0, start);
        pending = pending.slice(start + OPEN.length);
        inside = true;
        continue;
      }
      // Hold back a possible "<thi" split across chunks.
      let hold = 0;
      for (let k = Math.min(OPEN.length - 1, pending.length); k > 0; k--) {
        if (pending.endsWith(OPEN.slice(0, k))) {
          hold = k;
          break;
        }
      }
      out += pending.slice(0, pending.length - hold);
      pending = pending.slice(pending.length - hold);
      break;
    }
    if (out) send(out);
  };
  const flush = () => {
    if (!inside && pending) send(pending);
    pending = "";
  };
  return { push, flush };
}

/** Any provider that speaks the OpenAI chat completions format. */
function openAIProvider(name: string, url: string, token: string, models: string[], extraHeaders: Record<string, string> = {}): Provider {
  return {
    name,
    async run(body, rawSend, signal) {
      const { push: send, flush } = thinkFilter(rawSend);
      // Try each model in turn when one is retired, unknown or overloaded.
      let res: Response | null = null;
      let model = models[0];
      for (let i = 0; i < models.length; i++) {
        model = models[i];
        res = await fetch(url, {
          method: "POST",
          signal,
          headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...extraHeaders },
          body: JSON.stringify({
            model,
            stream: true,
            max_tokens: Math.min(OPEN_MAX_TOKENS, Math.max(1024, body.maxTokens ?? OPEN_MAX_TOKENS)),
            messages: [{ role: "system", content: body.system }, ...body.messages],
          }),
        });
        if (res.ok && res.body) break;
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        const modelProblem =
          res.status === 404 || res.status === 503 || (res.status === 400 && /model/i.test(detail));
        if (modelProblem && i < models.length - 1) {
          console.warn("iris-ai", name, model, res.status, detail);
          continue;
        }
        const rest = res.status === 401 || res.status === 402 || res.status === 403 ? 10 * MINUTE : res.status === 429 ? MINUTE : 0;
        throw new ProviderError(`${name} ${model} ${res.status} ${detail}`, rest);
      }
      if (!res?.ok || !res.body) throw new ProviderError(`${name} gave no answer`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let answered: string = model;
      const handle = (line: string) => {
        const t = line.trim();
        if (!t.startsWith("data:")) return;
        const data = t.slice(5).trim();
        if (!data || data === "[DONE]") return;
        let event: { model?: string; error?: { message?: string }; choices?: { delta?: { content?: string | null } }[] };
        try {
          event = JSON.parse(data);
        } catch {
          return;
        }
        if (event.error) throw new ProviderError(`${name} stream: ${event.error.message ?? "error"}`, MINUTE);
        if (event.model) answered = event.model;
        const text = event.choices?.[0]?.delta?.content;
        if (text) send(text);
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          handle(buffer.slice(0, nl));
          buffer = buffer.slice(nl + 1);
        }
      }
      handle(buffer + decoder.decode());
      flush();
      return answered;
    },
  };
}

/** Models to try for a provider: <NAME>_MODEL (comma-separated) or the defaults. */
function models(name: string, defaults: string[]): string[] {
  const set = env(name)?.split(",").map((m) => m.trim()).filter(Boolean);
  return set?.length ? set : defaults;
}

/** The providers that have their keys set, in the order they are tried. */
function providers(request: NextRequest): Provider[] {
  const list: Provider[] = [];
  const anthropic = env("ANTHROPIC_API_KEY");
  if (anthropic) list.push(claudeProvider(anthropic));

  const gemini = env("GEMINI_API_KEY");
  if (gemini) {
    list.push(
      openAIProvider(
        "gemini",
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        gemini,
        models("GEMINI_MODEL", ["gemini-flash-latest", "gemini-flash-lite-latest"])
      )
    );
  }

  const groq = env("GROQ_API_KEY");
  if (groq) {
    list.push(openAIProvider("groq", "https://api.groq.com/openai/v1/chat/completions", groq, models("GROQ_MODEL", ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.1-8b-instant"])));
  }

  // On Vercel the project's OIDC token signs in to AI Gateway, so no key is needed.
  const gateway = env("AI_GATEWAY_API_KEY") ?? request.headers.get("x-vercel-oidc-token") ?? env("VERCEL_OIDC_TOKEN");
  if (gateway) {
    list.push(
      openAIProvider(
        "vercel-ai-gateway",
        "https://ai-gateway.vercel.sh/v1/chat/completions",
        gateway,
        models("AI_GATEWAY_MODEL", ["anthropic/claude-haiku-5.5"])
      )
    );
  }

  const mistral = env("MISTRAL_API_KEY");
  if (mistral) {
    list.push(openAIProvider("mistral", "https://api.mistral.ai/v1/chat/completions", mistral, models("MISTRAL_MODEL", ["mistral-small-latest"])));
  }

  const openrouter = env("OPENROUTER_API_KEY");
  if (openrouter) {
    list.push(
      openAIProvider("openrouter", "https://openrouter.ai/api/v1/chat/completions", openrouter, models("OPENROUTER_MODEL", ["openrouter/free"]), {
        "X-Title": "IRIS",
      })
    );
  }

  const cfAccount = env("CLOUDFLARE_ACCOUNT_ID");
  const cfToken = env("CLOUDFLARE_API_TOKEN");
  if (cfAccount && cfToken) {
    list.push(
      openAIProvider(
        "cloudflare",
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccount)}/ai/v1/chat/completions`,
        cfToken,
        models("CLOUDFLARE_MODEL", ["@cf/meta/llama-3.3-70b-instruct-fp8-fast"])
      )
    );
  }

  const now = Date.now();
  const awake = list.filter((p) => (resting.get(p.name) ?? 0) <= now);
  // If every provider is resting, try them all again rather than none.
  return awake.length ? awake : list;
}

export async function POST(request: NextRequest) {
  const cors = corsHeaders(request);
  if (!sameOrigin(request)) return fail(403, "origin", "AI answers are available only inside IRIS.", cors);

  const chain = providers(request);
  if (!chain.length) {
    return fail(503, "not_configured", "IRIS AI is not switched on yet. Built-in answers are shown meanwhile.", cors);
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const tooMany = limited(ip);
  if (tooMany) return fail(429, "rate", tooMany, cors);

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch {
    return fail(400, "request", "The AI request was not understood.", cors);
  }
  const size = body.system.length + body.messages.reduce((n, m) => n + m.content.length, 0);
  if (size > MAX_TEXT) return fail(413, "too_large", "This request is too large. Ask about less at once.", cors);
  // The APIs require the conversation to start with a user turn.
  while (body.messages.length && body.messages[0].role !== "user") body.messages.shift();
  if (!body.messages.length) return fail(400, "request", "The AI request was not understood.", cors);

  const encoder = new TextEncoder();
  const cancelled = new AbortController();
  const out = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      let sentAny = false;
      let last: unknown = null;
      for (const provider of chain) {
        if (cancelled.signal.aborted) break;
        const attempt = new AbortController();
        const onCancel = () => attempt.abort();
        cancelled.signal.addEventListener("abort", onCancel);
        // Give up on a provider that has not started answering in time.
        const timer = setTimeout(() => {
          if (!sentAny) attempt.abort();
        }, FIRST_TEXT_TIMEOUT);
        try {
          const model = await provider.run(
            body,
            (delta) => {
              if (!delta) return;
              sentAny = true;
              emit({ delta });
            },
            attempt.signal
          );
          if (!sentAny) throw new ProviderError(`${provider.name} returned no text`);
          emit({ done: true, model, provider: provider.name });
          controller.close();
          return;
        } catch (err) {
          last = err;
          console.warn("iris-ai", provider.name, err instanceof Error ? err.message : err);
          if (err instanceof ProviderError && err.cooldownMs) resting.set(provider.name, Date.now() + err.cooldownMs);
          if (sentAny) {
            // Part of an answer is already on screen: keep it rather than mix providers.
            emit({ done: true, model: "partial", provider: provider.name });
            controller.close();
            return;
          }
        } finally {
          clearTimeout(timer);
          cancelled.signal.removeEventListener("abort", onCancel);
        }
      }
      console.error("iris-ai: every provider failed", last);
      emit(last instanceof Anthropic.APIError ? describe(last) : { code: "unavailable", error: "IRIS AI is unavailable right now. Built-in answers are shown meanwhile." });
      controller.close();
    },
    cancel() {
      cancelled.abort();
    },
  });

  return new Response(out, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
      ...cors,
    },
  });
}
