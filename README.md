<p align="center">
  <img src="public/brand/wow-hero-lockup.jpg" alt="World of Wonder — Living Storybook Worlds Powered by Gemini" width="840" />
</p>

# World of Wonder

**For adults 18+ only.** **An authoring and presentation studio where adult parents, educators, librarians, and presenters turn any question, "what-if," or real-world specimen into an expanding magical wireframe that blooms into a projected 3D storybook world and printable STEAM packet in real time.**

Built newly for **Build the future with the Gemini API (New Year Virtual Hackathon, Dec 31, 2026 – Jan 10, 2027)**.

> **Adults only (18+):** World of Wonder is for use by adults aged 18 or over, and is not for use by anyone under 18. An adult must operate it at all times: people under 18 may watch what an adult presents, but must not use the studio themselves, even with supervision. The app asks for an 18+ confirmation before the studio opens. Anyone hosting or promoting it should keep this restriction and should not market it to minors.

## Why World of Wonder?

Preparing engaging, epistemically honest storytimes and classroom science demonstrations usually means choosing between static slides or generic chatboxes. **World of Wonder** gives adult presenters a real-time 3D visual & narrative studio that:

1. **Awakens as an expanding golden wireframe** (<300ms perceived latency) the moment a presenter enters a question, dictates a prompt, or captures a real-world specimen on camera.
2. **Blooms into a luminous post-rain 3D storybook world** via custom Three.js GLSL shaders (3D Sky Dome with radiant golden sun & misty post-rain rainbow, analytical hill shading, flowing river channel, and biome foliage).
3. **Separates observed reality from imaginative play** in every read-aloud beat, with full multi-chapter narrative continuity when evolving a world live (`Make it rain`, `Zoom inside`, `Shift to starlight`).
4. **Runs a fail-closed real-time Guardrail Audit** using **Gemini Decision 2** (3 calibrated `noul` rubrics across narration, steering chips, art prompts, and offline activities)—clearly displaying **Verified**, **Checks Unavailable**, or **Flagged**. Output is refused if safety fails after a rewrite; an unchecked story is shown to the presenter as text only, with no art or automatic narration, and projecting it asks for confirmation.
5. **Projects cleanly & exports offline packets:** One-click **Project Stage** hides all studio controls for classroom/living-room projection, while **Presenter Notes** collects STEAM seeds, a safe 5-minute offline hands-on activity, and a **Printable Storytime Packet (PDF)** with full-sky 3D snapshots and optional `Nano Banana 3` illustrations.

## Gemini API Runtime Pipeline

All Gemini API calls run strictly server-side using `@google/genai` (`^3.12.0`); API keys are never exposed in client code.

| Role | Gemini Model | Notes |
| --- | --- | --- |
| Multimodal World Blueprint & Storyteller | `gemini-helium` (fallback `gemini-3.5-flash-lite` starts after 4s, an error, or an incomplete reply; first valid story wins) | Structured JSON world geometry, palette, sky/weather, story beat with narrative continuity, steering chips, and Presenter STEAM guide |
| Fail-Closed Safety & Epistemic Gate | `gemini-decision-2` (`v1beta` Decisions API, fallback `gemini-3.5-flash-lite`) | Single-pass calibrated `noul` probabilities auditing the story, steering chips, art prompt, and presenter notes; if the safety check does not pass, no art or narration is generated |
| Transparent Storybook Centerpiece | `gemini-nano-banana-3` | Optional Tier 1 paid model streamed asynchronously; fails soft to procedural 3D sculpture on free tier |
| Expressive Read-Aloud Narration | `gemini-3.8-flash-tts` (`v1beta`) | Studio `audio/wav` narration streamed asynchronously with browser speech fallback |
| Presenter Voice Dictation | `gemini-transcribe-1` | Turns short presenter voice clips into story prompts |

## Local Development

1. Follow [`GOOGLE_SETUP_GUIDE.md`](GOOGLE_SETUP_GUIDE.md) to configure your Gemini API key.
2. Configure `.env`:
   ```bash
   cp .env.example .env
   # add GEMINI_API_KEY=...
   ```
3. Install, test, and run:
   ```bash
   npm ci
   npm test
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:8795`

## Production Container

```bash
docker build -t world-of-wonder .
docker run -p 8795:8795 --env-file .env world-of-wonder
```
