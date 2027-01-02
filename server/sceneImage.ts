import sharp from "sharp";

/** Keeps a 12-chapter story inside the publish limit and browser storage. */
export const MAX_SCENE_IMAGE_CHARS = 700_000;

/** Re-encodes model output (often a multi-megabyte PNG) as a compact JPEG. */
export async function toCompactSceneImage(base64: string): Promise<string> {
  const source = sharp(Buffer.from(base64, "base64")).resize({
    width: 1408,
    withoutEnlargement: true,
  });
  for (const quality of [82, 65, 45]) {
    const jpeg = await source
      .clone()
      .flatten({ background: "#141c2f" })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    const dataUrl = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
    if (dataUrl.length <= MAX_SCENE_IMAGE_CHARS) return dataUrl;
  }
  throw new Error("Scene image is too large even after compression");
}
