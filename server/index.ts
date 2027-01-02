import dotenv from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Load .env without clobbering runtime PORT/HOST, while letting a local .env
// GEMINI_API_KEY / WOW_API_KEY override any ambient shell key cleanly.
dotenv.config();
const localEnvPath = path.resolve(process.cwd(), ".env");
if (existsSync(localEnvPath)) {
  const parsedEnv = dotenv.parse(readFileSync(localEnvPath));
  if (parsedEnv.GEMINI_API_KEY)
    process.env.GEMINI_API_KEY = parsedEnv.GEMINI_API_KEY;
  if (parsedEnv.WOW_API_KEY) process.env.WOW_API_KEY = parsedEnv.WOW_API_KEY;
}

import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  ADULTS_ONLY_LINE,
  AUDIENCE_PRESETS,
  LISTENER_AGE_GROUPS,
  OPERATOR_AGE_NOTICE,
  VISUAL_QUALITY_MODES,
  WONDER_PRINCIPLES,
} from "../shared/principles.js";
import {
  AudiencePresetSchema,
  ListenerAgeGroupSchema,
  PublishedChapterSchema,
  SparkKindSchema,
  VisualQualityModeSchema,
  WorldBlueprintSchema,
} from "../shared/worldSchema.js";
import {
  generateNarrationForBlueprint,
  generateSpriteForBlueprint,
  generateWorldExperience,
  getGeminiStatus,
  isApprovedBlueprint,
  SafetyRefusalError,
  transcribePresenterVoice,
} from "./gemini.js";
import {
  loadPresentation,
  makePresentationId,
  savePresentation,
} from "./presentations.js";
import {
  createRateLimiter,
  extractClientKey,
  isOriginAllowed,
  parseTrustProxy,
} from "./security.js";
import { WONDER_SPARK_PRESETS } from "./sparks.js";

const TRUST_PROXY = parseTrustProxy(process.env.TRUST_PROXY);
const limiter = createRateLimiter({
  defaultMaxPerMinute: Number(process.env.RATE_LIMIT_MAX_PER_MINUTE || 18),
  mediaMaxPerMinute: Number(process.env.RATE_LIMIT_MEDIA_PER_MINUTE || 10),
  globalMaxPerMinute: Number(process.env.RATE_LIMIT_GLOBAL_PER_MINUTE || 120),
});

const NOT_APPROVED =
  "Media is only generated for story worlds that passed this studio's safety check.";

export function createApp() {
  const app = new Hono();

  // Strict origin check + CORS headers (blocks third-party sites from draining API credits)
  app.use("/api/*", async (c, next) => {
    const origin = c.req.header("origin");
    const host = c.req.header("host");
    const allowed = isOriginAllowed({
      origin,
      host,
      allowedOriginsEnv: process.env.ALLOWED_ORIGINS,
      nodeEnv: process.env.NODE_ENV,
    });

    if (!allowed) {
      return c.json(
        { error: "Cross-origin requests from this origin are not permitted." },
        403,
      );
    }

    if (origin) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Vary", "Origin");
      c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      c.header("Access-Control-Allow-Headers", "Content-Type");
    }

    if (c.req.method === "OPTIONS") {
      return c.body(null, 204);
    }

    return next();
  });

  // Per-IP + global burst rate limiter (proxy headers trusted ONLY when TRUST_PROXY=true)
  app.use("/api/*", async (c, next) => {
    if (
      c.req.path === "/api/health" ||
      c.req.path === "/api/sparks" ||
      (c.req.method === "GET" && c.req.path.startsWith("/api/presentations/"))
    ) {
      return next();
    }
    const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } })
      ?.incoming;
    const clientKey = extractClientKey({
      trustProxy: TRUST_PROXY,
      cfConnectingIp: c.req.header("cf-connecting-ip"),
      xForwardedFor: c.req.header("x-forwarded-for"),
      socketRemoteAddress: incoming?.socket?.remoteAddress,
    });

    const isMedia =
      c.req.path === "/api/world/sprite" ||
      c.req.path === "/api/world/narration" ||
      c.req.path === "/api/transcribe";

    const decision = limiter.check({
      clientKey,
      tier: isMedia ? "media" : "default",
    });

    if (!decision.allowed) {
      if (decision.retryAfterSec) {
        c.header("Retry-After", String(decision.retryAfterSec));
      }
      return c.json(
        {
          error:
            decision.reason === "global_limit"
              ? "The studio is busy right now — please wait a few seconds and try again."
              : "Too many requests in a minute — please pause briefly before steering again.",
        },
        429,
      );
    }

    return next();
  });

  app.use(
    "/api/*",
    bodyLimit({
      maxSize: 9_000_000,
      onError: (c) => c.json({ error: "That upload is too large." }, 413),
    }),
  );

  app.get("/api/health", (c) => {
    return c.json({
      ok: true,
      service: "world-of-wonder",
      operatorPolicy: ADULTS_ONLY_LINE,
      gemini: getGeminiStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/sparks", (c) => {
    return c.json({
      sparks: WONDER_SPARK_PRESETS,
      principles: WONDER_PRINCIPLES,
      audiencePresets: AUDIENCE_PRESETS,
      ageGroups: LISTENER_AGE_GROUPS,
      visualQualityModes: VISUAL_QUALITY_MODES,
      operatorNotice: OPERATOR_AGE_NOTICE,
    });
  });

  const GenerateBodySchema = z.object({
    prompt: z.string().min(1).max(600),
    sparkKind: SparkKindSchema.optional(),
    audiencePreset: AudiencePresetSchema.optional(),
    ageGroup: ListenerAgeGroupSchema.optional(),
    visualQuality: VisualQualityModeSchema.optional(),
    imageBase64: z.string().max(4_000_000).optional(),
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
      if (err instanceof SafetyRefusalError) {
        return c.json(
          {
            error: err.message,
            refused: true,
            guardrails: err.audit,
          },
          422,
        );
      }
      console.error("[world-of-wonder] /api/world/generate error:", err);
      const message = err instanceof Error ? err.message : "";
      if (message.includes("GEMINI_API_KEY")) {
        return c.json({ error: message }, 503);
      }
      // Upstream errors are raw API JSON: log them, show the presenter plain words
      return c.json(
        { error: "The story world could not be created just now. Please try again." },
        502,
      );
    }
  });

  app.post("/api/world/narration", async (c) => {
    try {
      const json = await c.req.json();
      const parsed = WorldBlueprintSchema.safeParse(json?.blueprint);
      if (!parsed.success) {
        return c.json({ error: "Invalid blueprint payload" }, 400);
      }
      if (!isApprovedBlueprint(parsed.data, json?.mediaToken)) {
        return c.json({ error: NOT_APPROVED }, 403);
      }
      const result = await generateNarrationForBlueprint(parsed.data);
      return c.json(result);
    } catch (err) {
      console.error("[world-of-wonder] /api/world/narration error:", err);
      const message = err instanceof Error ? err.message : "";
      if (message.includes("GEMINI_API_KEY")) {
        return c.json({ error: message }, 503);
      }
      return c.json(
        { error: "Narration could not be generated just now." },
        502,
      );
    }
  });

  app.post("/api/world/sprite", async (c) => {
    try {
      const json = await c.req.json();
      const parsed = WorldBlueprintSchema.safeParse(json?.blueprint);
      if (!parsed.success) {
        return c.json({ error: "Invalid blueprint payload" }, 400);
      }
      if (!isApprovedBlueprint(parsed.data, json?.mediaToken)) {
        return c.json({ error: NOT_APPROVED }, 403);
      }
      const vqParsed = VisualQualityModeSchema.safeParse(json?.visualQuality);
      const result = await generateSpriteForBlueprint(
        parsed.data,
        vqParsed.success ? vqParsed.data : "photoreal_living",
      );
      return c.json(result);
    } catch (err) {
      console.error("[world-of-wonder] /api/world/sprite error:", err);
      const message = err instanceof Error ? err.message : "";
      if (message.includes("GEMINI_API_KEY")) {
        return c.json({ error: message }, 503);
      }
      return c.json(
        { error: "Story illustration could not be generated just now." },
        502,
      );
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
      const result = await transcribePresenterVoice(
        parsed.data.audioBase64,
        parsed.data.mimeType,
      );
      return c.json(result);
    } catch (err) {
      console.error("[world-of-wonder] /api/transcribe error:", err);
      const message = err instanceof Error ? err.message : "";
      if (message.includes("GEMINI_API_KEY")) {
        return c.json({ error: message }, 503);
      }
      return c.json(
        { error: "Could not transcribe that recording just now. Please try again." },
        502,
      );
    }
  });

  const PublishPresentationSchema = z.object({
    title: z.string().min(2).max(100),
    ageGroup: ListenerAgeGroupSchema.default("ages_6_8"),
    includePrompts: z.boolean().default(false),
    chapters: z
      .array(
        PublishedChapterSchema.extend({
          mediaToken: z.string().min(10).max(200),
        }),
      )
      .min(1)
      .max(12),
  });

  app.post("/api/presentations", async (c) => {
    try {
      const json = await c.req.json();
      const parsed = PublishPresentationSchema.safeParse(json);
      if (!parsed.success) {
        return c.json({ error: "Invalid presentation payload" }, 400);
      }
      for (const ch of parsed.data.chapters) {
        if (!isApprovedBlueprint(ch.blueprint, ch.mediaToken)) {
          return c.json(
            {
              error:
                "Only safety-approved chapters generated by this studio can be published to KidZone.",
            },
            403,
          );
        }
      }

      const id = makePresentationId();
      const sanitizedChapters = parsed.data.chapters.map((ch) => ({
        id: ch.id,
        prompt: parsed.data.includePrompts ? ch.prompt : undefined,
        blueprint: ch.blueprint,
        sceneImageDataUrl: ch.sceneImageDataUrl,
      }));

      await savePresentation({
        id,
        title: parsed.data.title,
        ageGroup: parsed.data.ageGroup,
        includePrompts: parsed.data.includePrompts,
        createdAt: new Date().toISOString(),
        chapters: sanitizedChapters,
      });

      const viewerOrigin =
        process.env.KIDZONE_ORIGIN?.trim() || "https://kidzone.worldofwonder.app";
      return c.json({
        id,
        url: `${viewerOrigin}/p/${id}`,
      });
    } catch (err) {
      console.error("[world-of-wonder] POST /api/presentations error:", err);
      return c.json(
        { error: "Could not publish presentation right now. Please try again." },
        502,
      );
    }
  });

  app.get("/api/presentations/:id", async (c) => {
    try {
      const id = c.req.param("id");
      const pres = await loadPresentation(id);
      if (!pres) {
        return c.json({ error: "Presentation not found" }, 404);
      }
      c.header("Cache-Control", "public, max-age=3600");
      return c.json(pres);
    } catch (err) {
      console.error("[world-of-wonder] GET /api/presentations error:", err);
      return c.json({ error: "Could not load presentation." }, 502);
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

  return app;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith(path.join("server", "index.js")) ||
  process.argv[1]?.endsWith(path.join("server", "index.ts"));

if (isMain) {
  const app = createApp();
  const port = Number(process.env.PORT || 8795);
  const hostname = process.env.HOST || "0.0.0.0";

  serve({ fetch: app.fetch, port, hostname }, (info) => {
    console.log(
      `✨ World of Wonder Studio listening at http://${info.address}:${info.port}`,
    );
    console.log("   Gemini status:", JSON.stringify(getGeminiStatus()));
  });
}
