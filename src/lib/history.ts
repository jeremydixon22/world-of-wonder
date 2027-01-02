import type {
  ListenerAgeGroupId,
  VisualQualityModeId,
} from "../../shared/principles";
import type { KeepsakeChapter } from "./keepsake";

export interface PublishedLink {
  id: string;
  url: string;
  /** Null for pages published before removal codes existed. */
  deleteCode: string | null;
}

export interface CreationHistoryItem {
  id: string;
  title: string;
  initialPrompt: string;
  ageGroup: ListenerAgeGroupId;
  visualQuality: VisualQualityModeId;
  updatedAt: string;
  chapters: KeepsakeChapter[];
  published?: PublishedLink[];
  /** Written by earlier versions; read through publishedLinksOf. */
  publishedUrl?: string | null;
}

const HISTORY_KEY = "wow_creation_history_v1";
const MAX_ITEMS = 18;

export function loadCreationHistory(): CreationHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function publishedLinksOf(item: CreationHistoryItem): PublishedLink[] {
  if (item.published) return item.published;
  if (!item.publishedUrl) return [];
  const id = item.publishedUrl.split("/").pop() || "";
  return [{ id, url: item.publishedUrl, deleteCode: null }];
}

function hasPictures(item: CreationHistoryItem): boolean {
  return item.chapters.some(
    (ch) => ch.stageSnapshotDataUrl || ch.heroSpriteDataUrl,
  );
}

function withoutPictures(item: CreationHistoryItem): CreationHistoryItem {
  return {
    ...item,
    chapters: item.chapters.map((ch) => ({
      ...ch,
      stageSnapshotDataUrl: null,
      heroSpriteDataUrl: null,
      imageToken: null,
    })),
  };
}

/**
 * Browsers allow about 5 MB here. When it runs out, give up pictures from the
 * oldest story first, and only then whole stories, so the newest always saves.
 */
export function saveCreationHistory(items: CreationHistoryItem[]): void {
  let kept = items.slice(0, MAX_ITEMS);
  while (kept.length > 0) {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(kept));
      return;
    } catch {
      const oldest = kept.map(hasPictures).lastIndexOf(true);
      kept =
        oldest >= 0
          ? kept.map((it, i) => (i === oldest ? withoutPictures(it) : it))
          : kept.slice(0, -1);
    }
  }
  clearCreationHistory();
}

export function upsertCreationHistory(
  existing: CreationHistoryItem[],
  item: CreationHistoryItem,
): CreationHistoryItem[] {
  const filtered = existing.filter((x) => x.id !== item.id);
  const next = [item, ...filtered].slice(0, MAX_ITEMS);
  saveCreationHistory(next);
  return next;
}

export function deleteCreationHistoryItem(
  existing: CreationHistoryItem[],
  id: string,
): CreationHistoryItem[] {
  const next = existing.filter((x) => x.id !== id);
  saveCreationHistory(next);
  return next;
}

export function clearCreationHistory(): CreationHistoryItem[] {
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
  return [];
}
