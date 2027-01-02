import { z } from "zod";

export const AudiencePresetSchema = z.enum([
  "early_storytime",
  "classroom_inquiry",
  "all_ages_wonder",
]);

export const ListenerAgeGroupSchema = z.enum([
  "ages_3_5",
  "ages_6_8",
  "ages_9_12",
  "teens_adults",
]);

export const VisualQualityModeSchema = z.enum([
  "photoreal_living",
  "painterly_storybook",
  "stylized_diorama",
  "wireframe_sketch",
]);

export const BiomeIdSchema = z.enum([
  "meadow",
  "river_valley",
  "starlight_ridge",
  "canopy_grove",
  "crystal_frost",
  "hearth_cavern",
]);

export const SkyMoodSchema = z.enum([
  "dawn",
  "sunlit",
  "golden_hour",
  "twilight",
  "rain_mist",
  "starlight",
]);

export const WeatherKindSchema = z.enum([
  "clear",
  "gentle_rain",
  "drifting_petals",
  "fireflies",
  "soft_snow",
]);

export const SculptureKindSchema = z.enum([
  "spiral_shell",
  "bridge_arch",
  "floating_cloud",
  "crystal_cluster",
  "botanical_bloom",
  "ancient_tree",
  "constellation_orrery",
  "layered_canyon",
  "silken_web",
]);

export const SparkKindSchema = z.enum([
  "question",
  "imagination",
  "camera_discovery",
  "mutation",
]);

export const WorldBlueprintSchema = z.object({
  title: z.string().min(2).max(80),
  subject: z.string().min(2).max(80),
  sparkKind: SparkKindSchema,
  biome: BiomeIdSchema,
  skyMood: SkyMoodSchema,
  weather: WeatherKindSchema,
  palette: z.object({
    primaryHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    secondaryHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    skyTopHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    skyBottomHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    wireframeHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  terrain: z.object({
    ridgeHeight: z.number().min(0.4).max(3.2),
    riverCurve: z.number().min(0).max(1),
    waterLevel: z.number().min(-0.6).max(0.8),
    foliageDensity: z.number().min(0.1).max(1),
    scaleZoom: z.number().min(0.75).max(1.5),
  }),
  focalSculpture: z.object({
    kind: SculptureKindSchema,
    label: z.string().min(2).max(60),
    scale: z.number().min(0.7).max(1.8),
    glowIntensity: z.number().min(0.2).max(1),
    orbitCount: z.number().int().min(3).max(14),
  }),
  storyBeat: z.object({
    narration: z.string().min(20).max(650),
    observedSummary: z.string().min(4).max(260),
    imaginedTwist: z.string().min(4).max(260),
    wonderQuestion: z.string().min(8).max(200),
  }),
  mutationChips: z.array(z.string().min(3).max(48)).min(3).max(4),
  artPrompt: z.string().min(10).max(520),
  presenterNotes: z.object({
    steamConcepts: z.array(z.string().min(2).max(90)).min(2).max(5),
    epistemicNote: z.string().min(10).max(360),
    offlineActivityTitle: z.string().min(4).max(90),
    offlineMaterials: z.array(z.string().min(2).max(110)).min(2).max(6),
    offlineSteps: z.array(z.string().min(6).max(220)).min(2).max(4),
  }),
});

export type WorldBlueprint = z.infer<typeof WorldBlueprintSchema>;
export type BiomeId = z.infer<typeof BiomeIdSchema>;
export type SkyMood = z.infer<typeof SkyMoodSchema>;
export type WeatherKind = z.infer<typeof WeatherKindSchema>;
export type SculptureKind = z.infer<typeof SculptureKindSchema>;

export type GuardrailCheckStatus = "passed" | "failed" | "unverified";
export type GuardrailOverallStatus = "verified" | "flagged" | "unverified";

export interface DecisionCheckItem {
  id: "audience_safe" | "wonder_over_lecture" | "epistemic_honesty";
  label: string;
  status: GuardrailCheckStatus;
  passed: boolean;
  confidence: number | null;
  latencyMs: number;
  rawVerdict: string;
}

export interface GuardrailAudit {
  model: string | null;
  status: GuardrailOverallStatus;
  allPassed: boolean;
  totalLatencyMs: number;
  coveredFields: string[];
  checks: DecisionCheckItem[];
}

export interface WorldGenerateRequest {
  prompt: string;
  sparkKind?: z.infer<typeof SparkKindSchema>;
  audiencePreset?: z.infer<typeof AudiencePresetSchema>;
  ageGroup?: z.infer<typeof ListenerAgeGroupSchema>;
  visualQuality?: z.infer<typeof VisualQualityModeSchema>;
  imageBase64?: string;
  imageMimeType?: string;
  previousInteractionId?: string;
  previousBlueprint?: WorldBlueprint;
  wantSprite?: boolean;
  wantNarration?: boolean;
}

export interface WorldGenerateResponse {
  interactionId: string | null;
  blueprint: WorldBlueprint;
  guardrails: GuardrailAudit;
  /** Unlocks image and narration; null unless the safety check passed. */
  mediaToken: string | null;
  heroSpriteDataUrl: string | null;
  narrationAudioBase64: string | null;
  narrationMimeType: string | null;
  modelsUsed: string[];
  timingsMs: {
    worldMs: number;
    guardrailMs: number;
    spriteMs: number | null;
    ttsMs: number | null;
    totalMs: number;
  };
}

export interface WonderSparkPreset {
  id: string;
  badge: string;
  label: string;
  sparkKind: z.infer<typeof SparkKindSchema>;
  prompt: string;
  sampleImageCaption?: string;
}

/**
 * Immutable read-only presentation snapshot published by an adult presenter
 * for viewing on kidzone.worldofwonder.app (zero Gemini API access).
 *
 * Everything children see comes from a story or picture this server made:
 * the title is taken from the story, and presenter prompts are never included.
 */
export const PublishedChapterSchema = z.object({
  id: z.string().min(1).max(80),
  blueprint: WorldBlueprintSchema,
  sceneImageDataUrl: z
    .string()
    .max(2_400_000)
    .regex(
      /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/,
      "Must be a base64 image data URL",
    )
    .nullable(),
});

export const PublishedPresentationSchema = z.object({
  id: z.string().min(4).max(40),
  title: z.string().min(1).max(100),
  ageGroup: ListenerAgeGroupSchema,
  createdAt: z.string().max(60),
  chapters: z.array(PublishedChapterSchema).min(1).max(12),
});

/** What is kept in storage. Version 2 marks pages whose pictures were verified. */
export const StoredPresentationSchema = PublishedPresentationSchema.extend({
  version: z.literal(2).optional(),
  deleteCodeHash: z.string().max(64).optional(),
});

export type PublishedChapter = z.infer<typeof PublishedChapterSchema>;
export type PublishedPresentation = z.infer<typeof PublishedPresentationSchema>;
export type StoredPresentation = z.infer<typeof StoredPresentationSchema>;
