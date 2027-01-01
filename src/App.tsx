import { useEffect, useRef, useState } from "react";
import { BookOpen, ShieldCheck, Sparkles } from "lucide-react";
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

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [sparks, setSparks] = useState<WonderSparkPreset[]>([]);
  const [phase, setPhase] = useState<StagePhase>("idle");
  const [busy, setBusy] = useState(false);
  const [bloomTrigger, setBloomTrigger] = useState(0);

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
    void fetchHealth()
      .then(setHealth)
      .catch(() => {});
    void fetchSparks()
      .then((d) => setSparks(d.sparks))
      .catch(() => {});
    return () => stopNarration();
  }, []);

  const handleSpark = async (opts: {
    prompt: string;
    sparkKind: "question" | "imagination" | "camera_discovery" | "mutation";
    imageBase64?: string;
    imageMimeType?: string;
  }) => {
    setErrorBanner(null);
    setBusy(true);
    setPhase("wireframe");
    setBloomTrigger((n) => n + 1);
    stopNarration();
    playWireframeChime(muted);

    try {
      // Progressive flow: return WorldBlueprint + Gemini Decision 2 audit fast
      // so the wireframe -> painted bloom begins immediately while TTS & sprite stream in.
      const res = await generateWorld({
        prompt: opts.prompt,
        sparkKind: opts.sparkKind,
        imageBase64: opts.imageBase64,
        imageMimeType: opts.imageMimeType,
        previousInteractionId: interactionId || undefined,
        previousBlueprint:
          opts.sparkKind === "mutation" && blueprint ? blueprint : undefined,
        wantSprite: false,
        wantNarration: false,
      });

      setBlueprint(res.blueprint);
      setInteractionId(res.interactionId);
      setGuardrails(res.guardrails);
      setHeroSpriteDataUrl(null);
      setLastAudio({ base64: null, mimeType: null });
      setModelsUsed(res.modelsUsed);
      setTimingsMs(res.timingsMs);

      // Sweep pigment bloom across wireframe into painted storybook world right away!
      setPhase("blooming");
      updateAmbientSoundscape(
        res.blueprint.skyMood,
        res.blueprint.weather,
        !muted,
      );

      const spoken = `${res.blueprint.storyBeat.narration} ${res.blueprint.storyBeat.wonderQuestion}`;
      const activeId = res.interactionId;

      // Kick off Gemini 3.8 Flash TTS narration + Nano Banana 3 transparent sprite in parallel
      if (!muted) {
        void fetchWorldNarration(res.blueprint).then((tts) => {
          if (tts.modelUsed) {
            setModelsUsed((prev) =>
              prev.includes(tts.modelUsed!) ? prev : [...prev, tts.modelUsed!],
            );
          }
          if (tts.latencyMs) {
            setTimingsMs((prev) => (prev ? { ...prev, ttsMs: tts.latencyMs } : prev));
          }
          setLastAudio({ base64: tts.audioBase64, mimeType: tts.mimeType });
          void playNarration(
            tts.audioBase64,
            tts.mimeType,
            spoken,
            false,
            setSpeaking,
          );
        });
      }

      void fetchWorldSprite(res.blueprint).then((sp) => {
        if (sp.modelUsed) {
          setModelsUsed((prev) =>
            prev.includes(sp.modelUsed!) ? prev : [...prev, sp.modelUsed!],
          );
        }
        if (sp.latencyMs) {
          setTimingsMs((prev) => (prev ? { ...prev, spriteMs: sp.latencyMs } : prev));
        }
        if (sp.dataUrl) {
          setHeroSpriteDataUrl(sp.dataUrl);
        }
      });

      // Capture a keepsake snapshot right after the bloom wave finishes sweeping
      window.setTimeout(() => {
        setPhase("alive");
        const snap = stageRef.current?.captureSnapshot() || null;
        setChapters((prev) => [
          ...prev,
          {
            id: activeId || `ch_${Date.now()}`,
            createdAt: new Date().toISOString(),
            blueprint: res.blueprint,
            stageSnapshotDataUrl: snap,
            heroSpriteDataUrl: null,
          },
        ]);
      }, 2400);
    } catch (err) {
      setPhase(blueprint ? "alive" : "idle");
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Something interrupted the story weave — please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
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
    const spoken = `${blueprint.storyBeat.narration} ${blueprint.storyBeat.wonderQuestion}`;
    void playNarration(
      lastAudio.base64,
      lastAudio.mimeType,
      spoken,
      false,
      setSpeaking,
    );
    if (muted) setMuted(false);
  };

  const handleNewWorld = () => {
    stopNarration();
    setBlueprint(null);
    setInteractionId(null);
    setHeroSpriteDataUrl(null);
    setPhase("idle");
    setErrorBanner(null);
  };

  const phaseLabel =
    phase === "wireframe"
      ? "Weaving magical wireframe..."
      : phase === "blooming"
        ? "Painting storybook world..."
        : phase === "alive"
          ? "World alive · Steer it anytime"
          : "Ready for a spark of wonder";

  return (
    <div className="app-shell">
      <WonderStage
        ref={stageRef}
        blueprint={blueprint}
        phase={phase}
        heroSpriteDataUrl={heroSpriteDataUrl}
        bloomTrigger={bloomTrigger}
        speaking={speaking}
      />

      <header className="top-hud">
        <div className="brand-lockup" onClick={handleNewWorld} role="button" tabIndex={0}>
          <span className="brand-mark">
            <img src="/brand/wow-emblem-512.png" alt="World of Wonder emblem" />
          </span>
          <div>
            <h1>World of Wonder</h1>
            <span className="brand-sub">{phaseLabel}</span>
          </div>
        </div>

        <div className="top-actions">
          {guardrails && (
            <button
              type="button"
              className="hud-pill hud-pill-safe"
              onClick={() => setDrawerOpen(true)}
              title="Inspect live Gemini Decision 2 checks"
            >
              <ShieldCheck size={15} />
              <span>
                {guardrails.allPassed ? "Wonder Verified" : "Review Notes"}
              </span>
            </button>
          )}

          <button
            type="button"
            className="hud-pill"
            onClick={() => setDrawerOpen(true)}
          >
            <BookOpen size={15} />
            <span>
              Grown-Up Corner
              {chapters.length > 0 ? ` (${chapters.length})` : ""}
            </span>
          </button>
        </div>
      </header>

      {health && !health.gemini.configured && (
        <div className="setup-warning">
          <strong>GEMINI_API_KEY not set yet:</strong> Follow{" "}
          <code>GOOGLE_SETUP_GUIDE.md</code> and add your key to{" "}
          <code>.env</code>, then restart the server to conjure live Gemini
          worlds.
        </div>
      )}

      {errorBanner && <div className="error-toast">{errorBanner}</div>}

      {!blueprint && phase === "idle" && (
        <div className="hero-welcome">
          <div className="welcome-emblem-wrap">
            <img
              src="/brand/wow-hero-lockup.jpg"
              alt="World of Wonder"
              className="welcome-emblem"
            />
          </div>
          <div className="welcome-badge">
            <Sparkles size={14} /> Powered by Gemini Helium · Decision 2 · Nano
            Banana 3
          </div>
          <h2>What are you wondering about right now?</h2>
          <p>
            Ask a question, share a wild &ldquo;what if,&rdquo; or hold up
            something you found. Watch a glowing wireframe bloom into your own
            living storybook world.
          </p>
        </div>
      )}

      {blueprint && (
        <StoryOverlay
          blueprint={blueprint}
          busy={busy}
          muted={muted}
          speaking={speaking}
          onToggleMute={handleToggleMute}
          onReplayNarration={handleReplay}
          onMutate={(chip) =>
            handleSpark({ prompt: chip, sparkKind: "mutation" })
          }
        />
      )}

      <SparkBar
        busy={busy}
        hasWorld={Boolean(blueprint)}
        sparks={sparks}
        onSparkSubmit={handleSpark}
      />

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
