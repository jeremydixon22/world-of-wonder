import dotenv from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Load .env without clobbering runtime PORT/HOST, while letting a local .env
// GEMINI_API_KEY / WOW_API_KEY override any ambient shell key cleanly.
dotenv.config();
const localEnvPath = path.resolve(process.cwd(), ".env");
if (existsSync(localEnvPath)) {
  const parsedEnv = dotenv.parse(readFileSync(localEnvPath));
  if (parsedEnv.GEMINI_API_KEY) process.env.GEMINI_API_KEY = parsedEnv.GEMINI_API_KEY;
  if (parsedEnv.WOW_API_KEY) process.env.WOW_API_KEY = parsedEnv.WOW_API_KEY;
}

import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { WONDER_PRINCIPLES } from "../shared/principles.js";
import { SparkKindSchema, WorldBlueprintSchema } from "../shared/worldSchema.js";
import {
  generateNarrationForBlueprint,
  generateSpriteForBlueprint,
  generateWorldExperience,
  getGeminiStatus,
  mintLiveEphemeralToken,
  transcribeChildVoice,
} from "./gemini.js";
import { WONDER_SPARK_PRESETS } from "./sparks.js";

const app = new Hono();

app.use("/api/*", cors());

// Lightweight per-IP sliding window rate limiter to protect hackathon API quota
const MAX_PER_MIN = Number(process.env.RATE_LIMIT_MAX_PER_MINUTE || 18);
const ipBuckets = new Map<string, number[]>();

app.use("/api/*", async (c, next) => {
  if (c.req.path === "/api/health" || c.req.path === "/api/sparks") {
    return next();
  }
  const ip =
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local";
  const now = Date.now();
  const recent = (ipBuckets.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= MAX_PER_MIN) {
    return c.json(
      {
        error:
          "Our paintbrush is catching its breath for a moment — please try again in a few seconds.",
      },
      429,
    );
  }
  recent.push(now);
  ipBuckets.set(ip, recent);
  return next();
});

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    service: "world-of-wonder",
    gemini: getGeminiStatus(),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/sparks", (c) => {
  return c.json({
    sparks: WONDER_SPARK_PRESETS,
    principles: WONDER_PRINCIPLES,
  });
});

const GenerateBodySchema = z.object({
  prompt: z.string().min(1).max(600),
  sparkKind: SparkKindSchema.optional(),
  imageBase64: z.string().max(6_000_000).optional(),
  imageMimeType: z.string().max(60).optional(),
  previousInteractionId: z.string().max(120).optional(),
  previousBlueprint: WorldBlueprintSchema.optional(),
  wantSprite: z.boolean().optional(),
  wantNarration: z.boolean().optional(),
});

app.post("/api/world/generate", async (c) => {
  try {
    const json = await c.req.json();
    const parsed = GenerateBodySchema.safeParse(json);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid request payload", details: parsed.error.flatten() },
        400,
      );
    }
    const result = await generateWorldExperience(parsed.data);
    return c.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to conjure world";
    const status = message.includes("GEMINI_API_KEY") ? 503 : 500;
    console.error("[world-of-wonder] /api/world/generate error:", err);
    return c.json({ error: message }, status);
  }
});

app.post("/api/world/narration", async (c) => {
  try {
    const json = await c.req.json();
    const parsed = WorldBlueprintSchema.safeParse(json?.blueprint);
    if (!parsed.success) {
      return c.json({ error: "Invalid blueprint payload" }, 400);
    }
    const result = await generateNarrationForBlueprint(parsed.data);
    return c.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Narration synthesis failed";
    return c.json({ error: message }, 500);
  }
});

app.post("/api/world/sprite", async (c) => {
  try {
    const json = await c.req.json();
    const parsed = WorldBlueprintSchema.safeParse(json?.blueprint);
    if (!parsed.success) {
      return c.json({ error: "Invalid blueprint payload" }, 400);
    }
    const result = await generateSpriteForBlueprint(parsed.data);
    return c.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Sprite synthesis failed";
    return c.json({ error: message }, 500);
  }
});

const TranscribeBodySchema = z.object({
  audioBase64: z.string().min(10).max(8_000_000),
  mimeType: z.string().min(3).max(60).default("audio/webm"),
});

app.post("/api/transcribe", async (c) => {
  try {
    const json = await c.req.json();
    const parsed = TranscribeBodySchema.safeParse(json);
    if (!parsed.success) {
      return c.json({ error: "Invalid audio payload" }, 400);
    }
    const result = await transcribeChildVoice(
      parsed.data.audioBase64,
      parsed.data.mimeType,
    );
    return c.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Transcription failed";
    return c.json({ error: message }, 500);
  }
});

app.post("/api/live-token", async (c) => {
  try {
    const token = await mintLiveEphemeralToken();
    return c.json(token);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to mint Live API token";
    return c.json({ error: message }, 500);
  }
});

// Serve built frontend in production
const distDir = path.resolve(process.cwd(), "dist");
if (existsSync(distDir)) {
  app.use("/*", serveStatic({ root: "./dist" }));
  app.get("*", (c) => {
    const html = readFileSync(path.join(distDir, "index.html"), "utf8");
    return c.html(html);
  });
}

const port = Number(process.env.PORT || 8787);
const hostname = process.env.HOST || "0.0.0.0";

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(
    `✨ World of Wonder server listening at http://${info.address}:${info.port}`,
  );
  console.log("   Gemini status:", JSON.stringify(getGeminiStatus()));
});
