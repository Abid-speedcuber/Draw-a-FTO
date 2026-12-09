export function createBMP32(canvas) {
  const w = canvas.width,
    h = canvas.height;
  const ctx = canvas.getContext("2d");
  const imgData = ctx.getImageData(0, 0, w, h).data;

  const fileHeaderSize = 14;
  const dibHeaderSize = 108;
  const pixelDataSize = w * h * 4;
  const fileSize = fileHeaderSize + dibHeaderSize + pixelDataSize;
  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  let o = 0;

  const u8 = (v) => {
    if (o >= fileSize) {
      console.error("[BMP] u8 overflow at o=", o, "fileSize=", fileSize);
      throw new RangeError("u8 overflow");
    }
    view.setUint8(o++, v);
  };
  const u16 = (v) => {
    view.setUint16(o, v, true);
    o += 2;
  };
  const u32 = (v) => {
    view.setUint32(o, v, true);
    o += 4;
  };
  const i32 = (v) => {
    view.setInt32(o, v, true);
    o += 4;
  };
  const zer = (n) => {
    for (let i = 0; i < n; i++) {
      view.setUint8(o, 0);
      o++;
    }
  };

  // ── File header (14 bytes) ──
  u8(0x42);
  u8(0x4d); // 'BM'
  u32(fileSize);
  u16(0);
  u16(0); // reserved
  u32(fileHeaderSize + dibHeaderSize);

  // ── BITMAPV4HEADER (108 bytes) ──
  u32(dibHeaderSize);
  i32(w);
  i32(-h); // negative = top-down row order
  u16(1); // color planes
  u16(32); // bits per pixel
  u32(3); // BI_BITFIELDS
  u32(pixelDataSize);
  i32(2835); // X pixels/meter
  i32(2835); // Y pixels/meter
  u32(0); // colors in table
  u32(0); // important colors
  u32(0x00ff0000); // R mask
  u32(0x0000ff00); // G mask
  u32(0x000000ff); // B mask
  u32(0xff000000); // A mask
  u32(0x57696e20); // color space 'Win '
  zer(36); // CIEXYZTRIPLE — 9 × FXPT2DOT30 (3 endpoints × 3 coords × 4 bytes)
  zer(12); // gamma R, G, B (3 × 4 bytes)

  // ── Pixel data (BGRA) ──
  for (let i = 0; i < w * h; i++) {
    const base = i * 4;
    u8(imgData[base + 2]); // B
    u8(imgData[base + 1]); // G
    u8(imgData[base + 0]); // R
    u8(imgData[base + 3]); // A
  }

  return new Blob([buf], { type: "image/bmp" });
}
