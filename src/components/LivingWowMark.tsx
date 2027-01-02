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
 * Code-drawn living "World of Wonder" (WOW) emblem:
 * - On mount: misty post-rain rainbow arcs open & storybook pages turn gracefully
 * - Continuously: clouds drift, rainbow prism sparkles, and the Sun "O" slowly rotates
 *   with living solar brilliance and warm mist rising from the open book.
 */
export function LivingWowMark({ className }: LivingWowMarkProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 720;
    const H = 370;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    // Prism sparkles twinkling along the rainbow arch
    const sparkles: RainbowSparkle[] = Array.from({ length: 34 }, (_, i) => ({
      angle: Math.PI + 0.22 + (i / 33) * (Math.PI - 0.44),
      radiusOffset: (Math.sin(i * 7.3) * 0.5) * 32,
      phase: i * 1.37,
      speed: 1.4 + (i % 5) * 0.42,
      size: 1.4 + (i % 3) * 1.15,
    }));

    const startTime = performance.now();
    let rafId = 0;

    const drawTiltedW = (
      cx: number,
      cy: number,
      tiltRad: number,
      sunDirX: number,
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tiltRad);

      ctx.font = '700 108px "Fraunces", Georgia, serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Soft warm atmospheric glow behind letter
      ctx.save();
      ctx.shadowColor = "rgba(255, 214, 130, 0.52)";
      ctx.shadowBlur = 22;
      ctx.fillStyle = "rgba(255, 232, 185, 0.25)";
      ctx.fillText("W", 0, 2);
      ctx.restore();

      // Sculpted dimensional metallic silver-gold bevel shadow
      ctx.fillStyle = "rgba(52, 42, 34, 0.68)";
      ctx.fillText("W", -sunDirX * 2.5, 4);

      // Luminous silver-ivory body gradient lit from the central Sun
      const bodyGrad = ctx.createLinearGradient(
        -sunDirX * 48,
        -45,
        sunDirX * 48,
        45,
      );
      bodyGrad.addColorStop(0, "#bfc6d4");
      bodyGrad.addColorStop(0.45, "#f7f3ea");
      bodyGrad.addColorStop(0.78, "#ffe3aa");
      bodyGrad.addColorStop(1, "#e0aa58");
      ctx.fillStyle = bodyGrad;
      ctx.fillText("W", 0, 0);

      // Crisp warm sunlit rim stroke
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "rgba(255, 245, 220, 0.82)";
      ctx.strokeText("W", 0, 0);

      ctx.restore();
    };

    const drawOpenBook = (elapsed: number) => {
      const bx = W / 2;
      const by = 264;
      const halfW = 112;
      const pageH = 44;

      ctx.save();

      // Soft cloud shadow beneath the open book
      const shadowGrad = ctx.createRadialGradient(bx, by + 18, 12, bx, by + 18, 155);
      shadowGrad.addColorStop(0, "rgba(10, 12, 22, 0.58)");
      shadowGrad.addColorStop(1, "rgba(10, 12, 22, 0)");
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(bx, by + 18, 155, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hardcover leather/linen boards
      ctx.fillStyle = "#5b3b28";
      ctx.beginPath();
      ctx.moveTo(bx - halfW - 14, by + 12);
      ctx.quadraticCurveTo(bx - halfW * 0.5, by + 18, bx, by + 14);
      ctx.quadraticCurveTo(bx + halfW * 0.5, by + 18, bx + halfW + 14, by + 12);
      ctx.lineTo(bx + halfW + 6, by + 4);
      ctx.lineTo(bx - halfW - 6, by + 4);
      ctx.closePath();
      ctx.fill();

      // Left open cream page
      const leftGrad = ctx.createLinearGradient(bx - halfW, by - pageH, bx, by + 8);
      leftGrad.addColorStop(0, "#f5e7ca");
      leftGrad.addColorStop(0.72, "#fdf4df");
      leftGrad.addColorStop(1, "#dfc69d");
      ctx.fillStyle = leftGrad;
      ctx.beginPath();
      ctx.moveTo(bx, by + 8);
      ctx.quadraticCurveTo(bx - halfW * 0.52, by - 4, bx - halfW, by + 7);
      ctx.lineTo(bx - halfW + 15, by - pageH + 10);
      ctx.quadraticCurveTo(bx - halfW * 0.45, by - pageH - 4, bx, by - pageH + 10);
      ctx.closePath();
      ctx.fill();

      // Painted sunlit valley vignette on left page
      ctx.save();
      ctx.clip();
      const vigGrad = ctx.createLinearGradient(bx - halfW + 16, by - pageH + 10, bx - 10, by);
      vigGrad.addColorStop(0, "rgba(154, 198, 134, 0.72)");
      vigGrad.addColorStop(0.55, "rgba(116, 166, 118, 0.78)");
      vigGrad.addColorStop(1, "rgba(92, 146, 184, 0.65)");
      ctx.fillStyle = vigGrad;
      ctx.beginPath();
      ctx.ellipse(bx - 54, by - 14, 38, 15, -0.06, 0, Math.PI * 2);
      ctx.fill();
      // Tiny golden sun gleam inside the left page vignette
      ctx.fillStyle = "rgba(255, 224, 138, 0.85)";
      ctx.beginPath();
      ctx.arc(bx - 36, by - 22, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Right open cream page
      const rightGrad = ctx.createLinearGradient(bx, by - pageH, bx + halfW, by + 8);
      rightGrad.addColorStop(0, "#ddc399");
      rightGrad.addColorStop(0.28, "#fdf4df");
      rightGrad.addColorStop(1, "#f2e1bf");
      ctx.fillStyle = rightGrad;
      ctx.beginPath();
      ctx.moveTo(bx, by + 8);
      ctx.quadraticCurveTo(bx + halfW * 0.52, by - 4, bx + halfW, by + 7);
      ctx.lineTo(bx + halfW - 15, by - pageH + 10);
      ctx.quadraticCurveTo(bx + halfW * 0.45, by - pageH - 4, bx, by - pageH + 10);
      ctx.closePath();
      ctx.fill();

      // Large-print storybook lines + tiny botanical spot on right page
      ctx.fillStyle = "rgba(104, 136, 86, 0.65)";
      ctx.beginPath();
      ctx.ellipse(bx + 46, by - 26, 11, 4.5, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(74, 52, 34, 0.52)";
      ctx.lineWidth = 1.6;
      for (let line = 0; line < 3; line++) {
        const ly = by - 14 + line * 6.5;
        ctx.beginPath();
        ctx.moveTo(bx + 15, ly);
        ctx.lineTo(bx + 84 - line * 9, ly - 1.2);
        ctx.stroke();
      }

      // Spine crease
      ctx.strokeStyle = "rgba(92, 62, 38, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bx, by - pageH + 10);
      ctx.lineTo(bx, by + 11);
      ctx.stroke();

      // Animated turning storybook pages during intro (0.15s -> 2.4s) + gentle breeze turn every ~9s
      if (!reducedMotion) {
        const turnWindows = [
          { start: 0.12, dur: 1.05 },
          { start: 0.65, dur: 1.15 },
          { start: 1.25, dur: 1.2 },
        ];
        // Also gently turn one delicate page periodically so the book feels alive
        const cycle = elapsed > 4.5 ? (elapsed - 4.5) % 9.5 : -1;
        if (cycle >= 0 && cycle <= 1.35) {
          turnWindows.push({ start: elapsed - cycle, dur: 1.35 });
        }

        for (const tw of turnWindows) {
          const raw = (elapsed - tw.start) / tw.dur;
          if (raw <= 0 || raw >= 1) continue;
          const p = easeInOutSine(raw);
          // Sweep angle from right (+1) across vertical arc (0) to left (-1)
          const cosA = Math.cos(p * Math.PI); // +1 -> -1
          const lift = Math.sin(p * Math.PI); // 0 -> 1 -> 0
          const tipX = bx + cosA * (halfW - 8);
          const tipY = by - pageH + 10 - lift * 38;
          const ctrlX = bx + cosA * (halfW * 0.48);
          const ctrlY = by - pageH - 6 - lift * 44;

          const pageLight = 0.72 + lift * 0.28;
          ctx.save();
          ctx.fillStyle = `rgba(${Math.round(252 * pageLight)}, ${Math.round(240 * pageLight)}, ${Math.round(212 * pageLight)}, ${0.9 * Math.sin(raw * Math.PI) + 0.1})`;
          ctx.strokeStyle = "rgba(255, 224, 152, 0.75)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(bx, by + 6);
          ctx.quadraticCurveTo(bx + cosA * halfW * 0.5, by - lift * 16, tipX, by + 4 - lift * 14);
          ctx.lineTo(tipX - cosA * 12, tipY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, bx, by - pageH + 10);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Luminous golden mist curling softly up off the open book binding
      for (let m = 0; m < 4; m++) {
        const drift = reducedMotion ? 0 : Math.sin(elapsed * 0.7 + m * 1.7) * 14;
        const mx = bx - 54 + m * 36 + drift;
        const my = by - 22 - (m % 2) * 10;
        const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 46);
        mg.addColorStop(0, "rgba(255, 236, 194, 0.22)");
        mg.addColorStop(1, "rgba(255, 236, 194, 0)");
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, 46, 0, Math.PI * 2);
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
      const sunY = 158;

      // Keep canvas completely transparent so the emblem floats directly atop the 3D wireframe stage!
      // 1. Opening misty post-rain optical rainbow arching from left W -> right W
      const rainbowOpen = easeOutCubic(elapsed / 1.85);
      if (rainbowOpen > 0.01) {
        const arcCenterY = 186;
        const outerR = 152;
        const innerR = 104;
        const startAngle = Math.PI * 0.98;
        const endAngle = startAngle + Math.PI * 1.04 * rainbowOpen;

        ctx.save();
        // Clip to the opening angular wedge with a soft feathered sweep
        ctx.beginPath();
        ctx.moveTo(cx, arcCenterY);
        ctx.arc(cx, arcCenterY, outerR + 24, startAngle, endAngle);
        ctx.closePath();
        ctx.clip();

        // Ethereal misty spectral radial gradient (airbrushed feathered edges!)
        const rbGrad = ctx.createRadialGradient(
          cx,
          arcCenterY,
          innerR - 14,
          cx,
          arcCenterY,
          outerR + 14,
        );
        const shimmer = 0.88 + 0.12 * Math.sin(elapsed * 1.4);
        rbGrad.addColorStop(0.0, "rgba(150, 108, 240, 0)");
        rbGrad.addColorStop(0.16, `rgba(148, 102, 238, ${0.34 * shimmer})`);
        rbGrad.addColorStop(0.30, `rgba(74, 152, 245, ${0.42 * shimmer})`);
        rbGrad.addColorStop(0.45, `rgba(82, 212, 140, ${0.44 * shimmer})`);
        rbGrad.addColorStop(0.58, `rgba(252, 224, 92, ${0.48 * shimmer})`);
        rbGrad.addColorStop(0.72, `rgba(252, 154, 68, ${0.45 * shimmer})`);
        rbGrad.addColorStop(0.84, `rgba(244, 88, 76, ${0.36 * shimmer})`);
        rbGrad.addColorStop(1.0, "rgba(244, 88, 76, 0)");

        ctx.globalCompositeOperation = "screen";
        ctx.fillStyle = rbGrad;
        ctx.beginPath();
        ctx.arc(cx, arcCenterY, outerR + 16, Math.PI, Math.PI * 2);
        ctx.fill();

        // Continuous prism sparkles dancing inside the opened rainbow arc
        for (const sp of sparkles) {
          if (sp.angle > endAngle) continue;
          const twinkle = Math.pow(
            0.5 + 0.5 * Math.sin(elapsed * sp.speed + sp.phase),
            3.2,
          );
          if (twinkle < 0.08) continue;
          const r = (innerR + outerR) * 0.5 + sp.radiusOffset;
          const sx = cx + Math.cos(sp.angle) * r;
          const sy = arcCenterY + Math.sin(sp.angle) * r;
          const sg = ctx.createRadialGradient(sx, sy, 0.2, sx, sy, sp.size * 3.4);
          sg.addColorStop(0, `rgba(255, 252, 236, ${twinkle * 0.92})`);
          sg.addColorStop(0.4, `rgba(255, 232, 175, ${twinkle * 0.42})`);
          sg.addColorStop(1, "rgba(255, 232, 175, 0)");
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sx, sy, sp.size * 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 4. Slowly rotating luminous Sun forming the "O" + moving brilliance
      const sunR = 49;
      const sunRot = elapsed * 0.075; // very slow, meditative continuous rotation

      // Outer hazy solar mist halo
      const haloPulse = 1 + Math.sin(elapsed * 0.9) * 0.04;
      const haloGrad = ctx.createRadialGradient(
        cx,
        sunY,
        sunR * 0.55,
        cx,
        sunY,
        sunR * 2.45 * haloPulse,
      );
      haloGrad.addColorStop(0, "rgba(255, 244, 198, 0.85)");
      haloGrad.addColorStop(0.32, "rgba(255, 206, 108, 0.48)");
      haloGrad.addColorStop(0.68, "rgba(246, 168, 76, 0.14)");
      haloGrad.addColorStop(1, "rgba(246, 168, 76, 0)");
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, sunY, sunR * 2.45 * haloPulse, 0, Math.PI * 2);
      ctx.fill();

      // Very slowly rotating soft atmospheric sun rays (no spiky clipart!)
      ctx.save();
      ctx.translate(cx, sunY);
      ctx.rotate(sunRot);
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const rayLen = sunR * (1.58 + 0.18 * Math.sin(elapsed * 0.8 + i * 1.4));
        const rg = ctx.createLinearGradient(0, 0, Math.cos(a) * rayLen, Math.sin(a) * rayLen);
        rg.addColorStop(0, "rgba(255, 242, 196, 0.28)");
        rg.addColorStop(1, "rgba(255, 220, 140, 0)");
        ctx.strokeStyle = rg;
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * sunR * 0.6, Math.sin(a) * sunR * 0.6);
        ctx.lineTo(Math.cos(a) * rayLen, Math.sin(a) * rayLen);
        ctx.stroke();
      }
      ctx.restore();

      // Glowing Sun orb body with slowly rotating internal brilliance clouds
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, sunY, sunR, 0, Math.PI * 2);
      ctx.clip();

      const orbGrad = ctx.createRadialGradient(
        cx - 8 + Math.cos(elapsed * 0.45) * 6,
        sunY - 8 + Math.sin(elapsed * 0.35) * 6,
        4,
        cx,
        sunY,
        sunR,
      );
      orbGrad.addColorStop(0, "#fffef4");
      orbGrad.addColorStop(0.45, "#ffe99f");
      orbGrad.addColorStop(0.82, "#f6be56");
      orbGrad.addColorStop(1, "#e59a38");
      ctx.fillStyle = orbGrad;
      ctx.fillRect(cx - sunR, sunY - sunR, sunR * 2, sunR * 2);

      // Slowly rotating mottled golden solar brilliance texture
      ctx.translate(cx, sunY);
      ctx.rotate(sunRot * 1.15);
      for (let k = 0; k < 7; k++) {
        const ka = (k / 7) * Math.PI * 2;
        const kr = 14 + (k % 3) * 9;
        const kx = Math.cos(ka) * kr;
        const ky = Math.sin(ka) * kr;
        const spot = ctx.createRadialGradient(kx, ky, 1, kx, ky, 24);
        spot.addColorStop(0, "rgba(255, 255, 238, 0.34)");
        spot.addColorStop(1, "rgba(244, 178, 72, 0)");
        ctx.fillStyle = spot;
        ctx.beginPath();
        ctx.arc(kx, ky, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 5. Symmetrical outward-tilted sculpted "W"s flanking the Sun "O"
      drawTiltedW(cx - 118, sunY + 4, -0.21, 1);
      drawTiltedW(cx + 118, sunY + 4, 0.21, -1);

      // 6. Open storybook with turning pages + delicate rising sunlit mist
      drawOpenBook(elapsed);

      // 7. Luminous gold serif "WORLD OF WONDER" wordmark beneath the book
      ctx.save();
      ctx.font = '700 30px "Fraunces", Georgia, serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(10, 12, 22, 0.75)";
      ctx.shadowBlur = 12;
      const wordGrad = ctx.createLinearGradient(cx, 314, cx, 346);
      wordGrad.addColorStop(0, "#fff2c6");
      wordGrad.addColorStop(0.55, "#e6b86a");
      wordGrad.addColorStop(1, "#c48a3a");
      ctx.fillStyle = wordGrad;
      ctx.fillText("WORLD OF WONDER", cx, 330);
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
      aria-label="World of Wonder animated emblem: rainbow arching over tilted W's and a glowing rotating sun above an open turning storybook"
    />
  );
}
