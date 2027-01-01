/**
 * Client-side photo resizer/compressor so large smartphone photos (5-15 MB)
 * compress cleanly to ~100-220 KB JPEG before uploading to Gemini.
 */
export async function resizeImageFileToJpeg(
  file: File,
  maxDimension = 1024,
  quality = 0.82,
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image file"));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(img, 0, 0, width, height);

    const previewUrl = canvas.toDataURL("image/jpeg", quality);
    const base64 = previewUrl.split(",")[1];
    if (!base64) throw new Error("Failed to encode resized image");
    return { base64, mimeType: "image/jpeg", previewUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
