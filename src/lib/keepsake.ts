import type { WorldBlueprint } from "../../shared/worldSchema";

export interface KeepsakeChapter {
  id: string;
  createdAt: string;
  blueprint: WorldBlueprint;
  stageSnapshotDataUrl: string | null;
  heroSpriteDataUrl: string | null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Opens a clean, print-ready Storytime & Activity Packet that parents,
 * educators, or librarians can print or Save as PDF directly from the browser.
 */
export function openPrintableKeepsake(chapters: KeepsakeChapter[]): void {
  if (chapters.length === 0) return;
  const win = window.open("", "_blank", "width=920,height=760");
  if (!win) return;

  const pagesHtml = chapters
    .map((ch, idx) => {
      const bp = ch.blueprint;
      const stageImg = ch.stageSnapshotDataUrl;
      const spriteImg = ch.heroSpriteDataUrl;
      const artHtml =
        stageImg && spriteImg
          ? `<div class="art-grid">
               <img class="stage-img" src="${stageImg}" alt="${escapeHtml(bp.title)} 3D scene" />
               <img class="sprite-img" src="${spriteImg}" alt="${escapeHtml(bp.subject)} illustration" />
             </div>`
          : stageImg || spriteImg
            ? `<div class="art"><img src="${stageImg || spriteImg}" alt="${escapeHtml(bp.title)}" /></div>`
            : "";

      return `
        <section class="page">
          <div class="meta">Chapter ${idx + 1} · ${escapeHtml(bp.subject)}</div>
          <h2>${escapeHtml(bp.title)}</h2>
          ${artHtml}
          <p class="narration">${escapeHtml(bp.storyBeat.narration)}</p>
          <p class="wonder"><strong>Pause &amp; Discussion Prompt:</strong> ${escapeHtml(
            bp.storyBeat.wonderQuestion,
          )}</p>
          <div class="split">
            <div class="box">
              <h4>Observed Reality</h4>
              <p>${escapeHtml(bp.storyBeat.observedSummary)}</p>
            </div>
            <div class="box">
              <h4>Imaginative Story Twist</h4>
              <p>${escapeHtml(bp.storyBeat.imaginedTwist)}</p>
            </div>
          </div>
          <div class="grownup">
            <h4>Presenter &amp; Educator Guide · Offline Activity: ${escapeHtml(
              bp.presenterNotes.offlineActivityTitle,
            )}</h4>
            <p class="concepts"><strong>STEAM Seeds:</strong> ${bp.presenterNotes.steamConcepts
              .map(escapeHtml)
              .join(" · ")}</p>
            <p><strong>Safe Everyday Materials:</strong> ${bp.presenterNotes.offlineMaterials
              .map(escapeHtml)
              .join(", ")}</p>
            <ol>
              ${bp.presenterNotes.offlineSteps
                .map((s) => `<li>${escapeHtml(s)}</li>`)
                .join("")}
            </ol>
          </div>
        </section>
      `;
    })
    .join("");

  win.document.write(`<!doctype html>
  <html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>World of Wonder — Storytime &amp; Activity Packet</title>
    <style>
      body {
        font-family: Georgia, "Times New Roman", serif;
        color: #2b2118;
        background: #fbf6ee;
        margin: 0;
        padding: 28px;
      }
      .header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 2px solid #d9c2a3;
        padding-bottom: 14px;
        margin-bottom: 24px;
      }
      .header h1 { margin: 0; font-size: 25px; color: #5b3a1c; }
      .print-btn {
        background: #7c4d25; color: #fff; border: none; padding: 10px 18px;
        border-radius: 999px; font-size: 14px; cursor: pointer;
      }
      .page {
        background: #fffdf9;
        border: 1px solid #e4d4be;
        border-radius: 16px;
        padding: 24px;
        margin-bottom: 24px;
        page-break-after: always;
      }
      .meta { font-family: system-ui, sans-serif; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #8c6239; }
      h2 { margin: 6px 0 14px; font-size: 24px; color: #3a2615; }
      .art img { width: 100%; max-height: 320px; object-fit: cover; border-radius: 12px; border: 1px solid #e6d8c3; margin-bottom: 16px; }
      .art-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 12px; margin-bottom: 16px; }
      .stage-img { width: 100%; height: 240px; object-fit: cover; border-radius: 12px; border: 1px solid #e6d8c3; }
      .sprite-img { width: 100%; height: 240px; object-fit: contain; background: radial-gradient(circle, #f7efe2, #eadbc4); border-radius: 12px; border: 1px solid #e6d8c3; padding: 8px; box-sizing: border-box; }
      .narration { font-size: 18px; line-height: 1.65; margin: 0 0 12px; }
      .wonder { font-style: italic; color: #5c432b; margin: 0 0 16px; }
      .split { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
      .box { background: #f7efe2; padding: 12px 14px; border-radius: 10px; }
      .box h4 { margin: 0 0 6px; font-family: system-ui, sans-serif; font-size: 12px; text-transform: uppercase; color: #7a542f; }
      .box p { margin: 0; font-size: 14px; line-height: 1.45; }
      .grownup { background: #eef4ec; border-left: 4px solid #4f7a5a; padding: 14px 16px; border-radius: 8px; font-family: system-ui, sans-serif; font-size: 13px; }
      .grownup h4 { margin: 0 0 8px; color: #2d5137; }
      .grownup ol { margin: 8px 0 0 18px; padding: 0; }
      .grownup li { margin-bottom: 4px; }
      @media print {
        .print-btn { display: none; }
        body { background: #fff; padding: 0; }
        .page { border: none; box-shadow: none; }
      }
    </style>
  </head>
  <body>
    <div class="header">
      <h1>World of Wonder — Storytime &amp; Activity Packet</h1>
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
    ${pagesHtml}
  </body>
  </html>`);
  win.document.close();
}
