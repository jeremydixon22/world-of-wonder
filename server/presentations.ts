import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  PublishedPresentationSchema,
  type PublishedPresentation,
} from "../shared/worldSchema.js";

const ID_RE = /^[a-z0-9]{10,24}$/;

export function makePresentationId(): string {
  return randomBytes(8).toString("hex").slice(0, 14);
}

async function getGcpMetadataToken(): Promise<string | null> {
  try {
    const res = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(2_500),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string };
    return data.access_token || null;
  } catch {
    return null;
  }
}

function localDir(): string {
  const dir = path.resolve(process.cwd(), ".local-presentations");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export async function savePresentation(
  presentation: PublishedPresentation,
): Promise<void> {
  const validated = PublishedPresentationSchema.parse(presentation);
  const body = JSON.stringify(validated);
  const bucket = process.env.PRESENTATIONS_BUCKET?.trim();

  if (bucket) {
    const token = await getGcpMetadataToken();
    if (!token) {
      throw new Error("Could not acquire Cloud Run storage credentials");
    }
    const objectName = encodeURIComponent(`presentations/${validated.id}.json`);
    const url = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(
      bucket,
    )}/o?uploadType=media&name=${objectName}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      throw new Error(`GCS upload failed (${res.status})`);
    }
    return;
  }

  // Local development / test storage fallback
  writeFileSync(path.join(localDir(), `${validated.id}.json`), body, "utf8");
}

export async function loadPresentation(
  id: string,
): Promise<PublishedPresentation | null> {
  if (!ID_RE.test(id)) return null;
  const bucket = process.env.PRESENTATIONS_BUCKET?.trim();

  if (bucket) {
    const token = await getGcpMetadataToken();
    if (!token) return null;
    const objectName = encodeURIComponent(`presentations/${id}.json`);
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(
      bucket,
    )}/o/${objectName}?alt=media`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`GCS read failed (${res.status})`);
    }
    const parsed = PublishedPresentationSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  }

  const filePath = path.join(localDir(), `${id}.json`);
  if (!existsSync(filePath)) return null;
  const raw = JSON.parse(readFileSync(filePath, "utf8"));
  const parsed = PublishedPresentationSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
