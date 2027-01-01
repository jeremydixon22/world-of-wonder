# Google AI Studio & Gemini API Setup Guide (World of Wonder)

Follow these steps while the app is being built so your Gemini API key, Tier 1 features (`gemini-nano-banana-3`, higher `gemini-live-1` quotas, Paid Services data terms), and isolated hackathon project are ready to plug straight into `.env`.

> All details below are verified against the official **Build the future with the Gemini API** Builder Guide (checked Dec 28, 2026).

---

## Step 1 — Create an Isolated Hackathon Google Cloud Project

Per the Builder Guide, **separate your hackathon project** from any existing Antigravity or production workspace so rate limits never collide (rate limits are enforced per Google Cloud project, not per API key):

1. Open [Google AI Studio](https://aistudio.google.com/) signed in with your **personal Gmail primary Google AI Pro account** (Workspace/Education/Business/family accounts are ineligible for monthly Pro API credits).
2. Open **Projects / API Keys** and create a brand-new Google Cloud project named something like `world-of-wonder-hack`.
3. Confirm the **Generative Language API (Gemini API)** is enabled on that project.

---

## Step 2 — Unlock Tier 1 + Claim Your Google AI Pro Monthly $10 API Credits

World of Wonder works on the free tier (`gemini-helium`, `gemini-decision-2`, `gemini-live-1`, `gemini-3.8-flash-tts`), **and** enabling Tier 1 unlocks:
- **`gemini-nano-banana-3`** (native transparent storybook art sprites/layers, ~$0.0336 per 1K image)
- Much higher **`gemini-live-1`** daily limits (free tier is only 20 RPD, which judges can exhaust)
- **Paid Services data terms** (prompts and child/family demo inputs are **not** used to improve Google products)

To activate Tier 1 + your Pro credits:
1. In Google AI Studio → **Billing**, link billing to your new `world-of-wonder-hack` project.
2. If your account uses **Prepay billing**, add the initial minimum Prepay deposit (**usually $5**). Moving from Free to **Tier 1** is typically instant once the card clears.
   - *Important watch-out from the Builder Guide:* keep a small positive Prepay balance (> $0). Promotional credits spend first, and all API calls pause if the paid Prepay balance hits `$0`.
   - *Note:* Google Cloud `$300` Free Trial credits do **not** apply to the Gemini API.
3. Claim your recurring **$10/month Google AI Pro Gemini API credit** inside Google AI Studio via the **Monthly Credits Claim** page (`aistudio.google.com/learn/claim-google-ai-plan-credits-in-ai-studio`). Claimed credits stack month-to-month and stay valid for 12 months.
4. Set an experimental **monthly spend cap** on the AI Studio Spend page (e.g., **$20–$25**) so there are zero billing surprises during judging week (Jan 11–18). *(Tier 1 also has a built-in $10 / 10-minute rolling runaway-spend cap.)*

---

## Step 3 — Generate a Restricted Gemini API Key & Add It to `.env`

1. Inside Google AI Studio → **API Keys**, create a new key scoped to your `world-of-wonder-hack` project.
   - Per the API key security guide, use an **AI Studio Authorization key** or a **restricted key** scoped to the Generative Language API (unrestricted standard keys may be rejected).
2. Copy `.env.example` to `.env` in `/projects/world-of-wonder`:
   ```bash
   cd /projects/world-of-wonder
   cp .env.example .env
   ```
3. Paste your key into `GEMINI_API_KEY=...` inside `.env`.
   - `.env` is in `.gitignore` and is **never** sent to the browser or committed to GitHub.
   - For browser **Live API** voice/camera sessions, the Node backend mints short-lived **Ephemeral Tokens** server-side.
   - If you prefer to test strictly on the free tier first, set `ENABLE_NANO_BANANA=false` in `.env` and the app automatically uses its rich procedural Three.js + SVG storybook layer fallback.

---

## Step 4 — Verify Live Quotas & Hackathon Paperwork

1. Visit **AI Studio → Rate Limits** (`aistudio.google.com/rate-limit`) for `world-of-wonder-hack` and confirm access to:
   - `gemini-helium`
   - `gemini-decision-2`
   - `gemini-nano-banana-3` (if Tier 1)
   - `gemini-3.8-flash-tts`
   - `gemini-live-1`
2. Review and accept the [Cerebral Valley Event Waiver](https://cerebralvalley.ai/e/gemini-new-year-hackathon/waiver) if you haven't already.
3. Optional (when ready to publish live): create a clean public GitHub repo `jeremydixon22/world-of-wonder` and point your chosen Cloudflare subdomain/domain (e.g., `worldofwonder.world`, `worldofwonder.me`, or a clean subdomain) to the container running on your origin server with Cloudflare rate-limiting in front of `/api/*`.
