import type {
  ListenerAgeGroupId,
  VisualQualityModeId,
} from "../../shared/principles";
import type { KeepsakeChapter } from "./keepsake";

export interface CreationHistoryItem {
  id: string;
  title: string;
  initialPrompt: string;
  ageGroup: ListenerAgeGroupId;
  visualQuality: VisualQualityModeId;
  updatedAt: string;
  chapters: KeepsakeChapter[];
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

export function saveCreationHistory(items: CreationHistoryItem[]): void {
  const trimmed = items.slice(0, MAX_ITEMS);
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // If large inline snapshots exceed localStorage quota, retry keeping only latest 6 thumbnails
    const compact = trimmed.map((item, idx) =>
      idx < 4
        ? item
        : {
            ...item,
            chapters: item.chapters.map((ch) => ({
              ...ch,
              stageSnapshotDataUrl: null,
              heroSpriteDataUrl: null,
            })),
          },
    );
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage full errors cleanly
    }
  }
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
