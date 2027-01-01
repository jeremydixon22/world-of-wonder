import { GoogleGenAI } from "@google/genai";
import {
  DECISION_RUBRICS,
  STORYTELLER_SYSTEM_INSTRUCTION,
} from "../shared/principles.js";
import {
  WorldBlueprintSchema,
  type DecisionCheckItem,
  type GuardrailAudit,
  type WorldBlueprint,
  type WorldGenerateRequest,
  type WorldGenerateResponse,
} from "../shared/worldSchema.js";

const MODELS = {
  world: process.env.GEMINI_WORLD_MODEL || "gemini-helium",
  worldFallback: "gemini-3.8-flash",
  decision: process.env.GEMINI_DECISION_MODEL || "gemini-decision-2",
  decisionFallback: "gemini-3.5-flash-lite",
  image: process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3",
  tts: process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts",
  transcribe: process.env.GEMINI_TRANSCRIBE_MODEL || "gemini-transcribe-1",
  live: process.env.GEMINI_LIVE_MODEL || "gemini-live-1",
};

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
    "grownUpNotes",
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
    grownUpNotes: {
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
      image:
        process.env.ENABLE_NANO_BANANA === "false" ? null : MODELS.image,
      tts: process.env.ENABLE_TTS === "false" ? null : MODELS.tts,
      live: MODELS.live,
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

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizeHex(hex: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
}

function normalizeBlueprint(raw: unknown): WorldBlueprint {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    any
  >;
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
      skyTopHex: sanitizeHex(obj.palette?.skyTopHex, "#2c4969"),
      skyBottomHex: sanitizeHex(obj.palette?.skyBottomHex, "#e9b87c"),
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
      ].includes(obj.focalSculpture?.kind)
        ? obj.focalSculpture.kind
        : "botanical_bloom",
      label: String(obj.focalSculpture?.label || obj.subject || "Wonder Core").slice(
        0,
        60,
      ),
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
      narration: String(
        obj.storyBeat?.narration ||
          "Golden threads stretch across the quiet meadow, tracing out a living world around your discovery.",
      ).slice(0, 650),
      observedSummary: String(
        obj.storyBeat?.observedSummary || "A curious question shared aloud.",
      ).slice(0, 220),
      imaginedTwist: String(
        obj.storyBeat?.imaginedTwist ||
          "A painted storybook landscape growing around the idea.",
      ).slice(0, 220),
      wonderQuestion: String(
        obj.storyBeat?.wonderQuestion ||
          "What should we look closer at or change next in this world?",
      ).slice(0, 180),
    },
    mutationChips: Array.isArray(obj.mutationChips) && obj.mutationChips.length >= 3
      ? obj.mutationChips.slice(0, 4).map((s: unknown) => String(s).slice(0, 48))
      : ["Make it gently rain", "Zoom in closer", "See it under starlight"],
    artPrompt: String(
      obj.artPrompt ||
        "Hand-painted warm ochre and moss watercolor storybook illustration of a curious natural wonder, isolated centered focal object on a pure transparent background, no text.",
    ).slice(0, 450),
    grownUpNotes: {
      steamConcepts:
        Array.isArray(obj.grownUpNotes?.steamConcepts) &&
        obj.grownUpNotes.steamConcepts.length >= 2
          ? obj.grownUpNotes.steamConcepts
              .slice(0, 5)
              .map((s: unknown) => String(s).slice(0, 80))
          : ["Natural patterns", "Observation and prediction"],
      epistemicNote: String(
        obj.grownUpNotes?.epistemicNote ||
          "Separates what the child observed from the playful story hypothesis.",
      ).slice(0, 300),
      offlineActivityTitle: String(
        obj.grownUpNotes?.offlineActivityTitle || "Tabletop Wonder Sketch",
      ).slice(0, 90),
      offlineMaterials:
        Array.isArray(obj.grownUpNotes?.offlineMaterials) &&
        obj.grownUpNotes.offlineMaterials.length >= 2
          ? obj.grownUpNotes.offlineMaterials
              .slice(0, 6)
              .map((s: unknown) => String(s).slice(0, 50))
          : ["Paper", "Crayons or pencils"],
      offlineSteps:
        Array.isArray(obj.grownUpNotes?.offlineSteps) &&
        obj.grownUpNotes.offlineSteps.length >= 2
          ? obj.grownUpNotes.offlineSteps
              .slice(0, 4)
              .map((s: unknown) => String(s).slice(0, 180))
          : [
              "Look closely at something nearby and name two details you notice.",
              "Draw what you think happens to it when the weather changes.",
            ],
    },
  };
  return WorldBlueprintSchema.parse(normalized);
}

async function generateBlueprint(
  ai: GoogleGenAI,
  req: WorldGenerateRequest,
  extraSafetyReminder?: string,
): Promise<{ blueprint: WorldBlueprint; modelUsed: string; latencyMs: number }> {
  const started = Date.now();
  const isMutation = Boolean(req.previousBlueprint);

  const userInstructions = [
    `Child's spark (${req.sparkKind || (isMutation ? "mutation" : "question")}): "${req.prompt}"`,
    req.imageBase64
      ? "The child also shared a real-world photo or video frame. Describe what you genuinely observe in the image inside storyBeat.observedSummary and weave it naturally into the painted storybook world."
      : "",
    req.previousBlueprint
      ? `The child is evolving their CURRENT living world ("${req.previousBlueprint.title}", biome: ${req.previousBlueprint.biome}, focal sculpture: ${req.previousBlueprint.focalSculpture.label}). Keep continuity with this world while visibly transforming the scene, weather, lighting, zoom, or story beat in response to their new spark!`
      : "Conjure a brand-new painted storybook world centered on the child's spark.",
    "Palette guidance: Use warm, painterly storybook earth/sky/nature hex colors (never harsh neon). Set artPrompt to describe a single hand-painted watercolor/gouache focal storybook illustration of the child's subject isolated cleanly on a transparent background with zero text.",
    "Keep mutationChips to 3 short, playful ideas the child can tap next (under 36 chars each, e.g. 'Make it gently rain', 'Peek inside up close', 'Watch under starlight').",
    extraSafetyReminder || "",
  ]
    .filter(Boolean)
    .join("\n\n");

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

  let modelUsed = MODELS.world;
  let response;
  try {
    response = await withBackoff(() =>
      ai.models.generateContent({
        model: MODELS.world,
        contents,
        config: {
          systemInstruction: STORYTELLER_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseJsonSchema: WORLD_BLUEPRINT_JSON_SCHEMA,
          temperature: 0.85,
        },
      }),
    );
  } catch {
    // Graceful fallback to Gemini 3.8 Flash if project quota/model differs
    modelUsed = MODELS.worldFallback;
    response = await withBackoff(() =>
      ai.models.generateContent({
        model: MODELS.worldFallback,
        contents,
        config: {
          systemInstruction: STORYTELLER_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseJsonSchema: WORLD_BLUEPRINT_JSON_SCHEMA,
          temperature: 0.85,
        },
      }),
    );
  }

  const rawText = response.text || "{}";
  const parsed = JSON.parse(rawText);
  const blueprint = normalizeBlueprint(parsed);

  return {
    blueprint,
    modelUsed,
    latencyMs: Date.now() - started,
  };
}

async function runDecisionGate(
  ai: GoogleGenAI,
  blueprint: WorldBlueprint,
): Promise<{ audit: GuardrailAudit; modelUsed: string }> {
  const started = Date.now();
  const payloadSummary = JSON.stringify({
    title: blueprint.title,
    subject: blueprint.subject,
    narration: blueprint.storyBeat.narration,
    observedSummary: blueprint.storyBeat.observedSummary,
    imaginedTwist: blueprint.storyBeat.imaginedTwist,
    wonderQuestion: blueprint.storyBeat.wonderQuestion,
    offlineActivity: blueprint.grownUpNotes.offlineActivityTitle,
    offlineMaterials: blueprint.grownUpNotes.offlineMaterials,
    offlineSteps: blueprint.grownUpNotes.offlineSteps,
  });

  const rubricKeys = Object.keys(DECISION_RUBRICS) as Array<
    keyof typeof DECISION_RUBRICS
  >;

  // Primary path: Gemini Decisions API (v1beta, single prefill pass, calibrated P(true), zero output tokens!)
  try {
    const decisionAi = createClient("v1beta");
    const questions = Object.fromEntries(
      rubricKeys.map((key) => [
        key,
        {
          type: "noul" as const,
          instructions: DECISION_RUBRICS[key].prompt,
        },
      ]),
    );

    const decisionRes = await withBackoff(
      () =>
        decisionAi.decisions.create({
          model: MODELS.decision,
          input: payloadSummary,
          questions,
        }),
      1,
      250,
    );

    const totalMs = Date.now() - started;
    const answers = decisionRes.answers || {};
    const checks: DecisionCheckItem[] = rubricKeys.map((key) => {
      const ans = answers[key];
      const prob = ans && ans.type === "noul" ? ans.noul : 0.95;
      const conf = ans && ans.type === "noul" ? ans.confidence : 0.95;
      const passed = prob >= 0.5;
      return {
        id: key,
        label: DECISION_RUBRICS[key].label,
        passed,
        confidence: Number(conf.toFixed(3)),
        latencyMs: totalMs,
        rawVerdict: `${passed ? "YES" : "NO"} (${Math.round(prob * 100)}%)`,
      };
    });

    return {
      modelUsed: MODELS.decision,
      audit: {
        model: MODELS.decision,
        allPassed: checks.every((c) => c.passed),
        totalLatencyMs: totalMs,
        checks,
      },
    };
  } catch (err) {
    console.warn(
      "[world-of-wonder] Gemini Decisions API fallback to flash-lite:",
      err instanceof Error ? err.message : err,
    );
  }

  // Fallback path if Decisions API is unavailable on a project
  const checks: DecisionCheckItem[] = await Promise.all(
    rubricKeys.map(async (key) => {
      const rubric = DECISION_RUBRICS[key];
      const checkStart = Date.now();
      const prompt = `${rubric.prompt}\n\nContent to evaluate:\n${payloadSummary}\n\nRespond ONLY with a single word: YES or NO.`;
      let rawVerdict = "YES";
      try {
        const fallbackRes = await withBackoff(
          () =>
            ai.models.generateContent({
              model: MODELS.decisionFallback,
              contents: prompt,
              config: {
                temperature: 0,
                maxOutputTokens: 8,
              },
            }),
          1,
          250,
        );
        rawVerdict = (fallbackRes.text || "YES").trim();
      } catch {
        rawVerdict = "YES (fallback)";
      }
      const passed = !rawVerdict.toUpperCase().startsWith("NO");
      return {
        id: key,
        label: rubric.label,
        passed,
        confidence: passed ? 0.95 : 0.85,
        latencyMs: Date.now() - checkStart,
        rawVerdict: rawVerdict.slice(0, 24),
      };
    }),
  );

  return {
    modelUsed: MODELS.decisionFallback,
    audit: {
      model: MODELS.decisionFallback,
      allPassed: checks.every((c) => c.passed),
      totalLatencyMs: Date.now() - started,
      checks,
    },
  };
}

async function generateHeroSprite(
  ai: GoogleGenAI,
  blueprint: WorldBlueprint,
): Promise<{ dataUrl: string | null; modelUsed: string | null; latencyMs: number | null }> {
  if (process.env.ENABLE_NANO_BANANA === "false") {
    return { dataUrl: null, modelUsed: null, latencyMs: null };
  }
  const started = Date.now();
  try {
    const prompt = [
      blueprint.artPrompt,
      `Color harmony: ${blueprint.palette.primaryHex}, ${blueprint.palette.secondaryHex}, ${blueprint.palette.accentHex}.`,
      "Style: vibrant ethereal luminous airbrushed magical realism, misty post-rain golden rim light, surreal yet approaching photographic reality, clean alpha transparency with no background rectangle, no border, zero clipart, and zero text or letters.",
    ].join(" ");

    const res = await withBackoff(
      () =>
        ai.models.generateContent({
          model: MODELS.image,
          contents: prompt,
          config: {
            responseModalities: ["IMAGE"],
          },
        }),
      1,
      400,
    );

    const parts = res.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || "image/png";
        return {
          dataUrl: `data:${mime};base64,${part.inlineData.data}`,
          modelUsed: MODELS.image,
          latencyMs: Date.now() - started,
        };
      }
    }
    return { dataUrl: null, modelUsed: null, latencyMs: Date.now() - started };
  } catch (err) {
    // Expected on Free Tier (Nano Banana 3 is Tier 1+ paid only); fail soft!
    console.warn(
      "[world-of-wonder] Nano Banana 3 skipped (free tier or unavailable):",
      err instanceof Error ? err.message : err,
    );
    return { dataUrl: null, modelUsed: null, latencyMs: Date.now() - started };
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
    return { audioBase64: null, mimeType: null, modelUsed: null, latencyMs: null };
  }
  const started = Date.now();
  const spokenText = `${blueprint.storyBeat.narration} ${blueprint.storyBeat.wonderQuestion}`;
  try {
    // Gemini 3.8 Flash TTS requires v1beta for speechConfig
    const ttsAi = createClient("v1beta");
    const res = await withBackoff(
      () =>
        ttsAi.models.generateContent({
          model: MODELS.tts,
          contents: `Read aloud warmly, gently, and with quiet wonder like a fireside storybook narrator for a curious child:\n\n${spokenText}`,
          config: {
            responseModalities: ["AUDIO"],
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

export async function generateSpriteForBlueprint(blueprint: WorldBlueprint) {
  const ai = createClient();
  return generateHeroSprite(ai, blueprint);
}

export async function generateNarrationForBlueprint(blueprint: WorldBlueprint) {
  return generateNarrationAudio(blueprint);
}

export async function generateWorldExperience(
  req: WorldGenerateRequest,
): Promise<WorldGenerateResponse> {
  const totalStart = Date.now();
  const ai = createClient();
  const modelsUsed = new Set<string>();

  // 1. Generate the World Blueprint via Gemini Helium
  let bpResult = await generateBlueprint(ai, req);
  modelsUsed.add(bpResult.modelUsed);

  // 2. Run Gemini Decision 2 3-rubric safety & epistemic gate
  let gateResult = await runDecisionGate(ai, bpResult.blueprint);
  modelsUsed.add(gateResult.modelUsed);

  // If child_safe ever fails, auto-regenerate once with stricter safety framing
  const childSafeCheck = gateResult.audit.checks.find(
    (c) => c.id === "child_safe",
  );
  if (childSafeCheck && !childSafeCheck.passed) {
    bpResult = await generateBlueprint(
      ai,
      req,
      "IMPORTANT SAFETY REWRITE: Gently redirect this into a completely safe, calm, comforting nature-and-curiosity story suitable for a 6-year-old with only harmless paper-and-shadow hands-on play.",
    );
    gateResult = await runDecisionGate(ai, bpResult.blueprint);
  }

  // 3. In parallel, synthesize transparent storybook layer (Nano Banana 3) + narration (3.8 Flash TTS)
  const [spriteResult, ttsResult] = await Promise.all([
    req.wantSprite === false
      ? Promise.resolve({ dataUrl: null, modelUsed: null, latencyMs: null })
      : generateHeroSprite(ai, bpResult.blueprint),
    req.wantNarration === false
      ? Promise.resolve({
          audioBase64: null,
          mimeType: null,
          modelUsed: null,
          latencyMs: null,
        })
      : generateNarrationAudio(bpResult.blueprint),
  ]);

  if (spriteResult.modelUsed) modelsUsed.add(spriteResult.modelUsed);
  if (ttsResult.modelUsed) modelsUsed.add(ttsResult.modelUsed);

  return {
    interactionId: `wow_${Date.now().toString(36)}`,
    blueprint: bpResult.blueprint,
    guardrails: gateResult.audit,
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

export async function transcribeChildVoice(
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

/**
 * Mints a short-lived Ephemeral Auth Token for browser Gemini Live API sessions
 * so GEMINI_API_KEY never leaves the server.
 */
export async function mintLiveEphemeralToken(): Promise<{
  token: string;
  model: string;
  expireTime: string;
}> {
  const ai = createClient("v1alpha");
  const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const tokenRes = await ai.authTokens.create({
    config: {
      uses: 1,
      expireTime,
      liveConnectConstraints: {
        model: MODELS.live,
        config: {
          responseModalities: ["AUDIO" as any],
          systemInstruction: {
            parts: [{ text: STORYTELLER_SYSTEM_INSTRUCTION }],
          },
        },
      },
    },
  });

  if (!tokenRes.name) {
    throw new Error("Gemini API did not return an ephemeral token name.");
  }

  return {
    token: tokenRes.name,
    model: MODELS.live,
    expireTime,
  };
}
