import Anthropic from "@anthropic-ai/sdk";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { IRIS_COOKIE, tokenIsValid } from "@/lib/irisGate";

/**
 * Claude for the IRIS app at /iris.
 *
 * The API key lives here, in ANTHROPIC_API_KEY, and never reaches a browser.
 * This route is not a general proxy: it accepts only the three models IRIS
 * offers, caps the output and the size of what is sent, and serves only
 * visitors who hold the IRIS access cookie (or everyone, once
 * IRIS_APP_PUBLIC is "true"). A small per-address limit stops one visitor
 * from spending the key in a loop.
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
const MAX_TEXT = 400_000; // characters across the system prompt and messages

const Body = z.object({
  model: z.enum(MODELS).catch("claude-opus-5-5"),
  system: z.string().max(60_000),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(MAX_TEXT),
      })
    )
    .min(1)
    .max(24),
  maxTokens: z.number().int().positive().optional(),
  effort: z.enum(["low", "medium", "high"]).optional(),
});

// Best effort on serverless: each instance keeps its own window.
const WINDOW_MS = 10 * 60 * 1000;
const PER_WINDOW = 40;
const hits = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > PER_WINDOW;
}

function fail(status: number, code: string, error: string) {
  return Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });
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

export async function POST(request: NextRequest) {
  const open =
    process.env.IRIS_APP_PUBLIC === "true" ||
    (await tokenIsValid(request.cookies.get(IRIS_COOKIE)?.value));
  if (!open) return fail(401, "locked", "Enter the IRIS access code to use AI.");

  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    return fail(503, "not_configured", "IRIS AI is not switched on yet. Built-in answers are shown meanwhile.");
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (limited(ip)) return fail(429, "rate", "You have asked a lot in a short time. Wait a few minutes and try again.");

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch {
    return fail(400, "request", "The AI request was not understood.");
  }
  const size = body.system.length + body.messages.reduce((n, m) => n + m.content.length, 0);
  if (size > MAX_TEXT) return fail(413, "too_large", "This request is too large. Ask about less at once.");
  // The API requires the conversation to start with a user turn.
  while (body.messages.length && body.messages[0].role !== "user") body.messages.shift();
  if (!body.messages.length) return fail(400, "request", "The AI request was not understood.");

  const client = new Anthropic({ apiKey, maxRetries: 2 });
  const stream = client.beta.messages.stream({
    model: body.model,
    max_tokens: Math.min(MAX_OUTPUT_TOKENS, Math.max(1024, body.maxTokens ?? MAX_OUTPUT_TOKENS)),
    system: body.system,
    messages: body.messages,
    output_config: { effort: body.effort ?? "medium" },
    ...(FALLBACK_CAPABLE.has(body.model)
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : {}),
  });

  const encoder = new TextEncoder();
  const out = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      stream.on("text", (delta) => send({ delta }));
      try {
        const message = await stream.finalMessage();
        if (message.stop_reason === "refusal") {
          send({ code: "refusal", error: "Claude declined this request. Try rephrasing it." });
        } else {
          send({ done: true, model: message.model });
        }
      } catch (err) {
        console.error("iris-claude", err);
        send(describe(err));
      } finally {
        controller.close();
      }
    },
    cancel() {
      stream.abort();
    },
  });

  return new Response(out, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
