import { RotateCcw, Sparkles, Volume2, VolumeX } from "lucide-react";
import type { WorldBlueprint } from "../../shared/worldSchema";

interface StoryOverlayProps {
  blueprint: WorldBlueprint;
  busy: boolean;
  muted: boolean;
  speaking: boolean;
  onToggleMute: () => void;
  onReplayNarration: () => void;
  onMutate: (chipText: string) => void;
}

export function StoryOverlay({
  blueprint,
  busy,
  muted,
  speaking,
  onToggleMute,
  onReplayNarration,
  onMutate,
}: StoryOverlayProps) {
  return (
    <aside className="story-card">
      <div className="story-card-header">
        <div>
          <span className="story-subject-tag">
            {blueprint.subject} · {blueprint.biome.replace("_", " ")}
          </span>
          <h2 className="story-title">{blueprint.title}</h2>
        </div>
        <div className="story-audio-controls">
          <button
            type="button"
            className="icon-btn-warm"
            onClick={onReplayNarration}
            title="Hear story again"
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            className={`icon-btn-warm ${speaking ? "is-speaking" : ""}`}
            onClick={onToggleMute}
            title={muted ? "Unmute narration & ambient sound" : "Mute sound"}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </div>

      <p className="story-narration">{blueprint.storyBeat.narration}</p>

      <div className="epistemic-pills">
        <div className="epistemic-pill observed">
          <strong>Noticed:</strong> {blueprint.storyBeat.observedSummary}
        </div>
        <div className="epistemic-pill imagined">
          <strong>Imagined:</strong> {blueprint.storyBeat.imaginedTwist}
        </div>
      </div>

      <p className="story-question">{blueprint.storyBeat.wonderQuestion}</p>

      <div className="mutation-row">
        {blueprint.mutationChips.map((chip) => (
          <button
            key={chip}
            type="button"
            className="mutation-chip"
            disabled={busy}
            onClick={() => onMutate(chip)}
          >
            <Sparkles size={13} />
            <span>{chip}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}
