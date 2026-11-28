import readExif from "exif-reader";
import { PNG } from "pngjs";

export class UnsupportedImage extends Error {}

// Bun auto-orients JPEG. PNG and WebP store orientation in container chunks.
function inspectChunks(data: Buffer, png: boolean) {
  let orientation = 1;
  let transparent = png && [4, 6].includes(data[25]);
  const end = png ? data.length : data.readUInt32LE(4) + 8;
  if (end > data.length) throw Error("Incomplete image");
  for (let pos = png ? 8 : 12; pos < end;) {
    const size = png ? data.readUInt32BE(pos) : data.readUInt32LE(pos + 4);
    const tag = data.toString(
      "ascii",
      pos + (png ? 4 : 0),
      pos + (png ? 8 : 4),
    );
    const start = pos + 8;
    pos = start + size + (png ? 4 : size % 2);
    if (pos > end) throw Error("Incomplete chunk");
    if (["acTL", "ANIM", "ANMF"].includes(tag)) throw new UnsupportedImage();
    if (tag === "eXIf" || tag === "EXIF")
      orientation =
        readExif(data.subarray(start, start + size)).Image?.Orientation ?? 1;
    if (
      tag === "tRNS" ||
      tag === "ALPH" ||
      (tag === "VP8L" && data[start + 4] & 16)
    )
      transparent = true;
    if (png && tag === "IEND") return { orientation, transparent };
  }
  if (png) throw Error("Missing IEND");
  return { orientation, transparent };
}

export async function normalizeImage(data: Buffer) {
  const pipeline = new Bun.Image(data, {
    maxPixels: 50_000_000,
    autoOrient: true,
  });
  let format;
  try {
    ({ format } = await pipeline.metadata());
  } catch (error) {
    if (/<svg[\s>]/i.test(data.toString("utf8", 0, 1024)))
      throw new UnsupportedImage();
    throw error;
  }
  let transparent = false;
  if (format === "jpeg") {
    if (data.lastIndexOf(Buffer.from([0xff, 0xd9])) < 0)
      throw Error("Incomplete JPEG");
  } else if (format === "png" || format === "webp") {
    const info = inspectChunks(data, format === "png");
    transparent = info.transparent;
    const o = info.orientation;
    if (o === 3 || o === 4) pipeline.rotate(180);
    if (o === 5 || o === 6) pipeline.rotate(90);
    if (o === 7 || o === 8) pipeline.rotate(270);
    if ([2, 4, 5, 7].includes(o)) pipeline.flop();
  } else throw new UnsupportedImage();

  const image = await pipeline
    .resize(3600, 3600, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  if (!transparent) return image;
  // Bun.Image preserves alpha. Composite translucent pixels onto white paper.
  const decoded = PNG.sync.read(image);
  return PNG.sync.write(decoded, {
    colorType: 2,
    bgColor: { red: 255, green: 255, blue: 255 },
  });
}
