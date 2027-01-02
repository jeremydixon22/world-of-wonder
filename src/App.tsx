import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Clock,
  Cpu,
  Loader2,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import type {
  AudiencePresetId,
  ListenerAgeGroupId,
  VisualQualityModeId,
} from "../shared/principles";
import type {
  GuardrailAudit,
  WonderSparkPreset,
  WorldBlueprint,
} from "../shared/worldSchema";
import { GrownUpDrawer } from "./components/GrownUpDrawer";
import { HistoryDrawer } from "./components/HistoryDrawer";
import { LivingWowMark } from "./components/LivingWowMark";
import { SparkBar } from "./components/SparkBar";
import { StoryOverlay } from "./components/StoryOverlay";
import { SystemDrawer } from "./components/SystemDrawer";
import {
  WonderStage,
  type StagePhase,
  type WonderStageHandle,
} from "./components/WonderStage";
import {
  fetchHealth,
  fetchSparks,
  fetchWorldNarration,
  fetchWorldSprite,
  generateWorld,
  type HealthResponse,
} from "./lib/api";
import {
  playNarration,
  playWireframeChime,
  stopNarration,
  updateAmbientSoundscape,
} from "./lib/audio";
import {
  clearCreationHistory,
  deleteCreationHistoryItem,
  loadCreationHistory,
  publishedLinksOf,
  saveCreationHistory,
  upsertCreationHistory,
  type CreationHistoryItem,
  type PublishedLink,
} from "./lib/history";
import type { KeepsakeChapter } from "./lib/keepsake";

const PROGRESS_STAGES = [
  "Prompt received — awakening golden wireframe…",
  "Weaving story & 3D scene blueprint via Gemini…",
  "Checking safety & epistemic honesty (Gemini Decision 2)…",
  "Sculpting world geometry & preparing narration…",
];

export function App() {
  const stageRef = useRef<WonderStageHandle | null>(null);
  const requestSeqRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const mutedRef = useRef(false);
  const snapshotTimerRef = useRef<number | null>(null);
  const pendingSnapshotRef = useRef<(() => void) | null>(null);
  const progressTimerRef = useRef<number | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [sparks, setSparks] = useState<WonderSparkPreset[]>([]);
  const [audiencePreset, setAudiencePreset] =
    useState<AudiencePresetId>("classroom_inquiry");
  const [ageGroup, setAgeGroup] = useState<ListenerAgeGroupId>("ages_6_8");
  const [visualQuality, setVisualQuality] =
    useState<VisualQualityModeId>("photoreal_living");
  const [projectionMode, setProjectionMode] = useState(false);

  const [phase, setPhase] = useState<StagePhase>("idle");
  const [busy, setBusy] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const [activePrompt, setActivePrompt] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string>(() => `sess_${Date.now()}`);
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;

  const [blueprint, setBlueprint] = useState<WorldBlueprint | null>(null);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [guardrails, setGuardrails] = useState<GuardrailAudit | null>(null);
  const [heroSpriteDataUrl, setHeroSpriteDataUrl] = useState<string | null>(
    null,
  );
  const [sceneSkippedReason, setSceneSkippedReason] = useState<string | null>(
    null,
  );
  const [lastAudio, setLastAudio] = useState<{
    base64: string | null;
    mimeType: string | null;
  }>({ base64: null, mimeType: null });
  const [modelsUsed, setModelsUsed] = useState<string[]>([]);
  const [timingsMs, setTimingsMs] = useState<{
    worldMs: number;
    guardrailMs: number;
    spriteMs: number | null;
    ttsMs: number | null;
    totalMs: number;
  } | null>(null);

  const [chapters, setChapters] = useState<KeepsakeChapter[]>([]);
  const [historyItems, setHistoryItems] = useState<CreationHistoryItem[]>(() =>
    loadCreationHistory(),
  );
  const [includePrompts, setIncludePrompts] = useState(false);
  const [published, setPublished] = useState<PublishedLink[]>([]);

  const [presenterOpen, setPresenterOpen] = useState(false);
  const [systemOpen, setSystemOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [narrationLoading, setNarrationLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // Persist current active session automatically into Creation History whenever chapters update
  useEffect(() => {
    if (chapters.length === 0) return;
    const first = chapters[0];
    const latest = chapters[chapters.length - 1];
    setHistoryItems((prev) =>
      upsertCreationHistory(prev, {
        id: sessionId,
        title: latest.blueprint.title || first.blueprint.title,
        initialPrompt:
          first.prompt || activePrompt || latest.blueprint.subject,
        ageGroup,
        visualQuality,
        updatedAt: new Date().toISOString(),
        chapters,
        published,
      }),
    );
  }, [chapters, published, sessionId, ageGroup, visualQuality, activePrompt]);

  useEffect(() => {
    void fetchHealth()
      .then(setHealth)
      .catch(() => {});
    void fetchSparks()
      .then((d) => setSparks(d.sparks))
      .catch(() => {});

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProjectionMode(false);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      activeAbortRef.current?.abort();
      if (snapshotTimerRef.current !== null) {
        window.clearTimeout(snapshotTimerRef.current);
      }
      if (progressTimerRef.current !== null) {
        window.clearInterval(progressTimerRef.current);
      }
      stopNarration();
    };
  }, []);

  const stopProgressTicker = () => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  };

  const cancelPendingAsync = () => {
    requestSeqRef.current += 1;
    activeAbortRef.current?.abort();
    activeAbortRef.current = new AbortController();
    stopProgressTicker();
    setNarrationLoading(false);
    if (snapshotTimerRef.current !== null) {
      window.clearTimeout(snapshotTimerRef.current);
      snapshotTimerRef.current = null;
      // Steering away mid-bloom: keep the picture we have for that chapter
      pendingSnapshotRef.current?.();
    }
    return {
      seq: requestSeqRef.current,
      signal: activeAbortRef.current.signal,
    };
  };

  const handleSpark = async (opts: {
    prompt: string;
    sparkKind: "question" | "imagination" | "camera_discovery" | "mutation";
    imageBase64?: string;
    imageMimeType?: string;
  }) => {
    const { seq, signal } = cancelPendingAsync();
    const previousSprite = heroSpriteDataUrl;

    setErrorBanner(null);
    setBusy(true);
    setProgressStep(0);
    setActivePrompt(opts.prompt);
    setPhase("wireframe");
    setHeroSpriteDataUrl(null);
    setSceneSkippedReason(null);
    stopNarration();
    setSpeaking(false);
    playWireframeChime(mutedRef.current);

    // Tick user-visible progress cues smoothly while Gemini runs
    progressTimerRef.current = window.setInterval(() => {
      setProgressStep((s) => Math.min(s + 1, PROGRESS_STAGES.length - 1));
    }, 1600);

    try {
      const res = await generateWorld(
        {
          prompt: opts.prompt,
          sparkKind: opts.sparkKind,
          audiencePreset,
          ageGroup,
          visualQuality,
          imageBase64: opts.imageBase64,
          imageMimeType: opts.imageMimeType,
          previousInteractionId: interactionId || undefined,
          previousBlueprint:
            opts.sparkKind === "mutation" && blueprint ? blueprint : undefined,
          wantSprite: false,
          wantNarration: false,
        },
        signal,
      );

      if (seq !== requestSeqRef.current) return;
      stopProgressTicker();

      const chapterId = res.interactionId || `ch_${Date.now()}`;
      setBlueprint(res.blueprint);
      setInteractionId(chapterId);

      setChapters((prev) => [
        ...prev,
        {
          id: chapterId,
          createdAt: new Date().toISOString(),
          prompt: opts.prompt,
          mediaToken: res.mediaToken,
          guardrails: res.guardrails,
          blueprint: res.blueprint,
          stageSnapshotDataUrl: null,
          heroSpriteDataUrl: null,
        },
      ]);

      const saveSnapshot = () => {
        const snap = stageRef.current?.captureSnapshot() || null;
        if (!snap) return;
        setChapters((prev) =>
          prev.map((ch) =>
            ch.id === chapterId ? { ...ch, stageSnapshotDataUrl: snap } : ch,
          ),
        );
      };
      pendingSnapshotRef.current = saveSnapshot;

      setGuardrails(res.guardrails);
      setLastAudio({ base64: null, mimeType: null });
      setModelsUsed(res.modelsUsed);
      setTimingsMs(res.timingsMs);

      setPhase("blooming");
      updateAmbientSoundscape(
        res.blueprint.skyMood,
        res.blueprint.weather,
        !mutedRef.current,
      );

      const spoken = `${res.blueprint.storyBeat.narration} ${res.blueprint.storyBeat.wonderQuestion}`;
      const mediaToken = res.mediaToken;

      if (mediaToken && !mutedRef.current) {
        void fetchWorldNarration(res.blueprint, mediaToken, signal)
          .then((tts) => {
            if (seq !== requestSeqRef.current) return;
            if (tts.modelUsed) {
              setModelsUsed((prev) =>
                prev.includes(tts.modelUsed!) ? prev : [...prev, tts.modelUsed!],
              );
            }
            if (tts.latencyMs) {
              setTimingsMs((prev) =>
                prev ? { ...prev, ttsMs: tts.latencyMs } : prev,
              );
            }
            setLastAudio({ base64: tts.audioBase64, mimeType: tts.mimeType });
            if (!mutedRef.current) {
              void playNarration(
                tts.audioBase64,
                tts.mimeType,
                spoken,
                false,
                setSpeaking,
              );
            }
          })
          .catch(() => {});
      }

      if (mediaToken) {
        void fetchWorldSprite(res.blueprint, mediaToken, visualQuality, signal)
          .then((sp) => {
            if (seq !== requestSeqRef.current) return;
            if (sp.skippedReason) {
              setSceneSkippedReason(sp.skippedReason);
            }
            if (sp.modelUsed) {
              setModelsUsed((prev) =>
                prev.includes(sp.modelUsed!) ? prev : [...prev, sp.modelUsed!],
              );
            }
            if (sp.latencyMs) {
              setTimingsMs((prev) =>
                prev ? { ...prev, spriteMs: sp.latencyMs } : prev,
              );
            }
            if (sp.dataUrl) {
              setHeroSpriteDataUrl(sp.dataUrl);
              setChapters((prev) =>
                prev.map((ch) =>
                  ch.id === chapterId
                    ? {
                        ...ch,
                        heroSpriteDataUrl: sp.dataUrl,
                        imageToken: sp.imageToken ?? null,
                      }
                    : ch,
                ),
              );
            }
          })
          .catch(() => {});
      }

      snapshotTimerRef.current = window.setTimeout(() => {
        if (seq !== requestSeqRef.current) return;
        setPhase("alive");
        snapshotTimerRef.current = null;
        saveSnapshot();
      }, 2400);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      stopProgressTicker();
      if (err instanceof DOMException && err.name === "AbortError") return;

      setPhase(blueprint ? "alive" : "idle");
      setHeroSpriteDataUrl(previousSprite);
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Something interrupted the story weave — please try again.",
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setBusy(false);
      }
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    if (next) {
      stopNarration();
      setSpeaking(false);
      updateAmbientSoundscape(
        blueprint?.skyMood || "golden_hour",
        blueprint?.weather || "clear",
        false,
      );
    } else if (blueprint) {
      updateAmbientSoundscape(blueprint.skyMood, blueprint.weather, true);
    }
  };

  const handleReplay = async () => {
    if (!blueprint || narrationLoading) return;
    setMuted(false);
    mutedRef.current = false;
    const spoken = `${blueprint.storyBeat.narration} ${blueprint.storyBeat.wonderQuestion}`;
    let audio = lastAudio;

    // A story reopened from History has no recording yet, so make one
    const mediaToken = chapters.at(-1)?.mediaToken;
    if (!audio.base64 && mediaToken) {
      const seq = requestSeqRef.current;
      setNarrationLoading(true);
      try {
        const tts = await fetchWorldNarration(
          blueprint,
          mediaToken,
          activeAbortRef.current?.signal,
        );
        audio = { base64: tts.audioBase64, mimeType: tts.mimeType };
      } catch {
        // Fall through to the browser's own voice
      }
      if (seq !== requestSeqRef.current) return;
      setNarrationLoading(false);
      setLastAudio(audio);
      if (mutedRef.current) return;
    }
    void playNarration(
      audio.base64,
      audio.mimeType,
      spoken,
      false,
      setSpeaking,
    );
  };

  // Fix Note #13: clear active chapters & start a fresh session ID (past work is already saved in Creation History!)
  const handleNewWorld = () => {
    cancelPendingAsync();
    stopNarration();
    setSpeaking(false);
    setBusy(false);
    setBlueprint(null);
    setInteractionId(null);
    setHeroSpriteDataUrl(null);
    setSceneSkippedReason(null);
    setGuardrails(null);
    setChapters([]);
    setActivePrompt(null);
    setPublished([]);
    setSessionId(`sess_${Date.now()}`);
    setPhase("idle");
    setErrorBanner(null);
    setProjectionMode(false);
  };

  const handleLoadHistoryItem = (item: CreationHistoryItem) => {
    const latest = item.chapters[item.chapters.length - 1];
    if (!latest) return;
    const { seq } = cancelPendingAsync();
    stopNarration();
    setSpeaking(false);
    setBusy(false);
    setErrorBanner(null);
    setLastAudio({ base64: null, mimeType: null });
    setModelsUsed([]);
    setTimingsMs(null);
    setSceneSkippedReason(null);
    setSessionId(item.id);
    setAgeGroup(item.ageGroup);
    setVisualQuality(item.visualQuality);
    setChapters(item.chapters);
    setBlueprint(latest.blueprint);
    setInteractionId(latest.id);
    setHeroSpriteDataUrl(latest.heroSpriteDataUrl);
    setActivePrompt(latest.prompt || item.initialPrompt);
    setPublished(publishedLinksOf(item));
    setGuardrails(latest.guardrails ?? null);
    setPhase("blooming");
    window.setTimeout(() => {
      if (seq === requestSeqRef.current) setPhase("alive");
    }, 1400);
  };

  // Publishing takes a moment, and another story may be open by the time it ends
  const handlePublishedChange = (
    storyId: string,
    update: (links: PublishedLink[]) => PublishedLink[],
  ) => {
    if (storyId === sessionIdRef.current) {
      setPublished(update);
      return;
    }
    setHistoryItems((prev) => {
      const next = prev.map((item) =>
        item.id === storyId
          ? { ...item, published: update(publishedLinksOf(item)) }
          : item,
      );
      saveCreationHistory(next);
      return next;
    });
  };

  const keepsPublishedPages = (items: CreationHistoryItem[]) =>
    items.some((item) => publishedLinksOf(item).length > 0)
      ? " KidZone pages already published stay online, and this device will lose the ability to remove them. To take a page down, open the story and use Presenter Notes first."
      : "";

  const handleDeleteHistoryItem = (id: string) => {
    const item = historyItems.find((x) => x.id === id);
    if (!item) return;
    if (!window.confirm(`Delete "${item.title}"?${keepsPublishedPages([item])}`)) {
      return;
    }
    // Close it if it is on stage, or the next change would save it again
    if (id === sessionId) handleNewWorld();
    setHistoryItems((prev) => deleteCreationHistoryItem(prev, id));
  };

  const handleClearHistory = () => {
    if (
      !window.confirm(
        `Delete every saved story on this device?${keepsPublishedPages(historyItems)}`,
      )
    ) {
      return;
    }
    handleNewWorld();
    setHistoryItems(clearCreationHistory());
  };

  // Projection hides the audit badge, so confirm unless this world is known to
  // have passed. Stories saved by earlier versions have no record of it.
  const handleProject = () => {
    if (
      guardrails?.status !== "verified" &&
      !window.confirm(
        "There is no record of this world passing every check. Have you read it through, and do you still want to project it?",
      )
    ) {
      return;
    }
    setProjectionMode(true);
  };

  const phaseLabel =
    phase === "wireframe"
      ? "Weaving magical wireframe…"
      : phase === "blooming"
        ? "Painting luminous story world…"
        : phase === "alive"
          ? "World alive · Ready to steer"
          : "Presenter Studio · Adults 18+ only";

  const guardrailBadge = (() => {
    if (!guardrails) return null;
    if (guardrails.status === "verified") {
      return {
        className: "hud-pill hud-pill-safe",
        icon: <ShieldCheck size={15} />,
        label: "Wonder Verified",
      };
    }
    if (guardrails.status === "unverified") {
      return {
        className: "hud-pill hud-pill-warn",
        icon: <AlertTriangle size={15} />,
        label: "Checks Unavailable",
      };
    }
    return {
      className: "hud-pill hud-pill-flag",
      icon: <XCircle size={15} />,
      label: "Check Flagged",
    };
  })();

  return (
    <div className={`app-shell ${projectionMode ? "is-projection" : ""}`}>
      <WonderStage
        ref={stageRef}
        blueprint={blueprint}
        phase={phase}
        visualQuality={visualQuality}
        heroSpriteDataUrl={heroSpriteDataUrl}
        speaking={speaking}
      />

      {!projectionMode ? (
        <header className="top-hud">
          <div
            className="brand-lockup"
            onClick={handleNewWorld}
            role="button"
            tabIndex={0}
            aria-label="World of Wonder: start a new world"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleNewWorld();
              }
            }}
          >
            <span className="brand-mark">
              <img
                src="/brand/wow-emblem-512.png"
                alt="World of Wonder emblem"
              />
            </span>
            <div>
              <h1>World of Wonder</h1>
              <span className="brand-sub">{phaseLabel}</span>
            </div>
          </div>

          <div className="top-actions">
            {guardrailBadge && (
              <button
                type="button"
                className={guardrailBadge.className}
                onClick={() => setSystemOpen(true)}
                title="Open System & Audit View (Gemini Decision 2 checks & pipeline timings)"
              >
                {guardrailBadge.icon}
                <span>{guardrailBadge.label}</span>
              </button>
            )}

            {blueprint && (
              <button
                type="button"
                className="hud-pill"
                onClick={handleProject}
                title="Hide presenter controls for classroom/living-room projection"
              >
                <Maximize2 size={14} />
                <span>Project Stage</span>
              </button>
            )}

            <button
              type="button"
              className="hud-pill"
              onClick={() => setHistoryOpen(true)}
              title="View or delete saved story creations"
            >
              <Clock size={14} />
              <span>
                History{historyItems.length > 0 ? ` (${historyItems.length})` : ""}
              </span>
            </button>

            <button
              type="button"
              className="hud-pill"
              onClick={() => setPresenterOpen(true)}
            >
              <BookOpen size={15} />
              <span>
                Presenter Notes
                {chapters.length > 0 ? ` (${chapters.length})` : ""}
              </span>
            </button>

            <button
              type="button"
              className="hud-pill hud-pill-icon"
              onClick={() => setSystemOpen(true)}
              title="System & Audit Diagnostics"
              aria-label="System & Audit Diagnostics"
            >
              <Cpu size={15} />
            </button>
          </div>
        </header>
      ) : (
        <button
          type="button"
          className="exit-projection-btn"
          onClick={() => setProjectionMode(false)}
          title="Return to Presenter Studio (Esc)"
        >
          <Minimize2 size={15} />
          <span>Exit Projection</span>
        </button>
      )}

      {health && !health.gemini.configured && !projectionMode && (
        <div className="setup-warning">
          <strong>GEMINI_API_KEY not set yet:</strong> Follow{" "}
          <code>GOOGLE_SETUP_GUIDE.md</code> and add your key to{" "}
          <code>.env</code>, then restart the server to conjure live Gemini
          worlds.
        </div>
      )}

      {errorBanner && !projectionMode && (
        <div className="error-toast">{errorBanner}</div>
      )}

      {/* Note #7: Clear live progress feedback while Gemini weaves the world */}
      {busy && !projectionMode && (
        <div className="weaving-progress-card" role="status" aria-live="polite">
          <div className="weaving-header">
            <Loader2 size={18} className="spin-icon" />
            <strong>{PROGRESS_STAGES[progressStep]}</strong>
          </div>
          {activePrompt && (
            <p className="weaving-prompt">&ldquo;{activePrompt}&rdquo;</p>
          )}
          <div className="weaving-steps-dots" aria-hidden="true">
            {PROGRESS_STAGES.map((_, idx) => (
              <span
                key={idx}
                className={idx <= progressStep ? "is-lit" : ""}
              />
            ))}
          </div>
        </div>
      )}

      {!blueprint && phase === "idle" && !busy && !projectionMode && (
        <div className="hero-welcome">
          <div className="welcome-emblem-wrap is-living">
            <LivingWowMark className="welcome-living-canvas" />
          </div>
          <div className="welcome-badge">
            <Sparkles size={14} /> Presenter Studio · Adults 18+ only ·
            Powered by Gemini
          </div>
          <h2>Build a living story world in real time.</h2>
          <p>
            For adult parents, teachers, librarians, and presenters: turn any
            question, &ldquo;what-if,&rdquo; or real-world specimen into an
            expanding wireframe that blooms into a projected storybook scene,
            printable STEAM packet, or KidZone share link.
          </p>
        </div>
      )}

      {blueprint && (
        <StoryOverlay
          blueprint={blueprint}
          busy={busy}
          muted={muted}
          speaking={speaking}
          narrationLoading={narrationLoading}
          projectionMode={projectionMode}
          onToggleMute={handleToggleMute}
          onReplayNarration={() => void handleReplay()}
          onMutate={(chip) =>
            handleSpark({ prompt: chip, sparkKind: "mutation" })
          }
        />
      )}

      {!projectionMode && (
        <SparkBar
          busy={busy}
          hasWorld={Boolean(blueprint)}
          activePrompt={activePrompt}
          onClearActivePrompt={() => setActivePrompt(null)}
          audiencePreset={audiencePreset}
          onAudiencePresetChange={setAudiencePreset}
          ageGroup={ageGroup}
          onAgeGroupChange={setAgeGroup}
          visualQuality={visualQuality}
          onVisualQualityChange={setVisualQuality}
          sparks={sparks}
          onSparkSubmit={handleSpark}
        />
      )}

      <GrownUpDrawer
        open={presenterOpen}
        onClose={() => setPresenterOpen(false)}
        blueprint={blueprint}
        ageGroup={ageGroup}
        chapters={chapters}
        includePrompts={includePrompts}
        onIncludePromptsChange={setIncludePrompts}
        published={published}
        storyId={sessionId}
        onPublishedChange={handlePublishedChange}
      />

      <SystemDrawer
        open={systemOpen}
        onClose={() => setSystemOpen(false)}
        guardrails={guardrails}
        modelsUsed={modelsUsed}
        timingsMs={timingsMs}
        sceneSkippedReason={sceneSkippedReason}
      />

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        items={historyItems}
        onLoadItem={handleLoadHistoryItem}
        onDeleteItem={handleDeleteHistoryItem}
        onClearAll={handleClearHistory}
      />
    </div>
  );
}

export default App;
