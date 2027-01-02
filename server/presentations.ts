import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  StoredPresentationSchema,
  type PublishedPresentation,
  type StoredPresentation,
} from "../shared/worldSchema.js";

const ID_RE = /^[a-z0-9]{10,24}$/;

export function makePresentationId(): string {
  return randomBytes(8).toString("hex").slice(0, 14);
}

export function makeDeleteCode(): string {
  return randomBytes(18).toString("base64url");
}

export function hashDeleteCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export function deleteCodeMatches(
  stored: StoredPresentation,
  code: string,
): boolean {
  if (!stored.deleteCodeHash) return false;
  const expected = Buffer.from(stored.deleteCodeHash);
  const actual = Buffer.from(hashDeleteCode(code));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * The child-facing copy. Pages published before version 2 accepted any title,
 * prompt and picture, so only their signed story text is trusted.
 */
export function toPublicPresentation(
  stored: StoredPresentation,
): PublishedPresentation {
  const verified = stored.version === 2;
  return {
    id: stored.id,
    title: stored.chapters[stored.chapters.length - 1].blueprint.title,
    ageGroup: stored.ageGroup,
    createdAt: stored.createdAt,
    chapters: stored.chapters.map((ch) => ({
      id: ch.id,
      blueprint: ch.blueprint,
      sceneImageDataUrl: verified ? ch.sceneImageDataUrl : null,
    })),
  };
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
  presentation: StoredPresentation,
): Promise<void> {
  const validated = StoredPresentationSchema.parse(presentation);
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
): Promise<StoredPresentation | null> {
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
    const parsed = StoredPresentationSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  }

  const filePath = path.join(localDir(), `${id}.json`);
  if (!existsSync(filePath)) return null;
  const raw = JSON.parse(readFileSync(filePath, "utf8"));
  const parsed = StoredPresentationSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export async function deletePresentation(id: string): Promise<void> {
  if (!ID_RE.test(id)) return;
  const bucket = process.env.PRESENTATIONS_BUCKET?.trim();

  if (bucket) {
    const token = await getGcpMetadataToken();
    if (!token) {
      throw new Error("Could not acquire Cloud Run storage credentials");
    }
    const objectName = encodeURIComponent(`presentations/${id}.json`);
    const res = await fetch(
      `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(
        bucket,
      )}/o/${objectName}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok && res.status !== 404) {
      throw new Error(`GCS delete failed (${res.status})`);
    }
    return;
  }

  rmSync(path.join(localDir(), `${id}.json`), { force: true });
}
