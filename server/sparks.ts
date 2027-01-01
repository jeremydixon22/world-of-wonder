import type { WonderSparkPreset } from "../shared/worldSchema.js";

/**
 * Instant one-click Wonder Sparks so children (and asynchronous judges on
 * desktops without a camera or microphone) can experience the full
 * wireframe -> texture bloom -> narrated story loop in seconds.
 */
export const WONDER_SPARK_PRESETS: WonderSparkPreset[] = [
  {
    id: "pinecone-castle",
    badge: "Imagination",
    label: "What if pinecones were tiny castles for beetles?",
    sparkKind: "imagination",
    prompt:
      "What if pinecones were tiny wooden castles where little beetles keep warm when it rains?",
  },
  {
    id: "giant-shadows",
    badge: "Question",
    label: "Why do shadows grow giant before dinner?",
    sparkKind: "question",
    prompt:
      "Why does my shadow look tiny at lunch and then stretch as tall as a tree right before dinner?",
  },
  {
    id: "river-stones",
    badge: "Discovery",
    label: "I found a smooth striped stone by the water!",
    sparkKind: "camera_discovery",
    prompt:
      "Look at this smooth, round, striped stone I found by the stream — how did it get so smooth without anyone sanding it?",
    sampleImageCaption: "Smooth river-worn pebble with ochre and slate bands",
  },
  {
    id: "cloud-ships",
    badge: "Wonder",
    label: "How do heavy rainclouds float in the sky?",
    sparkKind: "question",
    prompt:
      "If clouds hold so much heavy rain, why don't they fall right down onto the hills?",
  },
];
