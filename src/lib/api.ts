import type {
  ListenerAgeGroupId,
  VisualQualityModeId,
} from "../../shared/principles";
import type {
  GuardrailAudit,
  PublishedPresentation,
  WonderSparkPreset,
  WorldBlueprint,
  WorldGenerateRequest,
  WorldGenerateResponse,
} from "../../shared/worldSchema";

export interface HealthResponse {
  ok: boolean;
  service: string;
  operatorPolicy: string;
  gemini: {
    configured: boolean;
    models: {
      world: string;
      decision: string;
      image: string | null;
      tts: string | null;
      transcribe: string;
    };
  };
  timestamp: string;
}

export class WorldApiError extends Error {
  readonly status: number;
  readonly refused?: boolean;
  readonly guardrails?: GuardrailAudit;

  constructor(
    message: string,
    status: number,
    refused?: boolean,
    guardrails?: GuardrailAudit,
  ) {
    super(message);
    this.name = "WorldApiError";
    this.status = status;
    this.refused = refused;
    this.guardrails = guardrails;
  }
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return res.json();
}

export async function fetchSparks(): Promise<{
  sparks: WonderSparkPreset[];
  operatorNotice: string;
}> {
  const res = await fetch("/api/sparks");
  if (!res.ok) throw new Error(`Failed to fetch sparks (${res.status})`);
  return res.json();
}

export async function generateWorld(
  payload: WorldGenerateRequest,
  signal?: AbortSignal,
): Promise<WorldGenerateResponse> {
  const res = await fetch("/api/world/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new WorldApiError(
      data?.error || `World generation failed (${res.status})`,
      res.status,
      data?.refused,
      data?.guardrails,
    );
  }
  return data;
}

export async function fetchWorldNarration(
  blueprint: WorldBlueprint,
  mediaToken: string,
  signal?: AbortSignal,
): Promise<{
  audioBase64: string | null;
  mimeType: string | null;
  modelUsed: string | null;
  latencyMs: number | null;
}> {
  const res = await fetch("/api/world/narration", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blueprint, mediaToken }),
    signal,
  });
  if (!res.ok) {
    return { audioBase64: null, mimeType: null, modelUsed: null, latencyMs: null };
  }
  return res.json();
}

export async function fetchWorldSprite(
  blueprint: WorldBlueprint,
  mediaToken: string,
  visualQuality: VisualQualityModeId,
  signal?: AbortSignal,
): Promise<{
  dataUrl: string | null;
  imageToken?: string | null;
  modelUsed: string | null;
  latencyMs: number | null;
  skippedReason?: string;
}> {
  const res = await fetch("/api/world/sprite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blueprint, mediaToken, visualQuality }),
    signal,
  });
  if (!res.ok) return { dataUrl: null, modelUsed: null, latencyMs: null };
  return res.json();
}

export async function transcribeAudio(
  audioBase64: string,
  mimeType: string,
): Promise<{ transcript: string; modelUsed: string }> {
  const res = await fetch("/api/transcribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audioBase64, mimeType }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Transcription failed (${res.status})`);
  }
  return data;
}

async function sendJson<T>(
  method: "POST" | "DELETE",
  url: string,
  body: unknown,
  failure: string,
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || failure);
  return data;
}

export function publishPresentation(payload: {
  ageGroup: ListenerAgeGroupId;
  chapters: Array<{
    blueprint: WorldBlueprint;
    id: string;
    mediaToken: string;
    sceneImageDataUrl: string | null;
    imageToken: string | null;
  }>;
}): Promise<{ id: string; url: string; deleteCode: string }> {
  return sendJson(
    "POST",
    "/api/presentations",
    payload,
    "Could not publish that page just now. Please try again.",
  );
}

export function removePresentation(id: string, deleteCode: string) {
  return sendJson<{ removed: boolean }>(
    "DELETE",
    `/api/presentations/${encodeURIComponent(id)}`,
    { deleteCode },
    "Could not remove that page just now. Please try again.",
  );
}

export interface DeviceLockStatus {
  locked: boolean;
  kidzoneUrl: string;
}

export async function fetchDeviceLock(): Promise<DeviceLockStatus> {
  const res = await fetch("/api/device-lock", {
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) throw new Error(`Lock check failed (${res.status})`);
  return res.json();
}

export function lockDevice(pin: string) {
  return sendJson<DeviceLockStatus>(
    "POST",
    "/api/device-lock",
    { pin },
    "Could not lock this device just now. Please try again.",
  );
}

export function unlockDevice(pin: string) {
  return sendJson<{ locked: boolean }>(
    "POST",
    "/api/device-lock/unlock",
    { pin },
    "Could not unlock this device just now. Please try again.",
  );
}

export async function fetchPresentation(
  id: string,
): Promise<PublishedPresentation> {
  const res = await fetch(`/api/presentations/${encodeURIComponent(id)}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Presentation not found (${res.status})`);
  }
  return data;
}
