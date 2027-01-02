import { lazy, Suspense, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import type { PublishedPresentation } from "../../shared/worldSchema";
import { fetchPresentation } from "../lib/api";

const KidZoneScene = lazy(() =>
  import("./KidZoneScene").then((m) => ({ default: m.KidZoneScene })),
);

function GrownUpLink() {
  const studioOrigin = `${window.location.protocol}//${window.location.host.replace(/^kidzone\./, "")}`;
  return (
    <a className="kidzone-grownup-link" href={`${studioOrigin}/unlock`}>
      Grown-ups: unlock this device
    </a>
  );
}

/**
 * Isolated read-only presentation viewer for kidzone.worldofwonder.app.
 * Makes ZERO Gemini API calls, exposes ZERO prompt inputs or AI generation
 * controls, and displays only immutable story chapters previously published
 * by an adult presenter (18+).
 */
export function KidZoneViewer({ presentationId }: { presentationId: string | null }) {
  const [presentation, setPresentation] =
    useState<PublishedPresentation | null>(null);
  const [chapterIdx, setChapterIdx] = useState(0);
  const [loading, setLoading] = useState(Boolean(presentationId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = presentation
      ? `${presentation.title} — World of Wonder KidZone`
      : "World of Wonder KidZone";
  }, [presentation]);

  useEffect(() => {
    if (!presentationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    void fetchPresentation(presentationId)
      .then((data) => {
        setPresentation(data);
        setChapterIdx(0);
      })
      .catch((err) => {
        setError(
          err instanceof Error
            ? err.message
            : "We could not find that storybook link.",
        );
      })
      .finally(() => setLoading(false));
  }, [presentationId]);

  if (!presentationId) {
    return (
      <main className="kidzone-shell">
        <div className="kidzone-empty-card">
          <img
            src="/brand/wow-hero-lockup.jpg"
            alt="World of Wonder KidZone"
            className="kidzone-banner"
          />
          <div className="kidzone-empty-body">
            <span className="kidzone-pill">
              <Sparkles size={14} /> World of Wonder · KidZone Viewer
            </span>
            <h1>Read-Only Storybook Theater</h1>
            <p>
              Ask a parent, teacher, or librarian to share a World of Wonder
              presentation link with you! This quiet corner is purely for
              reading and enjoying published storybooks together.
            </p>
            <GrownUpLink />
          </div>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="kidzone-shell">
        <div className="kidzone-empty-card">
          <div className="kidzone-empty-body">
            <h1>Opening your storybook…</h1>
          </div>
        </div>
      </main>
    );
  }

  if (error || !presentation) {
    return (
      <main className="kidzone-shell">
        <div className="kidzone-empty-card">
          <div className="kidzone-empty-body">
            <h1>Storybook Not Found</h1>
            <p>{error || "This link may have expired or been mistyped."}</p>
          </div>
        </div>
      </main>
    );
  }

  const chapter = presentation.chapters[chapterIdx] || presentation.chapters[0];
  const bp = chapter.blueprint;
  const total = presentation.chapters.length;

  return (
    <main className="kidzone-shell">
      <article className="kidzone-book">
        <header className="kidzone-header">
          <div className="kidzone-brand">
            <img src="/brand/wow-emblem-512.png" alt="" width={36} height={36} />
            <div>
              <strong>World of Wonder · KidZone</strong>
              <span>
                Chapter {chapterIdx + 1} of {total}
              </span>
            </div>
          </div>

          {total > 1 && (
            <div className="kidzone-pager">
              <button
                type="button"
                disabled={chapterIdx === 0}
                onClick={() => setChapterIdx((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={16} /> Previous
              </button>
              <button
                type="button"
                disabled={chapterIdx >= total - 1}
                onClick={() => setChapterIdx((i) => Math.min(total - 1, i + 1))}
              >
                Next <ChevronRight size={16} />
              </button>
            </div>
          )}
        </header>

        <div className="kidzone-scene-wrap">
          {chapter.sceneImageDataUrl ? (
            <img
              src={chapter.sceneImageDataUrl}
              alt={bp.title}
              className="kidzone-scene-img"
            />
          ) : (
            <Suspense fallback={<div className="kidzone-scene-3d" />}>
              <KidZoneScene blueprint={bp} />
            </Suspense>
          )}
        </div>

        <div className="kidzone-content">
          <span className="story-subject-tag">{bp.subject}</span>
          <h1>{bp.title}</h1>

          <p className="kidzone-narration">{bp.storyBeat.narration}</p>

          <p className="kidzone-question">{bp.storyBeat.wonderQuestion}</p>

          <div className="kidzone-facts">
            <div className="epistemic-pill observed">
              <strong>Real-World Wonder:</strong> {bp.storyBeat.observedSummary}
            </div>
            <div className="epistemic-pill imagined">
              <strong>Storybook Imagine:</strong> {bp.storyBeat.imaginedTwist}
            </div>
          </div>

          <section className="kidzone-activity">
            <h3>
              Hands-On Activity to Try with a Grown-Up:{" "}
              {bp.presenterNotes.offlineActivityTitle}
            </h3>
            <p>
              <strong>Everyday Supplies:</strong>{" "}
              {bp.presenterNotes.offlineMaterials.join(", ")}
            </p>
            <ol>
              {bp.presenterNotes.offlineSteps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </section>
          <GrownUpLink />
        </div>
      </article>
    </main>
  );
}
