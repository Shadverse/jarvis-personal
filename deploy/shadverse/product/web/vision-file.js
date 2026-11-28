// Inspect dimensions before invoking a browser decoder. Full-resolution pixels
// can otherwise exhaust a mobile tab even when the compressed upload fits.
const headerLimit = 1024 * 1024;
const maxSide = 8192;
const maxPixels = 24_000_000;
const jpegFrames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function dimensions(bytes, type) {
  const data = new DataView(bytes.buffer);
  const ascii = (offset, size) => String.fromCharCode(...bytes.subarray(offset, offset + size));
  const little24 = (offset) => bytes[offset] + 256 * bytes[offset + 1] + 65536 * bytes[offset + 2];
  if (type === "image/png" && bytes.length >= 24 &&
    data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a && ascii(12, 4) === "IHDR") {
    return [data.getUint32(16), data.getUint32(20)];
  }
  if (type === "image/jpeg" && bytes.length >= 4 && data.getUint16(0) === 0xffd8) {
    for (let offset = 2; offset + 4 <= bytes.length;) {
      if (bytes[offset++] !== 0xff) return [];
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) return [];
      const size = data.getUint16(offset);
      if (size < 2 || offset + size > bytes.length) return [];
      if (jpegFrames.has(marker) && size >= 7)
        return [data.getUint16(offset + 5), data.getUint16(offset + 3)];
      offset += size;
    }
  }
  if (type === "image/webp" && bytes.length >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8X" && !(bytes[20] & 2)) return [little24(24) + 1, little24(27) + 1];
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const bits = data.getUint32(21, true);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
    if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a)
      return [data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff];
  }
  return [];
}

export async function validateVisionFile(file) {
  const [width, height] = dimensions(new Uint8Array(await file.slice(0, headerLimit).arrayBuffer()), file.type);
  const bounded = (size) => Number.isInteger(size) && size > 0 && size <= maxSide;
  if (!bounded(width) || !bounded(height) || width * height > maxPixels) throw Error("vision_image");
}

export async function decodeVisionFile(file) {
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(file); } catch { /* Use browser image decoding if bitmap decoding is unavailable. */ }
  }
  const result = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error("vision_image"));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = result;
  await image.decode();
  return image;
}
