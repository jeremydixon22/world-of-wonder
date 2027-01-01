import type {
  WonderSparkPreset,
  WorldBlueprint,
  WorldGenerateRequest,
  WorldGenerateResponse,
} from "../../shared/worldSchema";

export interface HealthResponse {
  ok: boolean;
  service: string;
  gemini: {
    configured: boolean;
    models: {
      world: string;
      decision: string;
      image: string | null;
      tts: string | null;
      live: string;
      transcribe: string;
    };
  };
  timestamp: string;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return res.json();
}

export async function fetchSparks(): Promise<{
  sparks: WonderSparkPreset[];
}> {
  const res = await fetch("/api/sparks");
  if (!res.ok) throw new Error(`Failed to fetch sparks (${res.status})`);
  return res.json();
}

export async function generateWorld(
  payload: WorldGenerateRequest,
): Promise<WorldGenerateResponse> {
  const res = await fetch("/api/world/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `World generation failed (${res.status})`);
  }
  return data;
}

export async function fetchWorldNarration(blueprint: WorldBlueprint): Promise<{
  audioBase64: string | null;
  mimeType: string | null;
  modelUsed: string | null;
  latencyMs: number | null;
}> {
  const res = await fetch("/api/world/narration", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blueprint }),
  });
  if (!res.ok) return { audioBase64: null, mimeType: null, modelUsed: null, latencyMs: null };
  return res.json();
}

export async function fetchWorldSprite(blueprint: WorldBlueprint): Promise<{
  dataUrl: string | null;
  modelUsed: string | null;
  latencyMs: number | null;
}> {
  const res = await fetch("/api/world/sprite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blueprint }),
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

export async function requestLiveToken(): Promise<{
  token: string;
  model: string;
  expireTime: string;
}> {
  const res = await fetch("/api/live-token", { method: "POST" });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Live token request failed (${res.status})`);
  }
  return data;
}
