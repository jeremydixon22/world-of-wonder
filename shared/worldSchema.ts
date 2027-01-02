import { z } from "zod";

export const AudiencePresetSchema = z.enum([
  "early_storytime",
  "classroom_inquiry",
  "all_ages_wonder",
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
    observedSummary: z.string().min(4).max(220),
    imaginedTwist: z.string().min(4).max(220),
    wonderQuestion: z.string().min(8).max(180),
  }),
  mutationChips: z.array(z.string().min(3).max(48)).min(3).max(4),
  artPrompt: z.string().min(10).max(450),
  presenterNotes: z.object({
    steamConcepts: z.array(z.string().min(2).max(80)).min(2).max(5),
    epistemicNote: z.string().min(10).max(300),
    offlineActivityTitle: z.string().min(4).max(90),
    offlineMaterials: z.array(z.string().min(2).max(50)).min(2).max(6),
    offlineSteps: z.array(z.string().min(6).max(180)).min(2).max(4),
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
