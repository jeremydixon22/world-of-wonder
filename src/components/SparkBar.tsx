import { useRef, useState } from "react";
import {
  Camera,
  Image as ImageIcon,
  Mic,
  MicOff,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import type { WonderSparkPreset } from "../../shared/worldSchema";
import { transcribeAudio } from "../lib/api";

interface SparkBarProps {
  busy: boolean;
  hasWorld: boolean;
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
        "Camera permission wasn't granted — you can still upload any photo or tap a Wonder Spark!",
      );
    }
  };

  const snapFromCamera = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    const w = Math.min(video.videoWidth || 640, 768);
    const h = Math.round(w * ((video.videoHeight || 480) / (video.videoWidth || 640)));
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

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const [meta, base64] = result.split(",");
      const mimeMatch = meta.match(/data:(.*?);base64/);
      if (base64) {
        setCapturedImage({
          base64,
          mimeType: mimeMatch?.[1] || file.type || "image/jpeg",
          previewUrl: result,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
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
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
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
              : "Could not hear that clearly — try typing or speaking again.",
          );
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setLocalError("Microphone access wasn't granted — type a question or tap a Spark below!");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned && !capturedImage) return;
    onSparkSubmit({
      prompt:
        cleaned ||
        "Look at what I found! Build a gentle storybook world around this discovery.",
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

  return (
    <div className="spark-dock">
      {cameraOpen && (
        <div className="camera-lens-card">
          <div className="camera-lens-header">
            <span>Hold something curious up to the lens</span>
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
            <Camera size={16} /> Capture for World
          </button>
        </div>
      )}

      {capturedImage && (
        <div className="captured-chip">
          <img src={capturedImage.previewUrl} alt="Captured discovery" />
          <span>Discovery attached — ask or tap Spark!</span>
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

      {localError && <div className="inline-notice">{localError}</div>}

      <form className="spark-input-row" onSubmit={handleSubmit}>
        <button
          type="button"
          className={`round-action-btn ${recording ? "is-recording" : ""}`}
          onClick={toggleVoice}
          disabled={busy || transcribing}
          title={recording ? "Stop listening" : "Speak a question or idea"}
        >
          {recording ? <MicOff size={18} /> : <Mic size={18} />}
        </button>

        <button
          type="button"
          className="round-action-btn"
          onClick={cameraOpen ? closeCamera : openCamera}
          disabled={busy}
          title="Show something on camera"
        >
          <Camera size={18} />
        </button>

        <button
          type="button"
          className="round-action-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          title="Upload a photo of a discovery"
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
          type="text"
          className="spark-text-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy || transcribing}
          placeholder={
            recording
              ? "Listening... tap mic again when done"
              : transcribing
                ? "Turning your voice into a spark..."
                : hasWorld
                  ? "Steer the world... ('Make it snow', 'Zoom inside', 'What if...')"
                  : "Ask a question, imagine a 'what if', or show something real..."
          }
        />

        <button
          type="submit"
          className="primary-pill-btn"
          disabled={busy || transcribing || (!text.trim() && !capturedImage)}
        >
          <Sparkles size={16} />
          <span>{hasWorld ? "Evolve" : "Spark"}</span>
          <Send size={14} />
        </button>
      </form>

      {!hasWorld && sparks.length > 0 && (
        <div className="preset-sparks-row">
          <span className="preset-label">Try a Wonder Spark:</span>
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
