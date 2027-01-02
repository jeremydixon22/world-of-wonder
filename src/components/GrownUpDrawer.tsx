import { useState } from "react";
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Printer,
  Share2,
  X,
} from "lucide-react";
import {
  OPERATOR_AGE_NOTICE,
  type ListenerAgeGroupId,
} from "../../shared/principles";
import type { WorldBlueprint } from "../../shared/worldSchema";
import { publishPresentation, removePresentation } from "../lib/api";
import type { PublishedLink } from "../lib/history";
import type { KeepsakeChapter } from "../lib/keepsake";
import { DeviceLockPanel } from "./DeviceLock";
import { openPrintableKeepsake } from "../lib/keepsake";

interface GrownUpDrawerProps {
  open: boolean;
  onClose: () => void;
  blueprint: WorldBlueprint | null;
  ageGroup: ListenerAgeGroupId;
  chapters: KeepsakeChapter[];
  includePrompts: boolean;
  onIncludePromptsChange: (val: boolean) => void;
  storyId: string;
  published: PublishedLink[];
  onPublishedChange: (
    storyId: string,
    update: (links: PublishedLink[]) => PublishedLink[],
  ) => void;
}

export function GrownUpDrawer({
  open,
  onClose,
  blueprint,
  ageGroup,
  chapters,
  includePrompts,
  onIncludePromptsChange,
  storyId,
  published,
  onPublishedChange,
}: GrownUpDrawerProps) {
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  if (!open) return null;

  const publishableChapters = chapters.filter((ch) => Boolean(ch.mediaToken));

  const handlePublishKidZone = async () => {
    if (publishableChapters.length === 0) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const res = await publishPresentation({
        ageGroup,
        chapters: publishableChapters.map((ch) => ({
          id: ch.id,
          blueprint: ch.blueprint,
          mediaToken: ch.mediaToken!,
          // Without a signed picture, KidZone draws the 3D world itself
          sceneImageDataUrl: ch.imageToken ? ch.heroSpriteDataUrl : null,
          imageToken: (ch.heroSpriteDataUrl && ch.imageToken) || null,
        })),
      });
      onPublishedChange(storyId, (links) => [
        ...links,
        { id: res.id, url: res.url, deleteCode: res.deleteCode },
      ]);
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : "Could not publish link right now.",
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleRemove = async (link: PublishedLink) => {
    if (!link.deleteCode) return;
    if (!window.confirm("Take this page off KidZone? The link will stop working.")) {
      return;
    }
    setPublishing(true);
    setPublishError(null);
    try {
      await removePresentation(link.id, link.deleteCode);
      onPublishedChange(storyId, (links) =>
        links.filter((x) => x.id !== link.id),
      );
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : "Could not remove that page.",
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="grownup-drawer"
        onClick={(e) => e.stopPropagation()}
        aria-label="Presenter Notes"
      >
        <div className="drawer-header">
          <div>
            <span className="drawer-eyebrow">
              18+ Presenter &amp; Educator Guide
            </span>
            <h3>Presenter Notes</h3>
          </div>
          <button
            type="button"
            className="icon-btn-subtle"
            onClick={onClose}
            aria-label="Close Presenter Notes"
          >
            <X size={18} />
          </button>
        </div>

        <div className="operator-policy-box">{OPERATOR_AGE_NOTICE}</div>

        {!blueprint ? (
          <div className="drawer-empty">
            <BookOpen size={28} />
            <p>
              Create a story world to access STEAM teaching seeds, a 5-minute
              safe offline activity, your printable Storytime Packet, and a
              read-only KidZone share link.
            </p>
          </div>
        ) : (
          <div className="drawer-body">
            <section className="drawer-section">
              <h4>STEAM Teaching Seeds</h4>
              <div className="tag-cloud">
                {blueprint.presenterNotes.steamConcepts.map((c) => (
                  <span key={c} className="steam-tag">
                    {c}
                  </span>
                ))}
              </div>
              <p className="epistemic-note">
                <strong>Epistemic Facilitation Note:</strong>{" "}
                {blueprint.presenterNotes.epistemicNote}
              </p>
            </section>

            <section className="drawer-section activity-box">
              <h4>
                Offline Activity: {blueprint.presenterNotes.offlineActivityTitle}
              </h4>
              <p className="materials-line">
                <strong>Safe Everyday Materials:</strong>{" "}
                {blueprint.presenterNotes.offlineMaterials.join(", ")}
              </p>
              <ol className="activity-steps">
                {blueprint.presenterNotes.offlineSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </section>

            <section className="drawer-section">
              <h4>Export &amp; Share Presentation</h4>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={includePrompts}
                  onChange={(e) => onIncludePromptsChange(e.target.checked)}
                />
                <span>
                  Include original prompt text in PDF packet (never shown on
                  KidZone)
                </span>
              </label>

              <div className="export-actions">
                <button
                  type="button"
                  className="keepsake-btn"
                  onClick={() =>
                    openPrintableKeepsake(chapters, { includePrompts })
                  }
                  disabled={chapters.length === 0}
                >
                  <Printer size={16} />
                  <span>
                    Print / Save PDF ({chapters.length}{" "}
                    {chapters.length === 1 ? "chapter" : "chapters"})
                  </span>
                </button>

                <button
                  type="button"
                  className="share-kidzone-btn"
                  onClick={handlePublishKidZone}
                  disabled={publishing || publishableChapters.length === 0}
                  title="Creates a read-only viewer link on kidzone.worldofwonder.app with zero Gemini API access"
                >
                  <Share2 size={16} />
                  <span>
                    {publishing
                      ? "Updating KidZone…"
                      : "Create KidZone Presentation Link"}
                  </span>
                </button>
              </div>

              {publishError && (
                <p className="inline-err-small">{publishError}</p>
              )}

              {published.length > 0 && (
                <div className="published-link-box">
                  <span className="published-label">
                    Read-only KidZone pages (no AI studio / no Gemini API):
                  </span>
                  {published.map((link) => (
                    <div key={link.url} className="published-link-row">
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="published-url"
                      >
                        {link.url} <ExternalLink size={12} />
                      </a>
                      <button
                        type="button"
                        className="copy-mini-btn"
                        onClick={() => handleCopy(link.url)}
                      >
                        {copiedUrl === link.url ? (
                          <Check size={13} />
                        ) : (
                          <Copy size={13} />
                        )}
                        <span>{copiedUrl === link.url ? "Copied" : "Copy"}</span>
                      </button>
                      {link.deleteCode && (
                        <button
                          type="button"
                          className="text-danger-btn"
                          onClick={() => void handleRemove(link)}
                          disabled={publishing}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        <DeviceLockPanel />
      </aside>
    </div>
  );
}
