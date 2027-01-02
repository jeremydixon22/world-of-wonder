import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { AudiencePresetId } from "../shared/principles";
import type {
  GuardrailAudit,
  WonderSparkPreset,
  WorldBlueprint,
} from "../shared/worldSchema";
import { GrownUpDrawer } from "./components/GrownUpDrawer";
import { SparkBar } from "./components/SparkBar";
import { StoryOverlay } from "./components/StoryOverlay";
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
import type { KeepsakeChapter } from "./lib/keepsake";

export function App() {
  const stageRef = useRef<WonderStageHandle | null>(null);
  const requestSeqRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const mutedRef = useRef(false);
  const snapshotTimerRef = useRef<number | null>(null);
  const pendingSnapshotRef = useRef<(() => void) | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [sparks, setSparks] = useState<WonderSparkPreset[]>([]);
  const [audiencePreset, setAudiencePreset] =
    useState<AudiencePresetId>("classroom_inquiry");
  const [projectionMode, setProjectionMode] = useState(false);

  const [phase, setPhase] = useState<StagePhase>("idle");
  const [busy, setBusy] = useState(false);

  const [blueprint, setBlueprint] = useState<WorldBlueprint | null>(null);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [guardrails, setGuardrails] = useState<GuardrailAudit | null>(null);
  const [heroSpriteDataUrl, setHeroSpriteDataUrl] = useState<string | null>(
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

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
      stopNarration();
    };
  }, []);

  const cancelPendingAsync = () => {
    requestSeqRef.current += 1;
    activeAbortRef.current?.abort();
    activeAbortRef.current = new AbortController();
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
    setPhase("wireframe");
    setHeroSpriteDataUrl(null);
    stopNarration();
    setSpeaking(false);
    playWireframeChime(mutedRef.current);

    try {
      const res = await generateWorld(
        {
          prompt: opts.prompt,
          sparkKind: opts.sparkKind,
          audiencePreset,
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

      // Guard against stale responses if another spark started meanwhile
      if (seq !== requestSeqRef.current) return;

      const chapterId = res.interactionId || `ch_${Date.now()}`;
      setBlueprint(res.blueprint);
      setInteractionId(chapterId);
      // Record the chapter now so art that arrives early, or a quick next
      // spark, cannot lose it; the snapshot is filled in after the bloom.
      setChapters((prev) => [
        ...prev,
        {
          id: chapterId,
          createdAt: new Date().toISOString(),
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

      // Transition to blooming BEFORE updating blueprint bloom wave
      setPhase("blooming");
      updateAmbientSoundscape(
        res.blueprint.skyMood,
        res.blueprint.weather,
        !mutedRef.current,
      );

      const spoken = `${res.blueprint.storyBeat.narration} ${res.blueprint.storyBeat.wonderQuestion}`;

      // No token means the safety check did not pass: show the text for the
      // presenter to review, but do not read it aloud or illustrate it.
      const mediaToken = res.mediaToken;

      // Async TTS narration guarded by seq + mutedRef + AbortSignal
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
            // Re-check live mute state right before playback!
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
          .catch(() => {
            // Aborted or failed cleanly
          });
      }

      // Async Nano Banana 3 transparent centerpiece guarded by seq + AbortSignal
      if (mediaToken) void fetchWorldSprite(res.blueprint, mediaToken, signal)
        .then((sp) => {
          if (seq !== requestSeqRef.current) return;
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
            // Persist generated centerpiece into the active keepsake chapter
            setChapters((prev) =>
              prev.map((ch) =>
                ch.id === chapterId
                  ? { ...ch, heroSpriteDataUrl: sp.dataUrl }
                  : ch,
              ),
            );
            // Re-capture full-sky WebGL snapshot after sprite fades in
            window.setTimeout(() => {
              if (seq !== requestSeqRef.current) return;
              saveSnapshot();
            }, 900);
          }
        })
        .catch(() => {
          // Aborted or failed cleanly
        });

      // Capture full-sky 3D snapshot once pigment bloom finishes sweeping
      snapshotTimerRef.current = window.setTimeout(() => {
        if (seq !== requestSeqRef.current) return;
        setPhase("alive");
        snapshotTimerRef.current = null;
        saveSnapshot();
      }, 2400);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (err instanceof DOMException && err.name === "AbortError") return;

      setPhase(blueprint ? "alive" : "idle");
      // The previous world stays on stage, so its art and its own audit stay too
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

  const handleReplay = () => {
    if (!blueprint) return;
    setMuted(false);
    mutedRef.current = false;
    const spoken = `${blueprint.storyBeat.narration} ${blueprint.storyBeat.wonderQuestion}`;
    void playNarration(
      lastAudio.base64,
      lastAudio.mimeType,
      spoken,
      false,
      setSpeaking,
    );
  };

  const handleNewWorld = () => {
    cancelPendingAsync();
    stopNarration();
    setSpeaking(false);
    setBusy(false);
    setBlueprint(null);
    setInteractionId(null);
    setHeroSpriteDataUrl(null);
    setGuardrails(null);
    setPhase("idle");
    setErrorBanner(null);
    setProjectionMode(false);
  };

  // Projection hides the audit badge, so confirm before putting an unverified
  // world in front of a room.
  const handleProject = () => {
    if (
      guardrails?.status !== "verified" &&
      !window.confirm(
        "This world has not passed every check. Have you read it through, and do you still want to project it?",
      )
    ) {
      return;
    }
    setProjectionMode(true);
  };

  const phaseLabel =
    phase === "wireframe"
      ? "Weaving magical wireframe..."
      : phase === "blooming"
        ? "Painting luminous story world..."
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
                onClick={() => setDrawerOpen(true)}
                title="Inspect live fail-closed Gemini Decision 2 audit"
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
              onClick={() => setDrawerOpen(true)}
            >
              <BookOpen size={15} />
              <span>
                Presenter Notes
                {chapters.length > 0 ? ` (${chapters.length})` : ""}
              </span>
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

      {!blueprint && phase === "idle" && !projectionMode && (
        <div className="hero-welcome">
          <div className="welcome-emblem-wrap">
            <img
              src="/brand/wow-hero-lockup.jpg"
              alt="World of Wonder"
              className="welcome-emblem"
            />
          </div>
          <div className="welcome-badge">
            <Sparkles size={14} /> Presenter Studio · Adults 18+ only ·
            Gemini Helium · Decision 2 · Flash TTS
          </div>
          <h2>Build a living story world in real time.</h2>
          <p>
            For adult parents, teachers, librarians, and presenters: turn any
            question, &ldquo;what-if,&rdquo; or real-world specimen into an
            expanding wireframe that blooms into a projected 3D storybook scene
            and printable STEAM packet.
          </p>
        </div>
      )}

      {blueprint && (
        <StoryOverlay
          blueprint={blueprint}
          busy={busy}
          muted={muted}
          speaking={speaking}
          projectionMode={projectionMode}
          onToggleMute={handleToggleMute}
          onReplayNarration={handleReplay}
          onMutate={(chip) =>
            handleSpark({ prompt: chip, sparkKind: "mutation" })
          }
        />
      )}

      {!projectionMode && (
        <SparkBar
          busy={busy}
          hasWorld={Boolean(blueprint)}
          audiencePreset={audiencePreset}
          onAudiencePresetChange={setAudiencePreset}
          sparks={sparks}
          onSparkSubmit={handleSpark}
        />
      )}

      <GrownUpDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        blueprint={blueprint}
        guardrails={guardrails}
        modelsUsed={modelsUsed}
        timingsMs={timingsMs}
        chapters={chapters}
      />
    </div>
  );
}

export default App;
