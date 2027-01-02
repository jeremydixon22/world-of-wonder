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
import { publishPresentation } from "../lib/api";
import type { KeepsakeChapter } from "../lib/keepsake";
import { openPrintableKeepsake } from "../lib/keepsake";

interface GrownUpDrawerProps {
  open: boolean;
  onClose: () => void;
  blueprint: WorldBlueprint | null;
  ageGroup: ListenerAgeGroupId;
  chapters: KeepsakeChapter[];
  includePrompts: boolean;
  onIncludePromptsChange: (val: boolean) => void;
  publishedUrl: string | null;
  onPublishedUrl: (url: string) => void;
}

export function GrownUpDrawer({
  open,
  onClose,
  blueprint,
  ageGroup,
  chapters,
  includePrompts,
  onIncludePromptsChange,
  publishedUrl,
  onPublishedUrl,
}: GrownUpDrawerProps) {
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const publishableChapters = chapters.filter((ch) => Boolean(ch.mediaToken));

  const handlePublishKidZone = async () => {
    if (publishableChapters.length === 0) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const res = await publishPresentation({
        title:
          blueprint?.title ||
          publishableChapters[0].blueprint.title ||
          "World of Wonder Story",
        ageGroup,
        includePrompts,
        chapters: publishableChapters.map((ch) => ({
          id: ch.id,
          prompt: ch.prompt,
          blueprint: ch.blueprint,
          mediaToken: ch.mediaToken!,
          sceneImageDataUrl: ch.heroSpriteDataUrl || ch.stageSnapshotDataUrl,
        })),
      });
      onPublishedUrl(res.url);
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : "Could not publish link right now.",
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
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
                  Include original prompt text in PDF packet &amp; KidZone link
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
                      ? "Publishing to KidZone…"
                      : "Create KidZone Presentation Link"}
                  </span>
                </button>
              </div>

              {publishError && (
                <p className="inline-err-small">{publishError}</p>
              )}

              {publishedUrl && (
                <div className="published-link-box">
                  <span className="published-label">
                    Read-only KidZone link (no AI studio / no Gemini API):
                  </span>
                  <div className="published-link-row">
                    <a
                      href={publishedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="published-url"
                    >
                      {publishedUrl} <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      onClick={() => handleCopy(publishedUrl)}
                    >
                      {copied ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
