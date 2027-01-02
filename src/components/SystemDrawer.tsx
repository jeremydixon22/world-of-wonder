import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Image as ImageIcon,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import type { GuardrailAudit } from "../../shared/worldSchema";

interface SystemDrawerProps {
  open: boolean;
  onClose: () => void;
  guardrails: GuardrailAudit | null;
  modelsUsed: string[];
  timingsMs: {
    worldMs: number;
    guardrailMs: number;
    spriteMs: number | null;
    ttsMs: number | null;
    totalMs: number;
  } | null;
  sceneSkippedReason: string | null;
}

export function SystemDrawer({
  open,
  onClose,
  guardrails,
  modelsUsed,
  timingsMs,
  sceneSkippedReason,
}: SystemDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="grownup-drawer"
        onClick={(e) => e.stopPropagation()}
        aria-label="System & Audit Inspector"
      >
        <div className="drawer-header">
          <div>
            <span className="drawer-eyebrow">Diagnostics &amp; Verification</span>
            <h3>System &amp; Audit View</h3>
          </div>
          <button
            type="button"
            className="icon-btn-subtle"
            onClick={onClose}
            aria-label="Close System View"
          >
            <X size={18} />
          </button>
        </div>

        {!guardrails ? (
          <div className="drawer-empty">
            <Cpu size={28} />
            <p>
              Generate a story world to inspect live Gemini Decision 2 safety &amp;
              epistemic checks, active models, and pipeline timings here.
            </p>
          </div>
        ) : (
          <div className="drawer-body">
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
                  {timingsMs.spriteMs ? ` · Scene Art: ${timingsMs.spriteMs}ms` : ""}
                  {timingsMs.ttsMs ? ` · TTS: ${timingsMs.ttsMs}ms` : ""}
                </p>
              )}
            </section>

            <section className="drawer-section">
              <div className="audit-header">
                <ImageIcon size={15} />
                <h4>Progressive Scene Rendering</h4>
              </div>
              <p className="epistemic-note" style={{ marginTop: 0 }}>
                {sceneSkippedReason === "tier1_required" ? (
                  <>
                    <strong>Stage 2 (Interactive 3D Diorama) active:</strong>{" "}
                    Full-bleed Stage 3 high-detail scenes via{" "}
                    <code>gemini-nano-banana-3</code> require Tier 1 billing on
                    your Gemini API project (current project returned Free Tier{" "}
                    <code>limit: 0</code>). Once Tier 1 is linked, Stage 3
                    scenes render automatically over the 3D stepping stone.
                  </>
                ) : sceneSkippedReason === "diorama_mode" ? (
                  "Visual quality is set to 3D Diorama / Wireframe mode; Stage 3 image generation skipped by choice."
                ) : sceneSkippedReason ? (
                  `Stage 3 scene generation was skipped (${sceneSkippedReason}); showing Stage 2 interactive 3D diorama.`
                ) : (
                  "3-stage pipeline active: Wireframe → 3D Diorama stepping stone → High-detail living scene."
                )}
              </p>
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
