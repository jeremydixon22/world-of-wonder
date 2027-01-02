import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Image as ImageIcon,
  Mic,
  MicOff,
  Pencil,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  AUDIENCE_PRESETS,
  LISTENER_AGE_GROUPS,
  VISUAL_QUALITY_MODES,
  type AudiencePresetId,
  type ListenerAgeGroupId,
  type VisualQualityModeId,
} from "../../shared/principles";
import type { WonderSparkPreset } from "../../shared/worldSchema";
import { transcribeAudio } from "../lib/api";
import { resizeImageFileToJpeg } from "../lib/imageResize";

interface SparkBarProps {
  busy: boolean;
  hasWorld: boolean;
  activePrompt: string | null;
  onClearActivePrompt: () => void;
  audiencePreset: AudiencePresetId;
  onAudiencePresetChange: (preset: AudiencePresetId) => void;
  ageGroup: ListenerAgeGroupId;
  onAgeGroupChange: (age: ListenerAgeGroupId) => void;
  visualQuality: VisualQualityModeId;
  onVisualQualityChange: (mode: VisualQualityModeId) => void;
  sparks: WonderSparkPreset[];
  onSparkSubmit: (opts: {
    prompt: string;
    sparkKind: "question" | "imagination" | "camera_discovery" | "mutation";
    imageBase64?: string;
    imageMimeType?: string;
  }) => void;
}

export function SparkBar({
  busy,
  hasWorld,
  activePrompt,
  onClearActivePrompt,
  audiencePreset,
  onAudiencePresetChange,
  ageGroup,
  onAgeGroupChange,
  visualQuality,
  onVisualQualityChange,
  sparks,
  onSparkSubmit,
}: SparkBarProps) {
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [capturedImage, setCapturedImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);

  // The story card sits above this dock, whose height changes with its contents
  useEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() =>
      root.style.setProperty("--dock-height", `${dock.offsetHeight}px`),
    );
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);

  const closeCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  const openCamera = async () => {
    setLocalError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setLocalError(
        "Camera permission wasn't granted — you can still upload any photo or pick a Story Spark!",
      );
    }
  };

  const snapFromCamera = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    const w = Math.min(video.videoWidth || 640, 896);
    const h = Math.round(
      w * ((video.videoHeight || 480) / Math.max(video.videoWidth || 640, 1)),
    );
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const base64 = dataUrl.split(",")[1];
    setCapturedImage({ base64, mimeType: "image/jpeg", previewUrl: dataUrl });
    closeCamera();
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLocalError(null);
    try {
      const resized = await resizeImageFileToJpeg(file, 1024, 0.82);
      setCapturedImage(resized);
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : "Could not prepare that image — please try another JPEG or PNG.",
      );
    }
  };

  const toggleVoice = async () => {
    setLocalError(null);
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferred = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(
        (t) => MediaRecorder.isTypeSupported(t),
      );
      const recorder = new MediaRecorder(
        stream,
        preferred ? { mimeType: preferred } : undefined,
      );
      const mimeType = recorder.mimeType || preferred || "audio/webm";
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 400) return;
        setTranscribing(true);
        try {
          const buf = await blob.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let bin = "";
          for (let i = 0; i < bytes.length; i++) {
            bin += String.fromCharCode(bytes[i]);
          }
          const base64 = btoa(bin);
          const { transcript } = await transcribeAudio(
            base64,
            mimeType.split(";")[0],
          );
          if (transcript) {
            setText(transcript);
            onSparkSubmit({
              prompt: transcript,
              sparkKind: capturedImage
                ? "camera_discovery"
                : hasWorld
                  ? "mutation"
                  : "question",
              imageBase64: capturedImage?.base64,
              imageMimeType: capturedImage?.mimeType,
            });
            setCapturedImage(null);
          }
        } catch (err) {
          setLocalError(
            err instanceof Error
              ? err.message
              : "Could not transcribe clearly — try typing or speaking again.",
          );
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setLocalError(
        "Microphone access wasn't granted — type a prompt or choose a Story Spark below.",
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned && !capturedImage) return;
    onSparkSubmit({
      prompt:
        cleaned ||
        "We brought a real-world object to storytime — weave a luminous storybook world around what we observe here.",
      sparkKind: capturedImage
        ? "camera_discovery"
        : hasWorld
          ? "mutation"
          : cleaned.toLowerCase().startsWith("what if")
            ? "imagination"
            : "question",
      imageBase64: capturedImage?.base64,
      imageMimeType: capturedImage?.mimeType,
    });
    setText("");
    setCapturedImage(null);
  };

  const handleEditActivePrompt = () => {
    if (!activePrompt) return;
    setText(activePrompt);
    inputRef.current?.focus();
  };

  return (
    <div className="spark-dock" ref={dockRef}>
      {cameraOpen && (
        <div className="camera-lens-card">
          <div className="camera-lens-header">
            <span>Presenter camera — frame a specimen or prop</span>
            <button
              type="button"
              className="icon-btn-subtle"
              onClick={closeCamera}
              aria-label="Close camera"
            >
              <X size={16} />
            </button>
          </div>
          <video ref={videoRef} playsInline muted className="camera-preview" />
          <button
            type="button"
            className="primary-pill-btn"
            onClick={snapFromCamera}
          >
            <Camera size={16} /> Capture Prop for World
          </button>
        </div>
      )}

      {capturedImage && (
        <div className="captured-chip">
          <img src={capturedImage.previewUrl} alt="Captured specimen" />
          <span>Specimen attached (resized for fast upload)</span>
          <button
            type="button"
            className="icon-btn-subtle"
            onClick={() => setCapturedImage(null)}
            aria-label="Remove image"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {activePrompt && (
        <div className="active-prompt-bar">
          <span className="active-prompt-tag">Prompt</span>
          <span className="active-prompt-text" title={activePrompt}>
            &ldquo;{activePrompt}&rdquo;
          </span>
          <button
            type="button"
            className="active-prompt-btn"
            onClick={handleEditActivePrompt}
            disabled={busy}
            title="Copy back into input to revise"
          >
            <Pencil size={12} /> Revise
          </button>
          <button
            type="button"
            className="active-prompt-btn"
            onClick={onClearActivePrompt}
            disabled={busy}
            aria-label="Dismiss active prompt banner"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {localError && <div className="inline-notice">{localError}</div>}

      <div className="presenter-selectors-row">
        <label className="selector-chip">
          <span>Age</span>
          <select
            value={ageGroup}
            onChange={(e) => onAgeGroupChange(e.target.value as ListenerAgeGroupId)}
            disabled={busy}
          >
            {LISTENER_AGE_GROUPS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>

        <label className="selector-chip">
          <span>Tone</span>
          <select
            value={audiencePreset}
            onChange={(e) =>
              onAudiencePresetChange(e.target.value as AudiencePresetId)
            }
            disabled={busy}
          >
            {AUDIENCE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>

        <label className="selector-chip">
          <span>Visuals</span>
          <select
            value={visualQuality}
            onChange={(e) =>
              onVisualQualityChange(e.target.value as VisualQualityModeId)
            }
            disabled={busy}
          >
            {VISUAL_QUALITY_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <form className="spark-input-row" onSubmit={handleSubmit}>
        <button
          type="button"
          className={`round-action-btn ${recording ? "is-recording" : ""}`}
          onClick={toggleVoice}
          disabled={busy || transcribing}
          title={recording ? "Stop voice prompt" : "Dictate presenter prompt"}
        >
          {recording ? <MicOff size={18} /> : <Mic size={18} />}
        </button>

        <button
          type="button"
          className="round-action-btn"
          onClick={cameraOpen ? closeCamera : openCamera}
          disabled={busy}
          title="Capture real-world object on camera"
        >
          <Camera size={18} />
        </button>

        <button
          type="button"
          className="round-action-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          title="Upload a photo (automatically resized)"
        >
          <ImageIcon size={18} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFilePick}
          style={{ display: "none" }}
        />

        <input
          ref={inputRef}
          type="text"
          className="spark-text-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy || transcribing}
          placeholder={
            recording
              ? "Listening to presenter... tap mic again to send"
              : transcribing
                ? "Transcribing voice prompt via Gemini..."
                : hasWorld
                  ? "Steer the live world... ('Bring gentle rain', 'Zoom inside', 'Shift to starlight')"
                  : "Enter a storytime question, 'what if' prompt, or attach a specimen photo..."
          }
        />

        <button
          type="submit"
          className="primary-pill-btn"
          disabled={busy || transcribing || (!text.trim() && !capturedImage)}
        >
          <Sparkles size={16} />
          <span>{busy ? "Weaving…" : hasWorld ? "Evolve" : "Create"}</span>
          <Send size={14} />
        </button>
      </form>

      {!hasWorld && !busy && sparks.length > 0 && (
        <div className="preset-sparks-row">
          <span className="preset-label">Presenter Sparks:</span>
          {sparks.map((s) => (
            <button
              key={s.id}
              type="button"
              className="preset-chip"
              disabled={busy}
              onClick={() =>
                onSparkSubmit({
                  prompt: s.prompt,
                  sparkKind: s.sparkKind,
                })
              }
            >
              <span className="preset-badge">{s.badge}</span>
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
