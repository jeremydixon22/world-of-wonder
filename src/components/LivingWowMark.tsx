import { useEffect, useRef } from "react";

interface LivingWowMarkProps {
  className?: string;
}

interface RainbowSparkle {
  angle: number;
  radiusOffset: number;
  phase: number;
  speed: number;
  size: number;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutSine(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * c) - 1) / 2;
}

/**
 * Draws a sculpted, beveled classic-serif "W" matching the core Variant A WOW mark:
 * wide flared serifs, crisp angled strokes, metallic silver-ivory bevels, and warm
 * sunlit edge reflection toward the central Sun "O".
 */
function drawSculptedW(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tiltRad: number,
  sunSide: 1 | -1,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tiltRad);

  // Outer silhouette path of a refined chiseled Roman serif W (centered at 0,0, ~108x92)
  const traceW = () => {
    ctx.beginPath();
    // Top-left flared serif
    ctx.moveTo(-58, -42);
    ctx.lineTo(-27, -42);
    ctx.lineTo(-27, -36);
    ctx.quadraticCurveTo(-35, -35, -34, -27);
    // Down left-outer stroke to bottom-left vertex
    ctx.lineTo(-19, 24);
    // Up inner-left stroke to center peak
    ctx.lineTo(-4, -26);
    ctx.quadraticCurveTo(-3, -33, -10, -36);
    ctx.lineTo(-10, -42);
    ctx.lineTo(14, -42);
    ctx.lineTo(14, -36);
    ctx.quadraticCurveTo(7, -34, 8, -26);
    // Down inner-right stroke to bottom-right vertex
    ctx.lineTo(22, 24);
    // Up right-outer stroke to top-right serif
    ctx.lineTo(38, -27);
    ctx.quadraticCurveTo(39, -35, 31, -36);
    ctx.lineTo(31, -42);
    ctx.lineTo(58, -42);
    ctx.lineTo(58, -36);
    ctx.quadraticCurveTo(49, -34, 46, -24);
    // Outer right edge down to bottom-right point
    ctx.lineTo(25, 44);
    ctx.lineTo(15, 44);
    // Center inner V underside
    ctx.lineTo(0, -4);
    ctx.lineTo(-15, 44);
    ctx.lineTo(-25, 44);
    // Outer left edge up to top-left serif
    ctx.lineTo(-46, -24);
    ctx.quadraticCurveTo(-49, -34, -58, -36);
    ctx.closePath();
  };

  // Warm atmospheric halo behind the letter
  ctx.save();
  ctx.shadowColor = "rgba(255, 214, 130, 0.55)";
  ctx.shadowBlur = 20;
  ctx.fillStyle = "rgba(255, 232, 182, 0.2)";
  traceW();
  ctx.fill();
  ctx.restore();

  // Deep sculpted 3D extrusion bevel
  ctx.save();
  ctx.translate(-sunSide * 3.2, 4.2);
  ctx.fillStyle = "#483a32";
  traceW();
  ctx.fill();
  ctx.restore();

  // Brushed silver-to-warm-gold metallic face gradient
  const faceGrad = ctx.createLinearGradient(
    -sunSide * 56,
    -42,
    sunSide * 56,
    42,
  );
  faceGrad.addColorStop(0.0, "#9ea8b9");
  faceGrad.addColorStop(0.28, "#e6e9ef");
  faceGrad.addColorStop(0.55, "#ffffff");
  faceGrad.addColorStop(0.8, "#ffe2a8");
  faceGrad.addColorStop(1.0, "#d99d4b");
  ctx.fillStyle = faceGrad;
  traceW();
  ctx.fill();

  // Crisp inner chiseled facet highlight ridges (mimics 3D beveled stone/metal)
  ctx.save();
  traceW();
  ctx.clip();
  ctx.strokeStyle = "rgba(72, 62, 54, 0.34)";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(-42, -36);
  ctx.lineTo(-20, 38);
  ctx.lineTo(0, -18);
  ctx.lineTo(20, 38);
  ctx.lineTo(42, -36);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 250, 236, 0.88)";
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(-40 + sunSide * 2, -36);
  ctx.lineTo(-19 + sunSide * 2, 35);
  ctx.lineTo(sunSide * 1.5, -20);
  ctx.lineTo(20 + sunSide * 2, 35);
  ctx.lineTo(41 + sunSide * 2, -36);
  ctx.stroke();
  ctx.restore();

  // Outer specular rim catching sun glow
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(255, 246, 224, 0.9)";
  traceW();
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a crisp, bright 4-point star prism glint (distinct from stage orbs!)
 */
function drawPrismStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  alpha: number,
  tint: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = "lighter";

  // Bright pinpoint core glow
  const g = ctx.createRadialGradient(0, 0, 0.2, 0, 0, size * 2.2);
  g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
  g.addColorStop(0.35, tint.replace("ALPHA", String(alpha * 0.72)));
  g.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, size * 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Crisp 4-point diamond star rays
  ctx.fillStyle = `rgba(255, 255, 250, ${Math.min(1, alpha * 1.15)})`;
  const longR = size * 3.1;
  const thinR = size * 0.45;
  ctx.beginPath();
  ctx.moveTo(0, -longR);
  ctx.quadraticCurveTo(thinR, -thinR, longR, 0);
  ctx.quadraticCurveTo(thinR, thinR, 0, longR);
  ctx.quadraticCurveTo(-thinR, thinR, -longR, 0);
  ctx.quadraticCurveTo(-thinR, -thinR, 0, -longR);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * Code-drawn floating "World of Wonder" (WOW) emblem:
 * - Transparent backdrop so it floats directly over the 3D golden wireframe stage
 * - Intro (0 -> 2.4s): bright misty rainbow arcs open & solid opaque storybook pages turn once
 * - Continuous: bright 4-point prism sparkles dance along the rainbow, and the glowing Sun "O"
 *   and its brilliance rotate very slowly over the settled Variant A storybook spread.
 */
export function LivingWowMark({ className }: LivingWowMarkProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 720;
    const H = 376;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const tintPalette = [
      "rgba(255, 160, 145, ALPHA)",
      "rgba(255, 224, 130, ALPHA)",
      "rgba(145, 245, 185, ALPHA)",
      "rgba(140, 210, 255, ALPHA)",
      "rgba(210, 170, 255, ALPHA)",
    ];

    const sparkles: RainbowSparkle[] = Array.from({ length: 38 }, (_, i) => ({
      angle: Math.PI + 0.16 + (i / 37) * (Math.PI - 0.32),
      radiusOffset: Math.sin(i * 6.7) * 20,
      phase: i * 1.43,
      speed: 2.1 + (i % 5) * 0.55,
      size: 1.8 + (i % 3) * 1.15,
    }));

    const startTime = performance.now();
    let rafId = 0;

    const drawOpenBook = (elapsed: number) => {
      const bx = W / 2;
      const by = 270;
      const halfW = 128;
      const pageH = 54;

      ctx.save();

      // Grounding shadow beneath open book
      const shadowGrad = ctx.createRadialGradient(bx, by + 18, 12, bx, by + 18, 168);
      shadowGrad.addColorStop(0, "rgba(8, 10, 20, 0.62)");
      shadowGrad.addColorStop(1, "rgba(8, 10, 20, 0)");
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(bx, by + 18, 168, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hardcover linen boards + stacked page edge block
      ctx.fillStyle = "#563724";
      ctx.beginPath();
      ctx.moveTo(bx - halfW - 14, by + 13);
      ctx.quadraticCurveTo(bx - halfW * 0.5, by + 19, bx, by + 15);
      ctx.quadraticCurveTo(bx + halfW * 0.5, by + 19, bx + halfW + 14, by + 13);
      ctx.lineTo(bx + halfW + 7, by + 3);
      ctx.lineTo(bx - halfW - 7, by + 3);
      ctx.closePath();
      ctx.fill();

      // Stacked gilded/cream page edges beneath open spread
      ctx.fillStyle = "#d9c29c";
      ctx.beginPath();
      ctx.moveTo(bx - halfW - 5, by + 9);
      ctx.quadraticCurveTo(bx - halfW * 0.5, by + 13, bx, by + 10);
      ctx.quadraticCurveTo(bx + halfW * 0.5, by + 13, bx + halfW + 5, by + 9);
      ctx.lineTo(bx + halfW, by + 3);
      ctx.lineTo(bx - halfW, by + 3);
      ctx.closePath();
      ctx.fill();

      // === LEFT OPEN PAGE (Variant A sunlit green valley, winding stream, trees & butterfly) ===
      const leftGrad = ctx.createLinearGradient(bx - halfW, by - pageH, bx, by + 8);
      leftGrad.addColorStop(0, "#f3e3c2");
      leftGrad.addColorStop(0.75, "#fdf5e2");
      leftGrad.addColorStop(1, "#dcc296");
      ctx.fillStyle = leftGrad;
      ctx.beginPath();
      ctx.moveTo(bx, by + 8);
      ctx.quadraticCurveTo(bx - halfW * 0.52, by - 4, bx - halfW, by + 7);
      ctx.lineTo(bx - halfW + 18, by - pageH + 10);
      ctx.quadraticCurveTo(bx - halfW * 0.45, by - pageH - 5, bx, by - pageH + 10);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.clip();
      // Framed sunlit valley watercolor vignette on left page
      const skyG = ctx.createLinearGradient(bx - halfW + 22, by - pageH + 10, bx - 14, by - 14);
      skyG.addColorStop(0, "#d7e8d8");
      skyG.addColorStop(0.55, "#f7e3ab");
      skyG.addColorStop(1, "#d9ecd2");
      ctx.fillStyle = skyG;
      ctx.fillRect(bx - halfW + 20, by - pageH + 8, halfW - 30, 22);

      // Sunlit green rolling hills
      ctx.fillStyle = "#7aa45e";
      ctx.beginPath();
      ctx.moveTo(bx - halfW + 18, by + 4);
      ctx.quadraticCurveTo(bx - 78, by - 26, bx - 44, by - 18);
      ctx.quadraticCurveTo(bx - 22, by - 25, bx - 8, by - 14);
      ctx.lineTo(bx - 8, by + 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#568246";
      ctx.beginPath();
      ctx.moveTo(bx - halfW + 16, by + 6);
      ctx.quadraticCurveTo(bx - 84, by - 10, bx - 12, by - 4);
      ctx.lineTo(bx - 12, by + 8);
      ctx.closePath();
      ctx.fill();

      // Gentle blue stream winding across the left page valley
      ctx.strokeStyle = "#69a6c8";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bx - 14, by - 14);
      ctx.quadraticCurveTo(bx - 42, by - 10, bx - 56, by - 1);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 250, 232, 0.7)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(bx - 17, by - 13);
      ctx.quadraticCurveTo(bx - 42, by - 9, bx - 53, by - 2);
      ctx.stroke();

      // Little woodland trees along left margin
      ctx.fillStyle = "#48703b";
      ctx.beginPath();
      ctx.arc(bx - 92, by - 16, 8, 0, Math.PI * 2);
      ctx.arc(bx - 84, by - 18, 6.5, 0, Math.PI * 2);
      ctx.arc(bx - 24, by - 24, 6, 0, Math.PI * 2);
      ctx.fill();

      // Tiny golden butterfly motif on the meadow
      ctx.fillStyle = "#f2b84b";
      ctx.beginPath();
      ctx.ellipse(bx - 70, by - 11, 3.2, 2.0, -0.4, 0, Math.PI * 2);
      ctx.ellipse(bx - 66, by - 10, 3.0, 1.8, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // === RIGHT OPEN PAGE (Variant A woodland spot art + large-print 3-line storybook text) ===
      const rightGrad = ctx.createLinearGradient(bx, by - pageH, bx + halfW, by + 8);
      rightGrad.addColorStop(0, "#d8bd91");
      rightGrad.addColorStop(0.24, "#fdf5e2");
      rightGrad.addColorStop(1, "#f0dfbc");
      ctx.fillStyle = rightGrad;
      ctx.beginPath();
      ctx.moveTo(bx, by + 8);
      ctx.quadraticCurveTo(bx + halfW * 0.52, by - 4, bx + halfW, by + 7);
      ctx.lineTo(bx + halfW - 18, by - pageH + 10);
      ctx.quadraticCurveTo(bx + halfW * 0.45, by - pageH - 5, bx, by - pageH + 10);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.clip();
      // Woodland spot illustration at top of right page (leaves, pinecone, tiny bird)
      ctx.fillStyle = "#628b4d";
      ctx.beginPath();
      ctx.ellipse(bx + 36, by - 31, 9, 3.5, -0.32, 0, Math.PI * 2);
      ctx.ellipse(bx + 44, by - 33, 7, 3.0, 0.25, 0, Math.PI * 2);
      ctx.fill();
      // Tiny painted pinecone
      ctx.fillStyle = "#8a5a34";
      ctx.beginPath();
      ctx.ellipse(bx + 56, by - 31, 6.5, 4.8, 0.1, 0, Math.PI * 2);
      ctx.fill();
      // Tiny perched songbird silhouette
      ctx.fillStyle = "#7b634b";
      ctx.beginPath();
      ctx.ellipse(bx + 72, by - 31, 6.5, 3.5, -0.18, 0, Math.PI * 2);
      ctx.arc(bx + 77, by - 34, 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Three crisp large-print storybook lines reminiscent of Variant A
      ctx.save();
      ctx.translate(bx + 14, by - 19);
      ctx.transform(1, 0.06, -0.14, 0.86, 0, 0);
      ctx.font = '600 8.2px "Fraunces", Georgia, serif';
      ctx.fillStyle = "#3c2a1b";
      ctx.textAlign = "left";
      ctx.fillText("In the sunlit valley,", 0, 0);
      ctx.fillText("beside the gentle stream,", 0, 9.5);
      ctx.fillText("a world of wonder grew.", 0, 19);
      ctx.restore();
      ctx.restore();

      // Spine crease
      ctx.strokeStyle = "rgba(86, 56, 32, 0.5)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx, by - pageH + 10);
      ctx.lineTo(bx, by + 11);
      ctx.stroke();

      // === SOLID OPAQUE TURNING PAGES — ONLY IN THE FIRST ~2.4 SECONDS AFTER LOAD ===
      if (!reducedMotion && elapsed < 2.55) {
        const turnWindows = [
          { start: 0.12, dur: 0.82 },
          { start: 0.68, dur: 0.86 },
          { start: 1.30, dur: 0.96 },
        ];

        for (const tw of turnWindows) {
          const raw = (elapsed - tw.start) / tw.dur;
          if (raw <= 0 || raw >= 1) continue;
          const p = easeInOutSine(raw);
          const cosA = Math.cos(p * Math.PI); // +1 (right) -> 0 (vertical) -> -1 (left)
          const lift = Math.sin(p * Math.PI); // 0 -> 1 -> 0
          const tipX = bx + cosA * (halfW - 10);
          const tipY = by - pageH + 10 - lift * 42;
          const ctrlX = bx + cosA * (halfW * 0.48);
          const ctrlY = by - pageH - 6 - lift * 48;

          // Fully solid opaque cream paper shaded cleanly by angle to the Sun!
          const pageGrad = ctx.createLinearGradient(bx, by, tipX, tipY);
          const lit = cosA > 0 ? "#fff8e8" : "#f2e1bf";
          const shade = cosA > 0 ? "#e6cfa3" : "#d8be8f";
          pageGrad.addColorStop(0, shade);
          pageGrad.addColorStop(0.65, lit);
          pageGrad.addColorStop(1, "#fffaf0");

          ctx.save();
          ctx.fillStyle = pageGrad; // 100% opaque — zero fade-out!
          ctx.strokeStyle = "#c9a66b";
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(bx, by + 7);
          ctx.quadraticCurveTo(
            bx + cosA * halfW * 0.5,
            by - lift * 18,
            tipX,
            by + 5 - lift * 15,
          );
          ctx.lineTo(tipX - cosA * 14, tipY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, bx, by - pageH + 10);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Delicate sunlit mist wisps curling gently off the open spine
      for (let m = 0; m < 4; m++) {
        const drift = reducedMotion ? 0 : Math.sin(elapsed * 0.7 + m * 1.7) * 12;
        const mx = bx - 48 + m * 32 + drift;
        const my = by - 26 - (m % 2) * 8;
        const mg = ctx.createRadialGradient(mx, my, 3, mx, my, 36);
        mg.addColorStop(0, "rgba(255, 240, 204, 0.2)");
        mg.addColorStop(1, "rgba(255, 240, 204, 0)");
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, 36, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const render = (now: number) => {
      const elapsed = reducedMotion ? 3.5 : (now - startTime) / 1000;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, W, H);

      const cx = W / 2;
      const sunY = 160;

      // 1. Bright, vibrant, softly airbrushed post-rain optical rainbow arching open
      const rainbowOpen = easeOutCubic(elapsed / 1.75);
      if (rainbowOpen > 0.01) {
        const arcCenterY = 188;
        const outerR = 158;
        const innerR = 104;
        const startAngle = Math.PI * 0.97;
        const endAngle = startAngle + Math.PI * 1.06 * rainbowOpen;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, arcCenterY);
        ctx.arc(cx, arcCenterY, outerR + 28, startAngle, endAngle);
        ctx.closePath();
        ctx.clip();

        // Vibrant luminous spectral bands with softly airbrushed outer/inner mist feathering
        const rbGrad = ctx.createRadialGradient(
          cx,
          arcCenterY,
          innerR - 14,
          cx,
          arcCenterY,
          outerR + 14,
        );
        const shimmer = 0.92 + 0.08 * Math.sin(elapsed * 1.5);
        rbGrad.addColorStop(0.0, "rgba(150, 96, 255, 0)");
        rbGrad.addColorStop(0.14, `rgba(156, 98, 255, ${0.62 * shimmer})`);
        rbGrad.addColorStop(0.28, `rgba(68, 162, 255, ${0.74 * shimmer})`);
        rbGrad.addColorStop(0.43, `rgba(74, 232, 148, ${0.78 * shimmer})`);
        rbGrad.addColorStop(0.58, `rgba(255, 235, 86, ${0.84 * shimmer})`);
        rbGrad.addColorStop(0.73, `rgba(255, 152, 58, ${0.80 * shimmer})`);
        rbGrad.addColorStop(0.86, `rgba(255, 76, 68, ${0.68 * shimmer})`);
        rbGrad.addColorStop(1.0, "rgba(255, 76, 68, 0)");

        ctx.globalCompositeOperation = "screen";
        ctx.fillStyle = rbGrad;
        ctx.beginPath();
        ctx.arc(cx, arcCenterY, outerR + 16, Math.PI, Math.PI * 2);
        ctx.fill();

        // Secondary luminous highlight wash right down the rainbow core
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = rbGrad;
        ctx.beginPath();
        ctx.arc(cx, arcCenterY, outerR + 14, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        // Bright 4-point star prism sparkles twinkling vividly along the rainbow
        for (let i = 0; i < sparkles.length; i++) {
          const sp = sparkles[i];
          if (sp.angle > endAngle) continue;
          const twinkle = Math.pow(
            0.5 + 0.5 * Math.sin(elapsed * sp.speed + sp.phase),
            2.6,
          );
          if (twinkle < 0.14) continue;
          const r = (innerR + outerR) * 0.5 + sp.radiusOffset;
          const sx = cx + Math.cos(sp.angle) * r;
          const sy = arcCenterY + Math.sin(sp.angle) * r;
          drawPrismStar(
            ctx,
            sx,
            sy,
            sp.size * (0.75 + twinkle * 0.55),
            twinkle,
            tintPalette[i % tintPalette.length],
          );
        }
        ctx.restore();
      }

      // 2. Slowly rotating luminous Sun forming the "O" + moving brilliance
      const sunR = 50;
      const sunRot = elapsed * 0.07;

      const haloPulse = 1 + Math.sin(elapsed * 0.9) * 0.04;
      const haloGrad = ctx.createRadialGradient(
        cx,
        sunY,
        sunR * 0.5,
        cx,
        sunY,
        sunR * 2.5 * haloPulse,
      );
      haloGrad.addColorStop(0, "rgba(255, 248, 210, 0.92)");
      haloGrad.addColorStop(0.32, "rgba(255, 212, 114, 0.54)");
      haloGrad.addColorStop(0.68, "rgba(248, 170, 76, 0.16)");
      haloGrad.addColorStop(1, "rgba(248, 170, 76, 0)");
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, sunY, sunR * 2.5 * haloPulse, 0, Math.PI * 2);
      ctx.fill();

      // Very slowly rotating soft solar brilliance rays
      ctx.save();
      ctx.translate(cx, sunY);
      ctx.rotate(sunRot);
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const rayLen = sunR * (1.62 + 0.18 * Math.sin(elapsed * 0.8 + i * 1.4));
        const rg = ctx.createLinearGradient(
          0,
          0,
          Math.cos(a) * rayLen,
          Math.sin(a) * rayLen,
        );
        rg.addColorStop(0, "rgba(255, 246, 206, 0.34)");
        rg.addColorStop(1, "rgba(255, 220, 140, 0)");
        ctx.strokeStyle = rg;
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * sunR * 0.58, Math.sin(a) * sunR * 0.58);
        ctx.lineTo(Math.cos(a) * rayLen, Math.sin(a) * rayLen);
        ctx.stroke();
      }
      ctx.restore();

      // Sun orb body with slowly rotating internal golden surface brilliance
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, sunY, sunR, 0, Math.PI * 2);
      ctx.clip();

      const orbGrad = ctx.createRadialGradient(
        cx - 8 + Math.cos(elapsed * 0.42) * 6,
        sunY - 8 + Math.sin(elapsed * 0.34) * 6,
        4,
        cx,
        sunY,
        sunR,
      );
      orbGrad.addColorStop(0, "#fffff6");
      orbGrad.addColorStop(0.45, "#ffecaa");
      orbGrad.addColorStop(0.82, "#f7c258");
      orbGrad.addColorStop(1, "#e59a38");
      ctx.fillStyle = orbGrad;
      ctx.fillRect(cx - sunR, sunY - sunR, sunR * 2, sunR * 2);

      ctx.translate(cx, sunY);
      ctx.rotate(sunRot * 1.15);
      for (let k = 0; k < 7; k++) {
        const ka = (k / 7) * Math.PI * 2;
        const kr = 14 + (k % 3) * 9;
        const kx = Math.cos(ka) * kr;
        const ky = Math.sin(ka) * kr;
        const spot = ctx.createRadialGradient(kx, ky, 1, kx, ky, 24);
        spot.addColorStop(0, "rgba(255, 255, 242, 0.38)");
        spot.addColorStop(1, "rgba(244, 178, 72, 0)");
        ctx.fillStyle = spot;
        ctx.beginPath();
        ctx.arc(kx, ky, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Sculpted beveled Variant A "W"s tilted outward on each side of the Sun "O"
      drawSculptedW(ctx, cx - 122, sunY + 4, -0.21, 1);
      drawSculptedW(ctx, cx + 122, sunY + 4, 0.21, -1);

      // 4. Open storybook with solid turning intro pages + Variant A valley/text spread
      drawOpenBook(elapsed);

      // 5. Gold serif "WORLD OF WONDER" wordmark
      ctx.save();
      ctx.font = '700 30px "Fraunces", Georgia, serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(10, 12, 22, 0.8)";
      ctx.shadowBlur = 12;
      const wordGrad = ctx.createLinearGradient(cx, 320, cx, 352);
      wordGrad.addColorStop(0, "#fff5d2");
      wordGrad.addColorStop(0.55, "#ecc072");
      wordGrad.addColorStop(1, "#c78b39");
      ctx.fillStyle = wordGrad;
      ctx.fillText("WORLD OF WONDER", cx, 336);
      ctx.restore();

      ctx.restore();

      if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
      } else if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      role="img"
      aria-label="World of Wonder animated emblem: bright post-rain rainbow with prism sparkles, sculpted beveled W's, rotating golden sun, and an open storybook"
    />
  );
}
