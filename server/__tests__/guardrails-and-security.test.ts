import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import { buildStorytellerSystemInstruction } from "../../shared/principles.js";
import { StoredPresentationSchema } from "../../shared/worldSchema.js";
import { toPublicPresentation } from "../presentations.js";
import { MAX_SCENE_IMAGE_CHARS, toCompactSceneImage } from "../sceneImage.js";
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
  signSceneImage,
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

async function withPresentationEnv(
  run: (app: ReturnType<typeof createApp>) => Promise<void>,
) {
  const saved = Object.fromEntries(
    ["GEMINI_API_KEY", "WOW_API_KEY", "PRESENTATIONS_BUCKET", "KIDZONE_ORIGIN"].map(
      (k) => [k, process.env[k]],
    ),
  );
  for (const k of Object.keys(saved)) delete process.env[k];
  process.env.GEMINI_API_KEY = TEST_SECRET;
  try {
    await run(createApp());
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

const TEST_SECRET = "presentation-test-secret";
const PNG = "data:image/png;base64,iVBORw0KGgo=";

let callers = 0;

/** Each call comes from a new address, so the general rate limit stays out of it. */
function send(
  app: ReturnType<typeof createApp>,
  method: string,
  url: string,
  body: unknown,
  cookie?: string,
) {
  return app.request(
    `http://localhost${url}`,
    {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(body),
    },
    { incoming: { socket: { remoteAddress: `caller-${callers++}` } } },
  );
}

test("KidZone publishes only signed stories and pictures, and can take pages down", async () => {
  await withPresentationEnv(async (app) => {
    const mediaToken = signBlueprint(SAMPLE_BLUEPRINT, TEST_SECRET);
    const imageToken = signSceneImage(PNG, SAMPLE_BLUEPRINT, TEST_SECRET);
    const chapter = {
      id: "ch1",
      blueprint: SAMPLE_BLUEPRINT,
      mediaToken,
      sceneImageDataUrl: PNG as string | null,
      imageToken: imageToken as string | null,
    };
    const publish = (over: object, extra: object = {}) =>
      send(app, "POST", "/api/presentations", {
        ageGroup: "ages_6_8",
        chapters: [{ ...chapter, ...over }],
        ...extra,
      });

    assert.equal((await publish({ mediaToken: "forged-token-value" })).status, 403);
    assert.equal((await publish({ imageToken: null })).status, 403);
    assert.equal((await publish({ imageToken: mediaToken })).status, 403);
    assert.equal(
      (await publish({ sceneImageDataUrl: "data:image/png;base64,AAAA" })).status,
      403,
    );
    assert.equal(
      (await publish({ sceneImageDataUrl: "data:text/html;base64,PHM+" })).status,
      400,
    );
    // A picture signed for one story cannot be attached to another
    const other = { ...SAMPLE_BLUEPRINT, title: "Another Story" };
    assert.equal(
      (
        await publish({
          blueprint: other,
          mediaToken: signBlueprint(other, TEST_SECRET),
        })
      ).status,
      403,
    );

    const ok = await publish(
      { prompt: "unchecked prompt", id: "unchecked id" },
      { title: "Unchecked title", includePrompts: true },
    );
    assert.equal(ok.status, 200);
    const page = (await ok.json()) as { id: string; url: string; deleteCode: string };
    assert.ok(page.url.endsWith(`/p/${page.id}`));
    const url = `/api/presentations/${page.id}`;
    try {
      const shown = await app.request(`http://localhost${url}`);
      const text = await shown.text();
      const body = JSON.parse(text);
      assert.equal(body.title, SAMPLE_BLUEPRINT.title);
      assert.equal(body.chapters[0].sceneImageDataUrl, PNG);
      assert.ok(!/unchecked|deleteCode/i.test(text));

      assert.equal((await send(app, "DELETE", url, { deleteCode: "wrong" })).status, 403);
      assert.equal((await app.request(`http://localhost${url}`)).status, 200);
    } finally {
      const gone = await send(app, "DELETE", url, { deleteCode: page.deleteCode });
      assert.equal(gone.status, 200);
    }
    assert.equal((await app.request(`http://localhost${url}`)).status, 404);

    for (const id of ["doesnotexist999", "..%2Fpackage.json"]) {
      const res = await app.request(`http://localhost/api/presentations/${id}`);
      assert.equal(res.status, 404);
    }
  });
});

test("KidZone pages from before verification show only their signed story", () => {
  const legacy = StoredPresentationSchema.parse({
    id: "abcdef0123456789",
    title: "Unchecked title",
    includePrompts: true,
    ageGroup: "ages_6_8",
    createdAt: "2027-01-02T00:00:00.000Z",
    chapters: [
      {
        id: "c",
        prompt: "Unchecked prompt",
        blueprint: SAMPLE_BLUEPRINT,
        sceneImageDataUrl: PNG,
      },
    ],
  });
  const shown = toPublicPresentation(legacy);
  assert.equal(shown.title, SAMPLE_BLUEPRINT.title);
  assert.equal(shown.chapters[0].sceneImageDataUrl, null);
  assert.ok(!JSON.stringify(shown).includes("Unchecked"));
});

test("device lock: blocks AI and publishing until the right PIN, and limits guesses", async () => {
  await withPresentationEnv(async (app) => {
    const status = async (cookie?: string) =>
      (await (
        await app.request("http://localhost/api/device-lock", {
          headers: cookie ? { Cookie: cookie } : {},
        })
      ).json()) as { locked: boolean };
    const lock = async (pin: string) => {
      const res = await send(app, "POST", "/api/device-lock", { pin });
      return { res, cookie: res.headers.get("set-cookie")?.split(";")[0] };
    };

    assert.equal((await status()).locked, false);
    assert.equal((await lock("1234")).res.status, 400);

    const { res, cookie } = await lock("246810");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("set-cookie") || "", /HttpOnly/i);
    assert.ok(!cookie?.includes("246810"));
    assert.equal((await status(cookie)).locked, true);

    for (const [method, url] of [
      ["POST", "/api/world/generate"],
      ["POST", "/api/world/sprite"],
      ["POST", "/api/world/narration"],
      ["POST", "/api/transcribe"],
      ["POST", "/api/presentations"],
      ["DELETE", "/api/presentations/abcdef0123456789"],
      ["POST", "/api/device-lock"],
    ]) {
      const blocked = await send(app, method, url, { pin: "111111" }, cookie);
      assert.equal(blocked.status, 423, `${method} ${url}`);
    }

    const unlock = (pin: string, c = cookie) =>
      send(app, "POST", "/api/device-lock/unlock", { pin }, c);
    assert.equal((await unlock("000000")).status, 403);
    const opened = await unlock("246810");
    assert.equal(opened.status, 200);
    assert.match(opened.headers.get("set-cookie") || "", /Max-Age=0/i);

    // Five tries per lock, after which even the right PIN has to wait
    const second = (await lock("135790")).cookie;
    for (let i = 0; i < 5; i++) {
      assert.equal((await unlock("000000", second)).status, 403);
    }
    assert.equal((await unlock("135790", second)).status, 429);
  });
});

test("scene images are compacted so stories fit storage and publishing", async () => {
  const width = 1376;
  const height = 768;
  const noisy = await sharp(randomBytes(width * height * 3), {
    raw: { width, height, channels: 3 },
  })
    .png()
    .toBuffer();
  assert.ok(noisy.length > 2_500_000);
  const out = await toCompactSceneImage(noisy.toString("base64"));
  assert.ok(out.startsWith("data:image/jpeg;base64,"));
  assert.ok(out.length <= MAX_SCENE_IMAGE_CHARS);
  await assert.rejects(toCompactSceneImage(Buffer.from("not an image").toString("base64")));
});
