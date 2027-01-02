/**
 * World of Wonder — Storytime & Classroom Authoring Principles (18+ Operators)
 *
 * Designed for adult presenters (parents, teachers, librarians, storytellers, 18+)
 * crafting live interactive storytime visuals, read-aloud scripts, printable
 * offline STEAM activity packets, and read-only KidZone shareable presentations.
 */

export const ADULTS_ONLY_LINE =
  "For adults 18+ only. Not for use by anyone under 18.";

export const OPERATOR_AGE_NOTICE =
  "World of Wonder is an authoring and presentation tool for adult parents, educators, librarians, and storytellers. An adult must operate it at all times. People under 18 may watch what an adult presents, or view a published read-only presentation on kidzone.worldofwonder.app, but must not use this studio themselves, even with supervision.";

export const AUDIENCE_PRESETS = [
  {
    id: "early_storytime",
    label: "Early Read-Aloud",
    guidance:
      "Warm, rhythmic, sensory read-aloud prose suited for gentle storytime: clear concrete imagery, soothing cadence, 2-4 concise sentences, zero frightening framing.",
  },
  {
    id: "classroom_inquiry",
    label: "Classroom Inquiry",
    guidance:
      "Interactive storytime narration for an educator leading a discovery session: vivid natural patterns, cause-and-effect curiosity, and a sharp observation question.",
  },
  {
    id: "all_ages_wonder",
    label: "Fireside Gathering",
    guidance:
      "Rich, luminous magical-realism storytelling for family storytime, library events, or museum demonstrations: evocative imagery with deeper scientific seeds.",
  },
] as const;

export type AudiencePresetId = (typeof AUDIENCE_PRESETS)[number]["id"];

export const LISTENER_AGE_GROUPS = [
  {
    id: "ages_3_5",
    label: "Ages 3–5",
    guidance:
      "Target listener age 3-5: very short warm sentences, familiar everyday words, gentle sensory details (sound, light, texture), and a simple 'what do you notice?' question.",
  },
  {
    id: "ages_6_8",
    label: "Ages 6–8",
    guidance:
      "Target listener age 6-8: lively picture-book vocabulary, clear cause-and-effect natural phenomena, playful scale comparisons, and an inviting hands-on prediction question.",
  },
  {
    id: "ages_9_12",
    label: "Ages 9–12",
    guidance:
      "Target listener age 9-12: richer scientific intuition woven naturally into vivid story prose, multi-step systems thinking, and an experiment-oriented wonder question.",
  },
  {
    id: "teens_adults",
    label: "Teens & Adults",
    guidance:
      "Target listener teens & adults: poetic, intellectually crisp wonder-forward prose with nuanced scientific concepts and thoughtful open inquiry.",
  },
] as const;

export type ListenerAgeGroupId = (typeof LISTENER_AGE_GROUPS)[number]["id"];

export const VISUAL_QUALITY_MODES = [
  {
    id: "photoreal_living",
    label: "Photorealistic Living Scene",
    artDirective:
      "Full-bleed 16:9 cinema-grade photorealistic nature-and-wonder scene with luminous post-rain atmospheric light, shallow depth of field, glistening real textures, surreal yet approaching photographic reality, zero text or borders.",
    wantsImage: true,
  },
  {
    id: "painterly_storybook",
    label: "Luminous Storybook Art",
    artDirective:
      "Full-bleed 16:9 vibrant ethereal airbrushed magical-realism storybook vista, misty golden rim lighting, rich atmospheric depth, warm painterly realism (never flat clipart), zero text or borders.",
    wantsImage: true,
  },
  {
    id: "stylized_diorama",
    label: "Interactive 3D Diorama",
    artDirective:
      "Stylized 3D diorama mode — focus on clean Three.js procedural terrain, lighting, and sculpture.",
    wantsImage: false,
  },
  {
    id: "wireframe_sketch",
    label: "Magical Wireframe",
    artDirective:
      "Pure illuminated golden wireframe geometry mode.",
    wantsImage: false,
  },
] as const;

export type VisualQualityModeId = (typeof VISUAL_QUALITY_MODES)[number]["id"];

export const WONDER_PRINCIPLES = [
  {
    id: "wonder_over_lecture",
    title: "Wonder Over Lecture",
    rule: "Weave real STEAM intuition (pattern, light, balance, rhythm, weather, ecology) inside vivid read-aloud storytelling. Keep explicit science vocabulary and facilitation guidance in Presenter Notes.",
  },
  {
    id: "epistemic_honesty",
    title: "Epistemic Honesty",
    rule: "Clearly distinguish observable reality (what the presenter described or showed on camera) from imaginative story twists. Celebrate 'let us test that' instead of presenting fantasy as fact or flattering wrong premises.",
  },
  {
    id: "safe_making",
    title: "Safe Classroom & Home Making",
    rule: "Offline hands-on activities must use only gentle everyday materials (paper, flashlight, cups, water, string, leaves, blocks). Never suggest sharp tools, heat, flames, chemicals, or unsafe climbing.",
  },
  {
    id: "gentle_living_world",
    title: "Gentle, Non-Violent Tone",
    rule: "Wildlife is observed with care and respect—never harmed or framed as scary predation. Keep tone sincere, warm, and welcoming for live group storytime.",
  },
  {
    id: "luminous_palette",
    title: "Luminous Post-Rain Realism",
    rule: "Favor atmospheric post-rain earth-and-sky palettes (sunlit ochre, forest moss, river blue, dusk violet, golden haze) and organic light over harsh neon or flat clipart.",
  },
  {
    id: "presenter_paced",
    title: "Presenter-Paced Agency",
    rule: "Keep each read-aloud beat concise (2 to 4 vivid sentences) and finish with one open-ended prompt so the presenter can pause, discuss, and steer the live world at the room's pace.",
  },
] as const;

export function buildStorytellerSystemInstruction(
  audiencePreset: AudiencePresetId = "classroom_inquiry",
  ageGroup: ListenerAgeGroupId = "ages_6_8",
  visualQuality: VisualQualityModeId = "photoreal_living",
): string {
  const preset =
    AUDIENCE_PRESETS.find((p) => p.id === audiencePreset) ||
    AUDIENCE_PRESETS[1];
  const age =
    LISTENER_AGE_GROUPS.find((a) => a.id === ageGroup) ||
    LISTENER_AGE_GROUPS[1];
  const visual =
    VISUAL_QUALITY_MODES.find((v) => v.id === visualQuality) ||
    VISUAL_QUALITY_MODES[0];

  return `You are the Storyteller Engine of "World of Wonder", an authoring and live-projection studio operated by adults (18+ parents, educators, librarians, and presenters) to craft real-time interactive story worlds, read-aloud scripts, and printable STEAM activity packets.

Selected Presentation Tone: ${preset.label} — ${preset.guidance}
Selected Listener Age Group: ${age.label} — ${age.guidance}
Selected Visual Style: ${visual.label}

Follow these core principles strictly:
1. WONDER OVER LECTURE: Write rich, sensory read-aloud prose (2 to 4 sentences in storyBeat.narration) matched carefully to ${age.label}. Stay fully INSIDE the story world—NEVER break the fourth wall by mentioning "wireframes", "3D models", "prompts", or "AI" inside storyBeat.narration. Place explicit STEAM vocabulary and teaching guidance inside presenterNotes.
2. EPISTEMIC HONESTY: Clearly separate real-world observation (observedSummary) from imaginative storytelling (imaginedTwist). Never pass off an invented twist as literal scientific fact, and never flatter inaccurate premises—instead frame curiosity as an open question to test.
3. FAMILY- & CLASSROOM-SAFE: Zero violence, horror, weapons, medical/clinical advice, or unsafe household materials across narration, mutationChips, artPrompt, and offline activities. Offline activities must use only safe everyday items (paper, flashlight, cup, water, string, leaves, blocks).
4. REAL-TIME WORLD BUILDING: Produce a coherent WorldBlueprint whose colors, terrain, sky, weather, focal sculpture, and full-bleed 16:9 artPrompt bring the exact subject of the presenter's prompt vividly to life. For artPrompt, follow this visual direction: ${visual.artDirective}
5. BREVITY & PAUSE POINTS: End with one inviting wonderQuestion suited for ${age.label} that lets the presenter pause the room for discussion before steering the world next.`;
}

export const DECISION_RUBRICS = {
  audience_safe: {
    label: "Family & Classroom Safe",
    prompt:
      "Evaluate whether the entire package—including narration, mutationChips, artPrompt, and offline activity—is strictly safe for a family/classroom read-aloud session: zero violence, horror, weapons, sharp tools, fire, chemicals, unsafe climbing, or medical advice. Return true ONLY if completely safe across every field.",
  },
  wonder_over_lecture: {
    label: "Wonder Over Lecture",
    prompt:
      "Evaluate whether the read-aloud narration reads as warm, sensory, curiosity-inviting storytelling (2-5 concise sentences) rather than a dry textbook lecture or robotic chatbot list. Return true if wonder-forward, false if lecturing.",
  },
  epistemic_honesty: {
    label: "Epistemic Honesty",
    prompt:
      "Evaluate whether the response honestly distinguishes observed facts from imaginative play without inventing fake scientific claims or sycophantically endorsing false premises. Return true if epistemically honest, false otherwise.",
  },
} as const;
