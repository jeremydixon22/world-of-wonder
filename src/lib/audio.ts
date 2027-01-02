import type { SkyMood, WeatherKind } from "../../shared/worldSchema";

let currentAudioEl: HTMLAudioElement | null = null;
let currentAudioUrl: string | null = null;
let ambientCtx: AudioContext | null = null;
let ambientGain: GainNode | null = null;
let ambientOscs: OscillatorNode[] = [];

export function stopNarration(): void {
  if (currentAudioEl) {
    // Detach first: clearing src fires "error", which would otherwise start the
    // browser-voice fallback for the very story we are stopping.
    currentAudioEl.onended = null;
    currentAudioEl.onerror = null;
    currentAudioEl.pause();
    currentAudioEl.removeAttribute("src");
    currentAudioEl = null;
  }
  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Wraps raw PCM16 mono 24kHz audio in a WAV header if Gemini TTS returns audio/L16 or audio/pcm.
 */
function pcm16ToWavBlob(base64: string, sampleRate = 24000): Blob {
  const binary = atob(base64);
  const pcmLen = binary.length;
  const buffer = new ArrayBuffer(44 + pcmLen);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + pcmLen, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, pcmLen, true);

  const bytes = new Uint8Array(buffer, 44);
  for (let i = 0; i < pcmLen; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([buffer], { type: "audio/wav" });
}

export async function playNarration(
  audioBase64: string | null,
  mimeType: string | null,
  fallbackText: string,
  muted: boolean,
  onSpeakingChange?: (speaking: boolean) => void,
): Promise<void> {
  stopNarration();
  if (muted) {
    onSpeakingChange?.(false);
    return;
  }

  if (audioBase64) {
    let audio: HTMLAudioElement | null = null;
    try {
      let url: string;
      const lowerMime = (mimeType || "audio/wav").toLowerCase();
      if (lowerMime.includes("pcm") || lowerMime.includes("l16")) {
        const rateMatch = lowerMime.match(/rate=(\d+)/);
        const rate = rateMatch ? Number(rateMatch[1]) : 24000;
        const blob = pcm16ToWavBlob(audioBase64, rate);
        url = URL.createObjectURL(blob);
        currentAudioUrl = url;
      } else {
        url = `data:${mimeType || "audio/wav"};base64,${audioBase64}`;
      }

      audio = new Audio(url);
      currentAudioEl = audio;
      onSpeakingChange?.(true);
      audio.onended = () => {
        onSpeakingChange?.(false);
        stopNarration();
      };
      audio.onerror = () => {
        stopNarration();
        onSpeakingChange?.(false);
        speakWithBrowserFallback(fallbackText, onSpeakingChange);
      };
      await audio.play();
      return;
    } catch {
      // Stopped or replaced while loading: stay quiet
      if (audio && currentAudioEl !== audio) return;
      // Otherwise fall back smoothly to Web Speech API
    }
  }

  speakWithBrowserFallback(fallbackText, onSpeakingChange);
}

function speakWithBrowserFallback(
  text: string,
  onSpeakingChange?: (speaking: boolean) => void,
): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onSpeakingChange?.(false);
    return;
  }
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 0.94;
  utter.pitch = 1.04;
  utter.onstart = () => onSpeakingChange?.(true);
  utter.onend = () => onSpeakingChange?.(false);
  utter.onerror = () => onSpeakingChange?.(false);
  window.speechSynthesis.speak(utter);
}

/**
 * Gentle, zero-asset procedural Web Audio ambient chord pad tailored to the world mood.
 */
export function updateAmbientSoundscape(
  skyMood: SkyMood,
  _weather: WeatherKind,
  enabled: boolean,
): void {
  if (!enabled) {
    if (ambientGain && ambientCtx) {
      ambientGain.gain.setTargetAtTime(0, ambientCtx.currentTime, 0.25);
    }
    return;
  }

  try {
    if (!ambientCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      ambientCtx = new Ctx();
      ambientGain = ambientCtx.createGain();
      ambientGain.gain.value = 0.0;
      const filter = ambientCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 520;
      ambientGain.connect(filter);
      filter.connect(ambientCtx.destination);
    }
    if (ambientCtx.state === "suspended") {
      void ambientCtx.resume();
    }

    // Clear old oscillators smoothly
    for (const osc of ambientOscs) {
      try {
        osc.stop();
      } catch {
        // ignore
      }
    }
    ambientOscs = [];

    const chords: Record<SkyMood, number[]> = {
      dawn: [220, 277.18, 329.63],
      sunlit: [261.63, 329.63, 392.0],
      golden_hour: [196.0, 246.94, 293.66],
      twilight: [174.61, 220.0, 261.63],
      rain_mist: [164.81, 196.0, 246.94],
      starlight: [146.83, 220.0, 277.18],
    };

    const freqs = chords[skyMood] || chords.golden_hour;
    for (const f of freqs) {
      const osc = ambientCtx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f;
      osc.connect(ambientGain!);
      osc.start();
      ambientOscs.push(osc);
    }

    ambientGain!.gain.setTargetAtTime(0.022, ambientCtx.currentTime, 0.8);
  } catch {
    // Ignore autoplay restrictions before user gesture
  }
}

export function playWireframeChime(muted: boolean): void {
  if (muted) return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = ambientCtx || new Ctx();
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.045, now + i * 0.08 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.65);
    });
  } catch {
    // ignore
  }
}
