<p align="center">
  <img src="public/brand/wow-hero-lockup.jpg" alt="World of Wonder — Living Storybook Worlds Powered by Gemini" width="840" />
</p>

# World of Wonder

**For adults 18+ only.** **An authoring and presentation studio where adult parents, educators, librarians, and presenters turn any question, "what-if," or real-world specimen into an expanding magical wireframe that blooms into a projected 3D storybook world and printable STEAM packet in real time.**

Built newly for **Build the future with the Gemini API (New Year Virtual Hackathon, Dec 31, 2026 – Jan 10, 2027)**.

> **Adults only (18+):** World of Wonder Studio (`worldofwonder.app`) is for use by adults aged 18 or over, and is not for use by anyone under 18. An adult must operate it at all times: people under 18 may watch what an adult presents, or view a published read-only presentation on **`kidzone.worldofwonder.app`** (which has zero AI studio controls and zero Gemini API access), but must not use the studio themselves, even with supervision. The studio asks for an 18+ confirmation before opening because Google's Gemini API Terms of Service prohibit direct use by individuals under 18. Anyone hosting or promoting it should keep this restriction and should not market the studio to minors.

## Why World of Wonder?

Preparing engaging, epistemically honest storytimes and classroom science demonstrations usually means choosing between static slides or generic chatboxes. **World of Wonder** gives adult presenters a real-time progressive visual & narrative studio that:

1. **Awakens as an expanding golden wireframe (Stage 1)** (<300ms perceived latency) with a live **Weaving Progress Card** and retained prompt bar the moment a presenter enters a question, dictates a prompt, or captures a real-world specimen on camera.
2. **Steps progressively into richer visuals (Stages 2 & 3):** Smoothly transforms from the illuminated wireframe into a custom Three.js GLSL **Interactive 3D Diorama** (3D Sky Dome with radiant sun & misty post-rain rainbow, analytical hill shading, flowing river, multi-cluster foliage, and animated focal sculptures) and—when using a Tier 1+ Gemini API project in **Photorealistic Living Scene** or **Luminous Storybook Art** mode—layers in a full-bleed 16:9 parallax `gemini-nano-banana-3` scene. Presenters can choose their **Age Group** (`Ages 3–5`, `Ages 6–8`, `Ages 9–12`, `Teens & Adults`), **Tone**, and **Visual Style**.
3. **Separates observed reality from imaginative play** in every read-aloud beat, with full multi-chapter narrative continuity when evolving a world live (`Make it rain`, `Zoom inside`, `Shift to starlight`) and persistent local **Creation History** with per-item delete.
4. **Runs a fail-closed real-time Guardrail Audit** using **Gemini Decision 2** (3 calibrated `noul` rubrics across narration, steering chips, art prompts, and offline activities)—clearly displaying **Verified**, **Checks Unavailable**, or **Flagged** and surfacing full model timings, audited fields, and pipeline diagnostics in a dedicated **System & Audit View** (kept separate from Presenter Notes). Output is refused if safety fails after a rewrite; an unchecked story is shown to the presenter as text only, with no art or automatic narration, and projecting it asks for confirmation.
5. **Projects cleanly, exports PDFs, & publishes isolated KidZone links:** One-click **Project Stage** hides all studio controls for classroom/living-room projection. **Presenter Notes** collects STEAM seeds, a safe 5-minute offline hands-on activity, a **Printable Storytime Packet (PDF)** (with optional prompt inclusion), and **Create KidZone Presentation Link**—publishing a read-only page at `kidzone.worldofwonder.app/p/<id>` so children can enjoy finished stories in a separate viewer with zero Gemini API access.
6. **Keeps KidZone to checked content:** the server only publishes story text and pictures it signed itself. Titles come from the story, presenter prompts are never published, and a story without a generated picture is drawn live in 3D. Each page has a private removal code, kept in this device's Creation History, so the presenter can take it down.
7. **Locks a browser to KidZone:** Presenter Notes has a PIN lock. A locked browser is sent to KidZone whenever it opens the studio, and the server refuses its AI, publishing and removal requests. `/unlock` takes the PIN. The lock covers one browser profile only: another browser, a private window, or cleared site data gets round it, so pair it with the device's own parental controls.

## Gemini API Runtime Pipeline

All Gemini API calls run strictly server-side using `@google/genai` (`^3.12.0`); API keys are never exposed in client code, and the read-only KidZone viewer never calls any Gemini endpoint.

| Role | Gemini Model | Notes |
| --- | --- | --- |
| Multimodal World Blueprint & Storyteller | `gemini-helium` (fallback `gemini-3.5-flash-lite` starts after 4s, an error, or an incomplete reply; first valid story wins) | Structured JSON world geometry, palette, sky/weather, age-calibrated story beat with narrative continuity, steering chips, and Presenter STEAM guide |
| Fail-Closed Safety & Epistemic Gate | `gemini-decision-2` (`v1beta` Decisions API, fallback `gemini-3.5-flash-lite`) | Single-pass calibrated `noul` probabilities auditing the story, steering chips, art prompt, and presenter notes; if the safety check does not pass, no art, narration, or KidZone link is allowed |
| Full-Bleed Living Storybook Scene (Stage 3) | `gemini-nano-banana-3` | Optional Tier 1 paid model streamed asynchronously at 16:9 over the 3D stepping stone; fails soft to Stage 2 interactive 3D diorama on free tier |
| Expressive Read-Aloud Narration | `gemini-3.8-flash-tts` (`v1beta`) | Clean studio `audio/wav` narration streamed asynchronously with browser speech fallback |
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
