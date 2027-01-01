import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  Printer,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { OPERATOR_AGE_NOTICE } from "../../shared/principles";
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
        aria-label="Presenter & Educator Studio"
      >
        <div className="drawer-header">
          <div>
            <span className="drawer-eyebrow">
              18+ Presenter & Educator Companion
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
              Create a story world to view explicit STEAM teaching seeds, a
              5-minute safe offline classroom/home activity, live fail-closed
              Gemini Decision 2 audit checks, and your printable Storytime
              Packet.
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

            {guardrails && (
              <section className="drawer-section audit-box">
                <div className="audit-header">
                  {guardrails.status === "verified" ? (
                    <ShieldCheck size={16} className="pass-icon" />
                  ) : guardrails.status === "unverified" ? (
                    <AlertTriangle size={16} className="warn-icon" />
                  ) : (
                    <XCircle size={16} className="fail-icon" />
                  )}
                  <h4>
                    Guardrail Audit (
                    {guardrails.status === "verified"
                      ? "Verified"
                      : guardrails.status === "unverified"
                        ? "Checks Unavailable"
                        : "Flagged"}
                    )
                  </h4>
                  <span className="model-pill">
                    {guardrails.model || "unavailable"}
                  </span>
                </div>
                <ul className="audit-list">
                  {guardrails.checks.map((chk) => (
                    <li key={chk.id}>
                      {chk.status === "passed" ? (
                        <CheckCircle2 size={15} className="pass-icon" />
                      ) : chk.status === "unverified" ? (
                        <AlertTriangle size={15} className="warn-icon" />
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
                <p className="coverage-line">
                  Audited fields: {guardrails.coveredFields.join(", ")}
                </p>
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
                Print Storytime Packet ({chapters.length}{" "}
                {chapters.length === 1 ? "chapter" : "chapters"})
              </span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
