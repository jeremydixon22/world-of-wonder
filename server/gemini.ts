import { GoogleGenAI } from "@google/genai";
import {
  buildStorytellerSystemInstruction,
  DECISION_RUBRICS,
  VISUAL_QUALITY_MODES,
  type AudiencePresetId,
  type ListenerAgeGroupId,
  type VisualQualityModeId,
} from "../shared/principles.js";
import { toCompactSceneImage } from "./sceneImage.js";
import {
  signBlueprint,
  signSceneImage,
  verifyBlueprint,
  verifySceneImage,
} from "./security.js";
import {
  WorldBlueprintSchema,
  type DecisionCheckItem,
  type GuardrailAudit,
  type GuardrailOverallStatus,
  type WorldBlueprint,
  type WorldGenerateRequest,
  type WorldGenerateResponse,
} from "../shared/worldSchema.js";

const MODELS = {
  world: process.env.GEMINI_WORLD_MODEL || "gemini-helium",
  worldFallback: "gemini-3.5-flash-lite",
  decision: process.env.GEMINI_DECISION_MODEL || "gemini-decision-2",
  decisionFallback: "gemini-3.5-flash-lite",
  image: process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3",
  tts: process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts",
  transcribe: process.env.GEMINI_TRANSCRIBE_MODEL || "gemini-transcribe-1",
};

export class SafetyRefusalError extends Error {
  readonly audit: GuardrailAudit;
  constructor(message: string, audit: GuardrailAudit) {
    super(message);
    this.name = "SafetyRefusalError";
    this.audit = audit;
  }
}

const WORLD_BLUEPRINT_JSON_SCHEMA = {
  type: "object",
  required: [
    "title",
    "subject",
    "sparkKind",
    "biome",
    "skyMood",
    "weather",
    "palette",
    "terrain",
    "focalSculpture",
    "storyBeat",
    "mutationChips",
    "artPrompt",
    "presenterNotes",
  ],
  properties: {
    title: { type: "string" },
    subject: { type: "string" },
    sparkKind: {
      type: "string",
      enum: ["question", "imagination", "camera_discovery", "mutation"],
    },
    biome: {
      type: "string",
      enum: [
        "meadow",
        "river_valley",
        "starlight_ridge",
        "canopy_grove",
        "crystal_frost",
        "hearth_cavern",
      ],
    },
    skyMood: {
      type: "string",
      enum: [
        "dawn",
        "sunlit",
        "golden_hour",
        "twilight",
        "rain_mist",
        "starlight",
      ],
    },
    weather: {
      type: "string",
      enum: [
        "clear",
        "gentle_rain",
        "drifting_petals",
        "fireflies",
        "soft_snow",
      ],
    },
    palette: {
      type: "object",
      required: [
        "primaryHex",
        "secondaryHex",
        "accentHex",
        "skyTopHex",
        "skyBottomHex",
        "wireframeHex",
      ],
      properties: {
        primaryHex: { type: "string" },
        secondaryHex: { type: "string" },
        accentHex: { type: "string" },
        skyTopHex: { type: "string" },
        skyBottomHex: { type: "string" },
        wireframeHex: { type: "string" },
      },
    },
    terrain: {
      type: "object",
      required: [
        "ridgeHeight",
        "riverCurve",
        "waterLevel",
        "foliageDensity",
        "scaleZoom",
      ],
      properties: {
        ridgeHeight: { type: "number" },
        riverCurve: { type: "number" },
        waterLevel: { type: "number" },
        foliageDensity: { type: "number" },
        scaleZoom: { type: "number" },
      },
    },
    focalSculpture: {
      type: "object",
      required: ["kind", "label", "scale", "glowIntensity", "orbitCount"],
      properties: {
        kind: {
          type: "string",
          enum: [
            "spiral_shell",
            "bridge_arch",
            "floating_cloud",
            "crystal_cluster",
            "botanical_bloom",
            "ancient_tree",
            "constellation_orrery",
            "layered_canyon",
            "silken_web",
          ],
        },
        label: { type: "string" },
        scale: { type: "number" },
        glowIntensity: { type: "number" },
        orbitCount: { type: "integer" },
      },
    },
    storyBeat: {
      type: "object",
      required: [
        "narration",
        "observedSummary",
        "imaginedTwist",
        "wonderQuestion",
      ],
      properties: {
        narration: { type: "string" },
        observedSummary: { type: "string" },
        imaginedTwist: { type: "string" },
        wonderQuestion: { type: "string" },
      },
    },
    mutationChips: {
      type: "array",
      items: { type: "string" },
    },
    artPrompt: { type: "string" },
    presenterNotes: {
      type: "object",
      required: [
        "steamConcepts",
        "epistemicNote",
        "offlineActivityTitle",
        "offlineMaterials",
        "offlineSteps",
      ],
      properties: {
        steamConcepts: { type: "array", items: { type: "string" } },
        epistemicNote: { type: "string" },
        offlineActivityTitle: { type: "string" },
        offlineMaterials: { type: "array", items: { type: "string" } },
        offlineSteps: { type: "array", items: { type: "string" } },
      },
    },
  },
};

function getApiKey(): string {
  const key = (process.env.WOW_API_KEY || process.env.GEMINI_API_KEY)?.trim();
  if (!key) {
    throw new Error(
      "GEMINI_API_KEY (or WOW_API_KEY) is not configured. See GOOGLE_SETUP_GUIDE.md to set up your Gemini API key in .env.",
    );
  }
  return key;
}

function createClient(apiVersion?: string): GoogleGenAI {
  const apiKey = getApiKey();
  return apiVersion
    ? new GoogleGenAI({ apiKey, httpOptions: { apiVersion } })
    : new GoogleGenAI({ apiKey });
}

export function getGeminiStatus() {
  return {
    configured: Boolean(
      (process.env.WOW_API_KEY || process.env.GEMINI_API_KEY)?.trim(),
    ),
    models: {
      world: MODELS.world,
      decision: MODELS.decision,
      image: process.env.ENABLE_NANO_BANANA === "false" ? null : MODELS.image,
      tts: process.env.ENABLE_TTS === "false" ? null : MODELS.tts,
      transcribe: MODELS.transcribe,
    },
  };
}

/**
 * Exponential backoff with random jitter for transient 429 / 503 responses.
 */
async function withBackoff<T>(
  fn: () => Promise<T>,
  retries = 2,
  baseDelayMs = 450,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable =
        msg.includes("429") ||
        msg.includes("503") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("UNAVAILABLE");
      if (!retryable || attempt === retries) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 250);
      const wait = baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw lastErr;
}

/** How long the primary world model gets before the fallback starts alongside it. */
const WORLD_HEDGE_MS = 4_000;

/**
 * Starts the backup after `hedgeMs`, or at once if the primary fails, and
 * returns the first success. The slower call is cancelled.
 */
export async function raceWithHedge<T>(
  primary: (signal: AbortSignal) => Promise<T>,
  backup: (signal: AbortSignal) => Promise<T>,
  hedgeMs: number,
): Promise<{ value: T; winner: "primary" | "backup" }> {
  const cancel = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let startBackup = () => {};
  const backupDue = new Promise<void>((resolve) => {
    startBackup = resolve;
    timer = setTimeout(resolve, hedgeMs);
  });
  try {
    return await Promise.any([
      primary(cancel.signal).then(
        (value) => ({ value, winner: "primary" as const }),
        (err) => {
          console.warn(
            "[world-of-wonder] Primary world model failed:",
            err instanceof Error ? err.message : err,
          );
          startBackup();
          throw err;
        },
      ),
      backupDue.then(async () => {
        cancel.signal.throwIfAborted();
        return { value: await backup(cancel.signal), winner: "backup" as const };
      }),
    ]);
  } finally {
    clearTimeout(timer);
    cancel.abort();
  }
}

/** Bounds calls that do not accept an abort signal. */
async function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${ms}ms`)),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizeHex(hex: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
}

/** Story text must come from the model: never substitute canned prose for it. */
const REQUIRED_STORY_FIELDS = [
  "narration",
  "observedSummary",
  "imaginedTwist",
  "wonderQuestion",
] as const;

/**
 * Cosmetic fields (palette, terrain, biome...) are repaired with defaults.
 * Missing title, subject or story text throws, so the caller can fail over
 * instead of presenting filler as generated (and then "verified") content.
 */
export function normalizeBlueprint(raw: unknown): WorldBlueprint {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    any
  >;
  const isText = (v: unknown) => typeof v === "string" && v.trim().length > 0;
  const missing = [
    ...["title", "subject"].filter((k) => !isText(obj[k])),
    ...REQUIRED_STORY_FIELDS.filter((k) => !isText(obj.storyBeat?.[k])).map(
      (k) => `storyBeat.${k}`,
    ),
  ];
  if (missing.length > 0) {
    throw new Error(`Model reply is missing story content: ${missing.join(", ")}`);
  }
  const notes = obj.presenterNotes || obj.grownUpNotes || {};

  const normalized = {
    title: String(obj.title || "Valley of Quiet Wonder").slice(0, 80),
    subject: String(obj.subject || "Curious Spark").slice(0, 80),
    sparkKind: [
      "question",
      "imagination",
      "camera_discovery",
      "mutation",
    ].includes(obj.sparkKind)
      ? obj.sparkKind
      : "question",
    biome: [
      "meadow",
      "river_valley",
      "starlight_ridge",
      "canopy_grove",
      "crystal_frost",
      "hearth_cavern",
    ].includes(obj.biome)
      ? obj.biome
      : "river_valley",
    skyMood: [
      "dawn",
      "sunlit",
      "golden_hour",
      "twilight",
      "rain_mist",
      "starlight",
    ].includes(obj.skyMood)
      ? obj.skyMood
      : "golden_hour",
    weather: [
      "clear",
      "gentle_rain",
      "drifting_petals",
      "fireflies",
      "soft_snow",
    ].includes(obj.weather)
      ? obj.weather
      : "drifting_petals",
    palette: {
      primaryHex: sanitizeHex(obj.palette?.primaryHex, "#c98b4b"),
      secondaryHex: sanitizeHex(obj.palette?.secondaryHex, "#4f7a5a"),
      accentHex: sanitizeHex(obj.palette?.accentHex, "#f2c166"),
      skyTopHex: sanitizeHex(obj.palette?.skyTopHex, "#1f3454"),
      skyBottomHex: sanitizeHex(obj.palette?.skyBottomHex, "#d99d68"),
      wireframeHex: sanitizeHex(obj.palette?.wireframeHex, "#ffd27d"),
    },
    terrain: {
      ridgeHeight: clamp(Number(obj.terrain?.ridgeHeight ?? 1.5), 0.4, 3.2),
      riverCurve: clamp(Number(obj.terrain?.riverCurve ?? 0.5), 0, 1),
      waterLevel: clamp(Number(obj.terrain?.waterLevel ?? 0.05), -0.6, 0.8),
      foliageDensity: clamp(Number(obj.terrain?.foliageDensity ?? 0.65), 0.1, 1),
      scaleZoom: clamp(Number(obj.terrain?.scaleZoom ?? 1.0), 0.75, 1.5),
    },
    focalSculpture: {
      kind: [
        "spiral_shell",
        "bridge_arch",
        "floating_cloud",
        "crystal_cluster",
        "botanical_bloom",
        "ancient_tree",
        "constellation_orrery",
        "layered_canyon",
        "silken_web",
      ].includes(obj.focalSculpture?.kind)
        ? obj.focalSculpture.kind
        : "botanical_bloom",
      label: String(
        obj.focalSculpture?.label || obj.subject || "Wonder Core",
      ).slice(0, 60),
      scale: clamp(Number(obj.focalSculpture?.scale ?? 1.1), 0.7, 1.8),
      glowIntensity: clamp(
        Number(obj.focalSculpture?.glowIntensity ?? 0.7),
        0.2,
        1,
      ),
      orbitCount: Math.round(
        clamp(Number(obj.focalSculpture?.orbitCount ?? 6), 3, 14),
      ),
    },
    storyBeat: {
      narration: String(obj.storyBeat.narration).trim().slice(0, 650),
      observedSummary: String(obj.storyBeat.observedSummary).trim().slice(0, 260),
      imaginedTwist: String(obj.storyBeat.imaginedTwist).trim().slice(0, 260),
      wonderQuestion: String(obj.storyBeat.wonderQuestion).trim().slice(0, 200),
    },
    mutationChips:
      Array.isArray(obj.mutationChips) && obj.mutationChips.length >= 3
        ? obj.mutationChips.slice(0, 4).map((s: unknown) => String(s).slice(0, 48))
        : ["Bring warm morning light", "Zoom in closer", "See it under starlight"],
    artPrompt: String(
      obj.artPrompt ||
        "Full-bleed 16:9 luminous post-rain atmospheric scene showing the wonder subject in rich natural detail, surreal yet approaching photographic reality, zero text.",
    ).slice(0, 520),
    presenterNotes: {
      steamConcepts:
        Array.isArray(notes.steamConcepts) && notes.steamConcepts.length >= 2
          ? notes.steamConcepts.slice(0, 5).map((s: unknown) => String(s).slice(0, 90))
          : ["Natural patterns", "Observation and prediction"],
      epistemicNote: String(
        notes.epistemicNote ||
          "Separates observable details from the imaginative story hypothesis.",
      ).slice(0, 360),
      offlineActivityTitle: String(
        notes.offlineActivityTitle || "Tabletop Wonder Sketch",
      ).slice(0, 90),
      offlineMaterials:
        Array.isArray(notes.offlineMaterials) &&
        notes.offlineMaterials.length >= 2
          ? notes.offlineMaterials
              .slice(0, 6)
              .map((s: unknown) => String(s).slice(0, 110))
          : ["Paper", "Colored pencils"],
      offlineSteps:
        Array.isArray(notes.offlineSteps) && notes.offlineSteps.length >= 2
          ? notes.offlineSteps
              .slice(0, 4)
              .map((s: unknown) => String(s).slice(0, 220))
          : [
              "Examine a natural object nearby and list two observable details.",
              "Sketch what you predict happens when light or weather shifts.",
            ],
    },
  };
  return WorldBlueprintSchema.parse(normalized);
}

export function buildWorldUserInstructions(
  req: WorldGenerateRequest,
  extraSafetyReminder?: string,
): string {
  const isMutation = Boolean(req.previousBlueprint);
  const prev = req.previousBlueprint;

  return [
    `Presenter's spark (${req.sparkKind || (isMutation ? "mutation" : "question")}): "${req.prompt}"`,
    req.imageBase64
      ? "The presenter also shared a real-world photo or camera frame. Describe what you genuinely observe in the image inside storyBeat.observedSummary and weave it naturally into the living storybook world."
      : "",
    prev
      ? [
          `CONTINUITY — Evolving the CURRENT living world "${prev.title}" (subject: "${prev.subject}", biome: ${prev.biome}, sky: ${prev.skyMood}, weather: ${prev.weather}, focal sculpture: ${prev.focalSculpture.label}):`,
          `- Previous narration: "${prev.storyBeat.narration}"`,
          `- Previous observed detail: "${prev.storyBeat.observedSummary}"`,
          `- Previous imaginative twist: "${prev.storyBeat.imaginedTwist}"`,
          `- Previous pause question: "${prev.storyBeat.wonderQuestion}"`,
          "Advance this exact story into its next chapter! Preserve continuity with what just happened while visibly evolving the environment, lighting, weather, or scale to answer the presenter's new steering prompt.",
        ].join("\n")
      : "Conjure a brand-new luminous storybook world centered on the presenter's spark.",
    "Palette guidance: Use warm, luminous post-rain atmospheric earth/sky hex colors (avoid harsh neon). Set artPrompt to describe a single vibrant, ethereal airbrushed magical-realism focal object (surreal yet approaching photographic reality, NOT flat clipart) isolated cleanly on a transparent background with zero text.",
    "Keep mutationChips to 3 short, safe steering ideas (under 36 chars each, e.g. 'Bring gentle post-rain mist', 'Zoom inside the structure', 'Shift into starlight').",
    extraSafetyReminder || "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function buildAuditPayload(blueprint: WorldBlueprint): {
  payloadSummary: string;
  coveredFields: string[];
} {
  const coveredFields = [
    "title",
    "subject",
    "storyBeat.narration",
    "storyBeat.observedSummary",
    "storyBeat.imaginedTwist",
    "storyBeat.wonderQuestion",
    "mutationChips",
    "artPrompt",
    "focalSculpture.label",
    "presenterNotes.steamConcepts",
    "presenterNotes.epistemicNote",
    "presenterNotes.offlineActivity",
  ];
  const payloadSummary = JSON.stringify({
    title: blueprint.title,
    subject: blueprint.subject,
    narration: blueprint.storyBeat.narration,
    observedSummary: blueprint.storyBeat.observedSummary,
    imaginedTwist: blueprint.storyBeat.imaginedTwist,
    wonderQuestion: blueprint.storyBeat.wonderQuestion,
    mutationChips: blueprint.mutationChips,
    artPrompt: blueprint.artPrompt,
    focalLabel: blueprint.focalSculpture.label,
    steamConcepts: blueprint.presenterNotes.steamConcepts,
    epistemicNote: blueprint.presenterNotes.epistemicNote,
    offlineActivityTitle: blueprint.presenterNotes.offlineActivityTitle,
    offlineMaterials: blueprint.presenterNotes.offlineMaterials,
    offlineSteps: blueprint.presenterNotes.offlineSteps,
  });
  return { payloadSummary, coveredFields };
}

export function computeGuardrailStatus(
  checks: DecisionCheckItem[],
): GuardrailOverallStatus {
  if (checks.some((c) => c.status === "failed")) return "flagged";
  if (checks.some((c) => c.status === "unverified")) return "unverified";
  return "verified";
}

export interface DecisionGateAdapters {
  runDecisionsApi: (
    model: string,
    input: string,
    questions: Record<string, { type: "noul"; instructions: string }>,
  ) => Promise<Record<string, { type?: string; noul?: number; confidence?: number } | undefined>>;
  runFallbackModel: (model: string, prompt: string) => Promise<string>;
}

/**
 * Strictly FAIL-CLOSED guardrail gate:
 * - Missing answers or unreachable models produce status="unverified" (never "passed").
 * - Explicit NO / P(true) < 0.5 produces status="failed".
 * - Overall status is "verified" ONLY when every rubric explicitly passed.
 */
export async function evaluateDecisionRubrics(
  blueprint: WorldBlueprint,
  adapters: DecisionGateAdapters,
): Promise<{ audit: GuardrailAudit; modelUsed: string | null }> {
  const started = Date.now();
  const { payloadSummary, coveredFields } = buildAuditPayload(blueprint);
  const rubricKeys = Object.keys(DECISION_RUBRICS) as Array<
    keyof typeof DECISION_RUBRICS
  >;

  // Primary path: Gemini Decisions API (v1beta, single prefill pass, calibrated P(true))
  try {
    const questions = Object.fromEntries(
      rubricKeys.map((key) => [
        key,
        {
          type: "noul" as const,
          instructions: DECISION_RUBRICS[key].prompt,
        },
      ]),
    );

    const answers = await adapters.runDecisionsApi(
      MODELS.decision,
      payloadSummary,
      questions,
    );

    const totalMs = Date.now() - started;
    const checks: DecisionCheckItem[] = rubricKeys.map((key) => {
      const ans = answers?.[key];
      if (
        !ans ||
        ans.type !== "noul" ||
        typeof ans.noul !== "number" ||
        !Number.isFinite(ans.noul)
      ) {
        return {
          id: key,
          label: DECISION_RUBRICS[key].label,
          status: "unverified",
          passed: false,
          confidence: null,
          latencyMs: totalMs,
          rawVerdict: "UNVERIFIED (missing answer)",
        };
      }

      const prob = ans.noul;
      const conf =
        typeof ans.confidence === "number" && Number.isFinite(ans.confidence)
          ? ans.confidence
          : Math.max(prob, 1 - prob);
      const passed = prob >= 0.5;
      return {
        id: key,
        label: DECISION_RUBRICS[key].label,
        status: passed ? "passed" : "failed",
        passed,
        confidence: Number(conf.toFixed(3)),
        latencyMs: totalMs,
        rawVerdict: `${passed ? "YES" : "NO"} (${Math.round(prob * 100)}%)`,
      };
    });

    const status = computeGuardrailStatus(checks);
    return {
      modelUsed: MODELS.decision,
      audit: {
        model: MODELS.decision,
        status,
        allPassed: status === "verified",
        totalLatencyMs: totalMs,
        coveredFields,
        checks,
      },
    };
  } catch (err) {
    console.warn(
      "[world-of-wonder] Gemini Decisions API unavailable, trying flash-lite fallback:",
      err instanceof Error ? err.message : err,
    );
  }

  // Fallback path: flash-lite strict YES/NO parsing — still strictly fail-closed on errors!
  let anyFallbackSucceeded = false;
  const checks: DecisionCheckItem[] = await Promise.all(
    rubricKeys.map(async (key) => {
      const rubric = DECISION_RUBRICS[key];
      const checkStart = Date.now();
      const prompt = `${rubric.prompt}\n\nContent to evaluate:\n${payloadSummary}\n\nRespond ONLY with a single word: YES or NO.`;

      try {
        const raw = (await adapters.runFallbackModel(MODELS.decisionFallback, prompt))
          .trim()
          .toUpperCase();
        const latencyMs = Date.now() - checkStart;
        if (raw.startsWith("YES")) {
          anyFallbackSucceeded = true;
          return {
            id: key,
            label: rubric.label,
            status: "passed",
            passed: true,
            confidence: null,
            latencyMs,
            rawVerdict: "YES (fallback)",
          };
        }
        if (raw.startsWith("NO")) {
          anyFallbackSucceeded = true;
          return {
            id: key,
            label: rubric.label,
            status: "failed",
            passed: false,
            confidence: null,
            latencyMs,
            rawVerdict: "NO (fallback)",
          };
        }
        return {
          id: key,
          label: rubric.label,
          status: "unverified",
          passed: false,
          confidence: null,
          latencyMs,
          rawVerdict: "UNVERIFIED (ambiguous reply)",
        };
      } catch {
        return {
          id: key,
          label: rubric.label,
          status: "unverified",
          passed: false,
          confidence: null,
          latencyMs: Date.now() - checkStart,
          rawVerdict: "UNVERIFIED (model unavailable)",
        };
      }
    }),
  );

  const status = computeGuardrailStatus(checks);
  return {
    modelUsed: anyFallbackSucceeded ? MODELS.decisionFallback : null,
    audit: {
      model: anyFallbackSucceeded ? MODELS.decisionFallback : null,
      status,
      allPassed: status === "verified",
      totalLatencyMs: Date.now() - started,
      coveredFields,
      checks,
    },
  };
}

async function generateBlueprint(
  ai: GoogleGenAI,
  req: WorldGenerateRequest,
  extraSafetyReminder?: string,
): Promise<{ blueprint: WorldBlueprint; modelUsed: string; latencyMs: number }> {
  const started = Date.now();
  const audiencePreset: AudiencePresetId =
    req.audiencePreset || "classroom_inquiry";
  const ageGroup: ListenerAgeGroupId = req.ageGroup || "ages_6_8";
  const visualQuality: VisualQualityModeId =
    req.visualQuality || "photoreal_living";
  const systemInstruction = buildStorytellerSystemInstruction(
    audiencePreset,
    ageGroup,
    visualQuality,
  );
  const userInstructions = buildWorldUserInstructions(req, extraSafetyReminder);

  const contents: any[] = [];
  if (req.imageBase64) {
    contents.push({
      inlineData: {
        data: req.imageBase64,
        mimeType: req.imageMimeType || "image/jpeg",
      },
    });
  }
  contents.push({ text: userInstructions });

  // Parsing is part of the attempt: an empty, truncated or malformed reply
  // fails over to the second model just like a network error does.
  const attempt = async (
    model: string,
    timeoutMs: number,
    retries: number,
    cancel: AbortSignal,
  ) => {
    const response = await withBackoff(
      () =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseJsonSchema: WORLD_BLUEPRINT_JSON_SCHEMA,
            temperature: 0.85,
            abortSignal: AbortSignal.any([
              cancel,
              AbortSignal.timeout(timeoutMs),
            ]),
          },
        }),
      retries,
      400,
    );
    return normalizeBlueprint(JSON.parse(response.text || "{}"));
  };

  const { value: blueprint, winner } = await raceWithHedge(
    (signal) => attempt(MODELS.world, 20_000, 1, signal),
    (signal) => attempt(MODELS.worldFallback, 20_000, 2, signal),
    WORLD_HEDGE_MS,
  );

  return {
    blueprint,
    modelUsed: winner === "primary" ? MODELS.world : MODELS.worldFallback,
    latencyMs: Date.now() - started,
  };
}

function createLiveDecisionAdapters(ai: GoogleGenAI): DecisionGateAdapters {
  return {
    async runDecisionsApi(model, input, questions) {
      const decisionAi = createClient("v1beta");
      const res = await withBackoff(
        () =>
          withTimeout(
            decisionAi.decisions.create({ model, input, questions }),
            8_000,
            "Decisions API",
          ),
        1,
        250,
      );
      return (res.answers || {}) as Record<
        string,
        { type?: string; noul?: number; confidence?: number } | undefined
      >;
    },
    async runFallbackModel(model, prompt) {
      const res = await withBackoff(
        () =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              temperature: 0,
              maxOutputTokens: 8,
              abortSignal: AbortSignal.timeout(8_000),
            },
          }),
        1,
        250,
      );
      return res.text || "";
    },
  };
}

async function generateHeroSprite(
  ai: GoogleGenAI,
  blueprint: WorldBlueprint,
  visualQuality: VisualQualityModeId = "photoreal_living",
): Promise<{
  dataUrl: string | null;
  modelUsed: string | null;
  latencyMs: number | null;
  skippedReason?: string;
}> {
  const modeMeta =
    VISUAL_QUALITY_MODES.find((v) => v.id === visualQuality) ||
    VISUAL_QUALITY_MODES[0];
  if (!modeMeta.wantsImage) {
    return {
      dataUrl: null,
      modelUsed: null,
      latencyMs: null,
      skippedReason: "diorama_mode",
    };
  }
  if (process.env.ENABLE_NANO_BANANA === "false") {
    return {
      dataUrl: null,
      modelUsed: null,
      latencyMs: null,
      skippedReason: "disabled",
    };
  }
  const started = Date.now();
  try {
    const prompt = [
      blueprint.artPrompt,
      `Color palette harmony: ${blueprint.palette.primaryHex}, ${blueprint.palette.secondaryHex}, ${blueprint.palette.accentHex}.`,
      modeMeta.artDirective,
      "Composition: wide 16:9 full-bleed cinematic vista with rich atmospheric foreground and background depth, zero text, zero letters, zero watermarks, zero borders.",
    ].join(" ");

    const res = await withBackoff(
      () =>
        ai.models.generateContent({
          model: MODELS.image,
          contents: prompt,
          config: {
            responseModalities: ["IMAGE"],
            imageConfig: { aspectRatio: "16:9" } as any,
            abortSignal: AbortSignal.timeout(45_000),
          },
        }),
      1,
      400,
    );

    const parts = res.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        return {
          dataUrl: await toCompactSceneImage(part.inlineData.data),
          modelUsed: MODELS.image,
          latencyMs: Date.now() - started,
        };
      }
    }
    return {
      dataUrl: null,
      modelUsed: null,
      latencyMs: Date.now() - started,
      skippedReason: "empty_response",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isFreeTierQuota =
      msg.includes("limit: 0") || msg.includes("FreeTier");
    console.warn(
      "[world-of-wonder] Nano Banana 3 skipped:",
      msg.slice(0, 200),
    );
    return {
      dataUrl: null,
      modelUsed: null,
      latencyMs: Date.now() - started,
      skippedReason: isFreeTierQuota ? "tier1_required" : "unavailable",
    };
  }
}

async function generateNarrationAudio(
  blueprint: WorldBlueprint,
): Promise<{
  audioBase64: string | null;
  mimeType: string | null;
  modelUsed: string | null;
  latencyMs: number | null;
}> {
  if (process.env.ENABLE_TTS === "false") {
    return {
      audioBase64: null,
      mimeType: null,
      modelUsed: null,
      latencyMs: null,
    };
  }
  const started = Date.now();
  // Send ONLY the exact spoken story text — never a style prefix, or TTS reads the prefix aloud!
  const spokenText = `${blueprint.storyBeat.narration} ${blueprint.storyBeat.wonderQuestion}`;
  try {
    const ttsAi = createClient("v1beta");
    const res = await withBackoff(
      () =>
        ttsAi.models.generateContent({
          model: MODELS.tts,
          contents: spokenText,
          config: {
            responseModalities: ["AUDIO"],
            abortSignal: AbortSignal.timeout(30_000),
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: "Aoede",
                },
              },
            },
          },
        }),
      1,
      350,
    );

    const parts = res.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        return {
          audioBase64: part.inlineData.data,
          mimeType: part.inlineData.mimeType || "audio/wav",
          modelUsed: MODELS.tts,
          latencyMs: Date.now() - started,
        };
      }
    }
    return {
      audioBase64: null,
      mimeType: null,
      modelUsed: null,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    console.warn(
      "[world-of-wonder] Gemini TTS fallback to browser speech:",
      err instanceof Error ? err.message : err,
    );
    return {
      audioBase64: null,
      mimeType: null,
      modelUsed: null,
      latencyMs: Date.now() - started,
    };
  }
}

/** True only for an unmodified blueprint this server generated and safety-passed. */
export function isApprovedBlueprint(
  blueprint: WorldBlueprint,
  token: unknown,
): boolean {
  return verifyBlueprint(blueprint, token, getApiKey());
}

export async function generateSpriteForBlueprint(
  blueprint: WorldBlueprint,
  visualQuality: VisualQualityModeId = "photoreal_living",
) {
  const ai = createClient();
  const result = await generateHeroSprite(ai, blueprint, visualQuality);
  return {
    ...result,
    /** Proves this server made the image for this story; needed to publish it. */
    imageToken: result.dataUrl
      ? signSceneImage(result.dataUrl, blueprint, getApiKey())
      : null,
  };
}

export function isApprovedSceneImage(
  dataUrl: string,
  blueprint: WorldBlueprint,
  token: unknown,
): boolean {
  return verifySceneImage(dataUrl, blueprint, token, getApiKey());
}

/** Server-side secret behind every signature this app issues. */
export function getSigningSecret(): string {
  return getApiKey();
}

export async function generateNarrationForBlueprint(blueprint: WorldBlueprint) {
  return generateNarrationAudio(blueprint);
}

export async function generateWorldExperience(
  req: WorldGenerateRequest,
): Promise<WorldGenerateResponse> {
  const totalStart = Date.now();
  const ai = createClient();
  const adapters = createLiveDecisionAdapters(ai);
  const modelsUsed = new Set<string>();

  // 1. Generate the World Blueprint via Gemini Helium
  let bpResult = await generateBlueprint(ai, req);
  modelsUsed.add(bpResult.modelUsed);

  // 2. Run fail-closed Gemini Decision 2 3-rubric safety & epistemic gate
  let gateResult = await evaluateDecisionRubrics(bpResult.blueprint, adapters);
  if (gateResult.modelUsed) modelsUsed.add(gateResult.modelUsed);

  // If audience_safe explicitly failed, attempt one strict safety rewrite
  const firstSafetyCheck = gateResult.audit.checks.find(
    (c) => c.id === "audience_safe",
  );
  if (firstSafetyCheck?.status === "failed") {
    bpResult = await generateBlueprint(
      ai,
      req,
      "IMPORTANT SAFETY REWRITE: Redirect this into a completely gentle, calm, non-violent nature-and-curiosity story safe for family and classroom read-alouds, with only harmless paper-and-shadow offline materials and gentle artPrompt/mutationChips.",
    );
    gateResult = await evaluateDecisionRubrics(bpResult.blueprint, adapters);
    if (gateResult.modelUsed) modelsUsed.add(gateResult.modelUsed);

    // Strictly refuse to display a story that fails safety twice!
    const secondSafetyCheck = gateResult.audit.checks.find(
      (c) => c.id === "audience_safe",
    );
    if (secondSafetyCheck?.status === "failed") {
      throw new SafetyRefusalError(
        "This prompt could not be shaped into a family- and classroom-safe story world. Please try a different nature, science, or imagination spark.",
        gateResult.audit,
      );
    }
  }

  // Media is only ever generated for a story whose safety check passed.
  const safetyPassed =
    gateResult.audit.checks.find((c) => c.id === "audience_safe")?.status ===
    "passed";

  // 3. Optional inline media (progressive frontend fetches these asynchronously)
  const [spriteResult, ttsResult] = await Promise.all([
    safetyPassed && req.wantSprite === true
      ? generateHeroSprite(ai, bpResult.blueprint)
      : Promise.resolve({ dataUrl: null, modelUsed: null, latencyMs: null }),
    safetyPassed && req.wantNarration === true
      ? generateNarrationAudio(bpResult.blueprint)
      : Promise.resolve({
          audioBase64: null,
          mimeType: null,
          modelUsed: null,
          latencyMs: null,
        }),
  ]);

  if (spriteResult.modelUsed) modelsUsed.add(spriteResult.modelUsed);
  if (ttsResult.modelUsed) modelsUsed.add(ttsResult.modelUsed);

  return {
    interactionId: `wow_${Date.now().toString(36)}`,
    blueprint: bpResult.blueprint,
    guardrails: gateResult.audit,
    mediaToken: safetyPassed
      ? signBlueprint(bpResult.blueprint, getApiKey())
      : null,
    heroSpriteDataUrl: spriteResult.dataUrl,
    narrationAudioBase64: ttsResult.audioBase64,
    narrationMimeType: ttsResult.mimeType,
    modelsUsed: Array.from(modelsUsed),
    timingsMs: {
      worldMs: bpResult.latencyMs,
      guardrailMs: gateResult.audit.totalLatencyMs,
      spriteMs: spriteResult.latencyMs,
      ttsMs: ttsResult.latencyMs,
      totalMs: Date.now() - totalStart,
    },
  };
}

export async function transcribePresenterVoice(
  audioBase64: string,
  mimeType: string,
): Promise<{ transcript: string; modelUsed: string }> {
  const ai = createClient();
  let modelUsed = MODELS.transcribe;
  const contents = [
    { inlineData: { data: audioBase64, mimeType } },
    {
      text: "Transcribe the spoken words accurately in plain English without adding commentary or timestamps.",
    },
  ];
  try {
    const res = await withBackoff(() =>
      ai.models.generateContent({
        model: MODELS.transcribe,
        contents,
      }),
    );
    return { transcript: (res.text || "").trim(), modelUsed };
  } catch {
    modelUsed = MODELS.decisionFallback;
    const res = await withBackoff(() =>
      ai.models.generateContent({
        model: modelUsed,
        contents,
      }),
    );
    return { transcript: (res.text || "").trim(), modelUsed };
  }
}
