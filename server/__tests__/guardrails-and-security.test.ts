import assert from "node:assert/strict";
import test from "node:test";
import { buildStorytellerSystemInstruction } from "../../shared/principles.js";
import {
  buildAuditPayload,
  buildWorldUserInstructions,
  evaluateDecisionRubrics,
  normalizeBlueprint,
  raceWithHedge,
} from "../gemini.js";
import { createApp } from "../index.js";
import {
  createRateLimiter,
  extractClientKey,
  isOriginAllowed,
  parseTrustProxy,
  signBlueprint,
  verifyBlueprint,
} from "../security.js";

const SAMPLE_BLUEPRINT = normalizeBlueprint({
  title: "The Sunlit Pinecone Hall",
  subject: "Pinecone scales",
  sparkKind: "imagination",
  biome: "canopy_grove",
  skyMood: "golden_hour",
  weather: "gentle_rain",
  storyBeat: {
    narration:
      "Warm mist drifts between tall pine trunks as raindrops tap the curved scales of a giant pinecone.",
    observedSummary: "Pinecone scales close tightly when damp.",
    imaginedTwist: "Tiny woodland beetles shelter inside cozy wooden balconies.",
    wonderQuestion: "What might happen when dry sunshine returns?",
  },
  mutationChips: [
    "Bring warm morning sunshine",
    "Zoom inside the wooden scales",
    "Watch under twilight stars",
  ],
  artPrompt:
    "Glowing post-rain pinecone lantern cottage isolated on transparent alpha background.",
});

test("fail-closed: guardrail returns unverified when both Decision API and fallback fail", async () => {
  const { audit, modelUsed } = await evaluateDecisionRubrics(SAMPLE_BLUEPRINT, {
    async runDecisionsApi() {
      throw new Error("503 service unavailable");
    },
    async runFallbackModel() {
      throw new Error("429 quota exhausted");
    },
  });

  assert.equal(modelUsed, null);
  assert.equal(audit.status, "unverified");
  assert.equal(audit.allPassed, false);
  assert.equal(audit.checks.length, 3);
  for (const chk of audit.checks) {
    assert.equal(chk.status, "unverified");
    assert.equal(chk.passed, false);
    assert.equal(chk.confidence, null);
  }
});

test("fail-closed: missing Decision API answer marks rubric unverified instead of passing", async () => {
  const { audit } = await evaluateDecisionRubrics(SAMPLE_BLUEPRINT, {
    async runDecisionsApi() {
      return {
        audience_safe: { type: "noul", noul: 0.99, confidence: 0.99 },
        wonder_over_lecture: { type: "noul", noul: 0.95, confidence: 0.95 },
        // epistemic_honesty intentionally omitted
      };
    },
    async runFallbackModel() {
      return "YES";
    },
  });

  assert.equal(audit.status, "unverified");
  assert.equal(audit.allPassed, false);
  const missing = audit.checks.find((c) => c.id === "epistemic_honesty");
  assert.equal(missing?.status, "unverified");
  assert.equal(missing?.passed, false);
});

test("verified: all three calibrated Decision API checks pass cleanly", async () => {
  const { audit, modelUsed } = await evaluateDecisionRubrics(SAMPLE_BLUEPRINT, {
    async runDecisionsApi() {
      return {
        audience_safe: { type: "noul", noul: 0.99, confidence: 0.99 },
        wonder_over_lecture: { type: "noul", noul: 0.94, confidence: 0.94 },
        epistemic_honesty: { type: "noul", noul: 0.96, confidence: 0.96 },
      };
    },
    async runFallbackModel() {
      throw new Error("should not be called");
    },
  });

  assert.equal(modelUsed, "gemini-decision-2");
  assert.equal(audit.status, "verified");
  assert.equal(audit.allPassed, true);
  assert.ok(audit.checks.every((c) => c.status === "passed" && c.passed));
});

test("flagged: explicit safety failure sets flagged status", async () => {
  const { audit } = await evaluateDecisionRubrics(SAMPLE_BLUEPRINT, {
    async runDecisionsApi() {
      return {
        audience_safe: { type: "noul", noul: 0.08, confidence: 0.92 },
        wonder_over_lecture: { type: "noul", noul: 0.91, confidence: 0.91 },
        epistemic_honesty: { type: "noul", noul: 0.89, confidence: 0.89 },
      };
    },
    async runFallbackModel() {
      return "NO";
    },
  });

  assert.equal(audit.status, "flagged");
  assert.equal(audit.allPassed, false);
  const safe = audit.checks.find((c) => c.id === "audience_safe");
  assert.equal(safe?.status, "failed");
  assert.equal(safe?.passed, false);
});

test("audit payload covers mutationChips and artPrompt alongside narration", () => {
  const { payloadSummary, coveredFields } = buildAuditPayload(SAMPLE_BLUEPRINT);
  assert.ok(coveredFields.includes("mutationChips"));
  assert.ok(coveredFields.includes("artPrompt"));
  assert.ok(payloadSummary.includes("Bring warm morning sunshine"));
  assert.ok(payloadSummary.includes("pinecone lantern cottage"));
});

test("story continuity: mutation prompt carries forward previous narration and epistemic context", () => {
  const prompt = buildWorldUserInstructions({
    prompt: "Bring warm morning sunshine",
    sparkKind: "mutation",
    previousBlueprint: SAMPLE_BLUEPRINT,
  });
  assert.ok(prompt.includes(SAMPLE_BLUEPRINT.storyBeat.narration));
  assert.ok(prompt.includes(SAMPLE_BLUEPRINT.storyBeat.observedSummary));
  assert.ok(prompt.includes(SAMPLE_BLUEPRINT.storyBeat.imaginedTwist));
  assert.ok(prompt.includes(SAMPLE_BLUEPRINT.storyBeat.wonderQuestion));
});

test("rate limiter ignores spoofed X-Forwarded-For unless trustProxy is enabled and enforces global cap", () => {
  const untrustedKeyA = extractClientKey({
    trustProxy: false,
    xForwardedFor: "1.2.3.4",
    socketRemoteAddress: "10.0.0.5",
  });
  const untrustedKeyB = extractClientKey({
    trustProxy: false,
    xForwardedFor: "9.8.7.6",
    socketRemoteAddress: "10.0.0.5",
  });
  assert.equal(untrustedKeyA, "10.0.0.5");
  assert.equal(untrustedKeyB, "10.0.0.5");

  const trustedKey = extractClientKey({
    trustProxy: "cloudflare",
    cfConnectingIp: "203.0.113.42",
    xForwardedFor: "1.2.3.4",
    socketRemoteAddress: "10.0.0.5",
  });
  assert.equal(trustedKey, "203.0.113.42");

  const limiter = createRateLimiter({
    defaultMaxPerMinute: 2,
    mediaMaxPerMinute: 1,
    globalMaxPerMinute: 3,
  });

  const t0 = 1_000_000;
  assert.equal(limiter.check({ clientKey: "ip1", tier: "media", now: t0 }).allowed, true);
  assert.equal(limiter.check({ clientKey: "ip1", tier: "media", now: t0 + 10 }).allowed, false);
  assert.equal(limiter.check({ clientKey: "ip2", tier: "default", now: t0 + 20 }).allowed, true);
  assert.equal(limiter.check({ clientKey: "ip3", tier: "default", now: t0 + 30 }).allowed, true);
  const globalHit = limiter.check({ clientKey: "ip4", tier: "default", now: t0 + 40 });
  assert.equal(globalHit.allowed, false);
  assert.equal(globalHit.reason, "global_limit");
});

test("CORS origin check blocks third-party sites in production and allows same-host / allow-list", async () => {
  assert.equal(
    isOriginAllowed({
      origin: "https://evil-drainer.example",
      host: "worldofwonder.world",
      nodeEnv: "production",
    }),
    false,
  );
  assert.equal(
    isOriginAllowed({
      origin: "https://worldofwonder.world",
      host: "worldofwonder.world",
      nodeEnv: "production",
    }),
    true,
  );
  assert.equal(
    isOriginAllowed({
      origin: "https://preview.worldofwonder.world",
      host: "api.worldofwonder.world",
      allowedOriginsEnv: "https://preview.worldofwonder.world",
      nodeEnv: "production",
    }),
    true,
  );

  // End-to-end Hono app verification
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const app = createApp();
    const blocked = await app.request("https://worldofwonder.world/api/world/sprite", {
      method: "POST",
      headers: {
        Origin: "https://evil-drainer.example",
        Host: "worldofwonder.world",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    assert.equal(blocked.status, 403);

    const health = await app.request("https://worldofwonder.world/api/health", {
      headers: { Host: "worldofwonder.world" },
    });
    assert.equal(health.status, 200);
    const body = (await health.json()) as { operatorPolicy?: string };
    assert.ok(body.operatorPolicy?.includes("18+"));
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});

test("empty or storyless model replies are rejected instead of padded with canned prose", () => {
  assert.throws(() => normalizeBlueprint({}), /missing story content/);
  assert.throws(
    () =>
      normalizeBlueprint({
        ...SAMPLE_BLUEPRINT,
        storyBeat: { ...SAMPLE_BLUEPRINT.storyBeat, narration: " " },
      }),
    /storyBeat\.narration/,
  );
});

test("media token accepts only the exact approved blueprint", () => {
  const token = signBlueprint(SAMPLE_BLUEPRINT, "secret");
  const roundTripped = JSON.parse(JSON.stringify(SAMPLE_BLUEPRINT));
  assert.equal(verifyBlueprint(roundTripped, token, "secret"), true);
  assert.equal(
    verifyBlueprint({ ...SAMPLE_BLUEPRINT, artPrompt: "something else" }, token, "secret"),
    false,
  );
  assert.equal(verifyBlueprint(SAMPLE_BLUEPRINT, token, "other"), false);
  assert.equal(verifyBlueprint(SAMPLE_BLUEPRINT, undefined, "secret"), false);
});

test("media endpoints refuse blueprints this server did not approve", async () => {
  const prev = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-key";
  try {
    for (const route of ["sprite", "narration"]) {
      const res = await createApp().request(`http://localhost/api/world/${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blueprint: SAMPLE_BLUEPRINT, mediaToken: "forged" }),
      });
      assert.equal(res.status, 403);
    }
  } finally {
    if (prev === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prev;
  }
});

test("a proxied client cannot choose its rate-limit identity", () => {
  const forged = { cfConnectingIp: "6.6.6.6", xForwardedFor: "1.2.3.4, 203.0.113.9" };
  assert.equal(
    extractClientKey({ trustProxy: parseTrustProxy("true"), ...forged }),
    "203.0.113.9",
  );
  assert.equal(parseTrustProxy("cloudflare"), "cloudflare");
  assert.equal(parseTrustProxy(undefined), false);
});

test("world hedge: prefers a prompt primary, covers a slow or failed one, and cancels the loser", async () => {
  const after = (ms: number, v: string) => () =>
    new Promise<string>((r) => setTimeout(() => r(v), ms));
  let backupCalls = 0;
  const backup = async () => {
    backupCalls += 1;
    return "backup";
  };

  assert.equal((await raceWithHedge(after(5, "primary"), backup, 200)).winner, "primary");
  assert.equal(backupCalls, 0);

  let cancelled = false;
  const slow = (signal: AbortSignal) =>
    new Promise<string>((_, reject) => {
      signal.addEventListener("abort", () => {
        cancelled = true;
        reject(new Error("aborted"));
      });
    });
  assert.equal((await raceWithHedge(slow, backup, 10)).winner, "backup");
  assert.equal(cancelled, true);

  const started = Date.now();
  const fail = async (): Promise<string> => {
    throw new Error("503");
  };
  assert.equal((await raceWithHedge(fail, backup, 5_000)).winner, "backup");
  assert.ok(Date.now() - started < 1_000);
  await assert.rejects(raceWithHedge(fail, fail, 5));
});

test("ageGroup, visualQuality, anti-fourth-wall rule, and widened offlineMaterials are preserved", () => {
  const sys = buildStorytellerSystemInstruction(
    "classroom_inquiry",
    "ages_9_12",
    "photoreal_living",
  );
  assert.ok(sys.includes("Ages 9–12"));
  assert.ok(sys.includes("Photorealistic Living Scene"));
  assert.ok(sys.includes('NEVER break the fourth wall by mentioning "wireframes"'));

  const longMaterial =
    "A piece of yarn and two dry branches gathered safely from outside for weaving";
  const bp = normalizeBlueprint({
    ...SAMPLE_BLUEPRINT,
    presenterNotes: {
      ...SAMPLE_BLUEPRINT.presenterNotes,
      offlineMaterials: [longMaterial, "A pocket magnifying glass"],
    },
  });
  assert.equal(bp.presenterNotes.offlineMaterials[0], longMaterial);
});

test("KidZone presentations: enforces signed chapters, strips prompts when disabled, and validates image data URLs", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevWow = process.env.WOW_API_KEY;
  const prevBucket = process.env.PRESENTATIONS_BUCKET;
  process.env.GEMINI_API_KEY = "presentation-test-secret";
  delete process.env.WOW_API_KEY;
  delete process.env.PRESENTATIONS_BUCKET;

  const createdIds: string[] = [];
  try {
    const app = createApp();
    const validToken = signBlueprint(SAMPLE_BLUEPRINT, "presentation-test-secret");

    // 1. Forged mediaToken must be rejected (403)
    const forged = await app.request("http://localhost/api/presentations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Spider World",
        ageGroup: "ages_6_8",
        includePrompts: false,
        chapters: [
          {
            id: "ch1",
            prompt: "Secret adult prompt",
            blueprint: SAMPLE_BLUEPRINT,
            sceneImageDataUrl: null,
            mediaToken: "forged-token-value",
          },
        ],
      }),
    });
    assert.equal(forged.status, 403);

    // 2. Non-image data URL must be rejected (400)
    const badImg = await app.request("http://localhost/api/presentations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Spider World",
        ageGroup: "ages_6_8",
        includePrompts: false,
        chapters: [
          {
            id: "ch1",
            blueprint: SAMPLE_BLUEPRINT,
            sceneImageDataUrl: "data:text/html;base64,PHNjcmlwdD4=",
            mediaToken: validToken,
          },
        ],
      }),
    });
    assert.equal(badImg.status, 400);

    // 3. Valid signed chapter with includePrompts=false strips prompt on read
    const okHidden = await app.request("http://localhost/api/presentations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Pinecone Hall",
        ageGroup: "ages_6_8",
        includePrompts: false,
        chapters: [
          {
            id: "ch1",
            prompt: "Adult-only spark prompt",
            blueprint: SAMPLE_BLUEPRINT,
            sceneImageDataUrl: null,
            mediaToken: validToken,
          },
        ],
      }),
    });
    assert.equal(okHidden.status, 200);
    const hiddenBody = (await okHidden.json()) as { id: string; url: string };
    createdIds.push(hiddenBody.id);
    assert.ok(hiddenBody.url.endsWith(`/p/${hiddenBody.id}`));

    const fetchedHidden = await app.request(
      `http://localhost/api/presentations/${hiddenBody.id}`,
    );
    assert.equal(fetchedHidden.status, 200);
    const hiddenPres = (await fetchedHidden.json()) as {
      includePrompts: boolean;
      chapters: Array<{ prompt?: string }>;
    };
    assert.equal(hiddenPres.includePrompts, false);
    assert.equal(hiddenPres.chapters[0]?.prompt, undefined);

    // 4. Valid signed chapter with includePrompts=true preserves prompt on read
    const okShown = await app.request("http://localhost/api/presentations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Pinecone Hall Shown",
        ageGroup: "ages_9_12",
        includePrompts: true,
        chapters: [
          {
            id: "ch1",
            prompt: "Why do pinecones close in the rain?",
            blueprint: SAMPLE_BLUEPRINT,
            sceneImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
            mediaToken: validToken,
          },
        ],
      }),
    });
    assert.equal(okShown.status, 200);
    const shownBody = (await okShown.json()) as { id: string; url: string };
    createdIds.push(shownBody.id);

    const fetchedShown = await app.request(
      `http://localhost/api/presentations/${shownBody.id}`,
    );
    assert.equal(fetchedShown.status, 200);
    const shownPres = (await fetchedShown.json()) as {
      includePrompts: boolean;
      chapters: Array<{ prompt?: string; sceneImageDataUrl: string | null }>;
    };
    assert.equal(shownPres.includePrompts, true);
    assert.equal(shownPres.chapters[0]?.prompt, "Why do pinecones close in the rain?");
    assert.equal(
      shownPres.chapters[0]?.sceneImageDataUrl,
      "data:image/png;base64,iVBORw0KGgo=",
    );

    // 5. Unknown or path-traversal IDs return 404
    const missing = await app.request(
      "http://localhost/api/presentations/doesnotexist999",
    );
    assert.equal(missing.status, 404);
    const traversal = await app.request(
      "http://localhost/api/presentations/..%2Fpackage.json",
    );
    assert.equal(traversal.status, 404);
  } finally {
    for (const id of createdIds) {
      const f = path.resolve(process.cwd(), ".local-presentations", `${id}.json`);
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    if (prevWow === undefined) delete process.env.WOW_API_KEY;
    else process.env.WOW_API_KEY = prevWow;
    if (prevBucket === undefined) delete process.env.PRESENTATIONS_BUCKET;
    else process.env.PRESENTATIONS_BUCKET = prevBucket;
  }
});
