import {
  BookOpen,
  CheckCircle2,
  Cpu,
  Printer,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import type {
  GuardrailAudit,
  WorldBlueprint,
} from "../../shared/worldSchema";
import type { KeepsakeChapter } from "../lib/keepsake";
import { openPrintableKeepsake } from "../lib/keepsake";

interface GrownUpDrawerProps {
  open: boolean;
  onClose: () => void;
  blueprint: WorldBlueprint | null;
  guardrails: GuardrailAudit | null;
  modelsUsed: string[];
  timingsMs: {
    worldMs: number;
    guardrailMs: number;
    spriteMs: number | null;
    ttsMs: number | null;
    totalMs: number;
  } | null;
  chapters: KeepsakeChapter[];
}

export function GrownUpDrawer({
  open,
  onClose,
  blueprint,
  guardrails,
  modelsUsed,
  timingsMs,
  chapters,
}: GrownUpDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="grownup-drawer"
        onClick={(e) => e.stopPropagation()}
        aria-label="Grown-Up Corner"
      >
        <div className="drawer-header">
          <div>
            <span className="drawer-eyebrow">Parent & Educator Companion</span>
            <h3>Grown-Up Corner</h3>
          </div>
          <button
            type="button"
            className="icon-btn-subtle"
            onClick={onClose}
            aria-label="Close Grown-Up Corner"
          >
            <X size={18} />
          </button>
        </div>

        {!blueprint ? (
          <div className="drawer-empty">
            <BookOpen size={28} />
            <p>
              Once a child sparks a world, explicit STEAM concepts, a 5-minute
              safe offline hands-on activity, and live Gemini Decision 2 safety
              & epistemic checks appear quietly here—keeping the story spell
              unbroken.
            </p>
          </div>
        ) : (
          <div className="drawer-body">
            <section className="drawer-section">
              <h4>STEAM Seeds Surfaced</h4>
              <div className="tag-cloud">
                {blueprint.grownUpNotes.steamConcepts.map((c) => (
                  <span key={c} className="steam-tag">
                    {c}
                  </span>
                ))}
              </div>
              <p className="epistemic-note">
                <strong>Epistemic Note:</strong>{" "}
                {blueprint.grownUpNotes.epistemicNote}
              </p>
            </section>

            <section className="drawer-section activity-box">
              <h4>
                Try Offline: {blueprint.grownUpNotes.offlineActivityTitle}
              </h4>
              <p className="materials-line">
                <strong>Safe Everyday Materials:</strong>{" "}
                {blueprint.grownUpNotes.offlineMaterials.join(", ")}
              </p>
              <ol className="activity-steps">
                {blueprint.grownUpNotes.offlineSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </section>

            {guardrails && (
              <section className="drawer-section audit-box">
                <div className="audit-header">
                  <ShieldCheck size={16} />
                  <h4>Live Gemini Decision Gate</h4>
                  <span className="model-pill">{guardrails.model}</span>
                </div>
                <ul className="audit-list">
                  {guardrails.checks.map((chk) => (
                    <li key={chk.id}>
                      {chk.passed ? (
                        <CheckCircle2 size={15} className="pass-icon" />
                      ) : (
                        <XCircle size={15} className="fail-icon" />
                      )}
                      <span className="chk-label">{chk.label}</span>
                      <span className="chk-meta">
                        {chk.rawVerdict} · {chk.latencyMs}ms
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="drawer-section telemetry-box">
              <div className="audit-header">
                <Cpu size={15} />
                <h4>Runtime Gemini API Pipeline</h4>
              </div>
              <div className="tag-cloud">
                {modelsUsed.map((m) => (
                  <span key={m} className="model-pill">
                    {m}
                  </span>
                ))}
              </div>
              {timingsMs && (
                <p className="timings-line">
                  World: {timingsMs.worldMs}ms · Decision Gate:{" "}
                  {timingsMs.guardrailMs}ms
                  {timingsMs.spriteMs ? ` · Sprite: ${timingsMs.spriteMs}ms` : ""}
                  {timingsMs.ttsMs ? ` · TTS: ${timingsMs.ttsMs}ms` : ""}
                </p>
              )}
            </section>

            <button
              type="button"
              className="keepsake-btn"
              onClick={() => openPrintableKeepsake(chapters)}
              disabled={chapters.length === 0}
            >
              <Printer size={16} />
              <span>
                Print Storybook Keepsake ({chapters.length}{" "}
                {chapters.length === 1 ? "chapter" : "chapters"})
              </span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
