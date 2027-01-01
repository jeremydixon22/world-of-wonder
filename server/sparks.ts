import type { WonderSparkPreset } from "../shared/worldSchema.js";

/**
 * Curated presenter Story Sparks so educators, parents, librarians, and
 * asynchronous judges can launch a complete wireframe -> painted world ->
 * read-aloud story session with one click (even without a camera or mic).
 */
export const WONDER_SPARK_PRESETS: WonderSparkPreset[] = [
  {
    id: "pinecone-castle",
    badge: "Imagination",
    label: "What if pinecones were tiny castles for beetles?",
    sparkKind: "imagination",
    prompt:
      "What if pinecones were tiny wooden castles where little beetles keep dry when forest rain begins?",
  },
  {
    id: "giant-shadows",
    badge: "Light & Time",
    label: "Why do shadows grow giant before sunset?",
    sparkKind: "question",
    prompt:
      "Why does a tree's shadow look short at noon and then stretch giant across the meadow before sunset?",
  },
  {
    id: "river-stones",
    badge: "Geology",
    label: "How do streams polish rough rocks smooth?",
    sparkKind: "camera_discovery",
    prompt:
      "We brought a smooth, round, striped stone from a creek bed — how did moving water shape it so smoothly without any tools?",
    sampleImageCaption: "Smooth river-worn pebble with ochre and slate bands",
  },
  {
    id: "cloud-ships",
    badge: "Weather",
    label: "How do heavy rainclouds float in the sky?",
    sparkKind: "question",
    prompt:
      "If storm clouds hold tons of rain, why do they stay floating high above the hills until the droplets fall?",
  },
];
