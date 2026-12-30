/**
 * Zero-dependency pure browser PKZIP builder (STORE method 0, uncompressed).
 * Avoids node:zlib so ForeFlight Content Pack .zip exports run directly inside
 * static browsers (GitHub Pages). Includes CRC-32 and zip-slip path rejection.
 */

export interface BrowserZipEntry {
  name: string;
  content: string | Uint8Array;
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32Bytes(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeU16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true);
}

function writeU32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true);
}

export function buildBrowserZipBytes(entries: BrowserZipEntry[]): Uint8Array {
  if (entries.length > 0xffff) {
    throw new Error("PKZIP archive exceeds maximum 65535 entries.");
  }
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    if (
      !entry.name ||
      entry.name.startsWith("/") ||
      entry.name.includes("\\") ||
      entry.name.includes("..") ||
      entry.name.includes("\0")
    ) {
      throw new Error(`Unsafe zip entry path: ${entry.name}`);
    }

    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      typeof entry.content === "string"
        ? encoder.encode(entry.content)
        : entry.content;
    const crc = crc32Bytes(dataBytes);

    // Local file header (30 bytes)
    const localHeader = new Uint8Array(30);
    const lv = new DataView(localHeader.buffer);
    writeU32(lv, 0, 0x04034b50); // signature
    writeU16(lv, 4, 20); // version needed
    writeU16(lv, 6, 0x0800); // UTF-8 filename flag
    writeU16(lv, 8, 0); // STORE (uncompressed)
    writeU16(lv, 10, 0); // mod time
    writeU16(lv, 12, 0); // mod date
    writeU32(lv, 14, crc);
    writeU32(lv, 18, dataBytes.length); // compressed size
    writeU32(lv, 22, dataBytes.length); // uncompressed size
    writeU16(lv, 26, nameBytes.length);
    writeU16(lv, 28, 0); // extra length

    localChunks.push(localHeader, nameBytes, dataBytes);

    // Central directory header (46 bytes)
    const centralHeader = new Uint8Array(46);
    const cv = new DataView(centralHeader.buffer);
    writeU32(cv, 0, 0x02014b50); // signature
    writeU16(cv, 4, 20); // version made by
    writeU16(cv, 6, 20); // version needed
    writeU16(cv, 8, 0x0800); // UTF-8 flag
    writeU16(cv, 10, 0); // STORE
    writeU16(cv, 12, 0);
    writeU16(cv, 14, 0);
    writeU32(cv, 16, crc);
    writeU32(cv, 20, dataBytes.length);
    writeU32(cv, 24, dataBytes.length);
    writeU16(cv, 28, nameBytes.length);
    writeU16(cv, 30, 0);
    writeU16(cv, 32, 0);
    writeU16(cv, 34, 0);
    writeU16(cv, 36, 0);
    writeU32(cv, 38, 0);
    writeU32(cv, 42, offset);

    centralChunks.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeU32(ev, 0, 0x06054b50); // EOCD signature
  writeU16(ev, 4, 0);
  writeU16(ev, 6, 0);
  writeU16(ev, 8, entries.length);
  writeU16(ev, 10, entries.length);
  writeU32(ev, 12, centralSize);
  writeU32(ev, 16, offset);
  writeU16(ev, 20, 0);

  const totalLength = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of localChunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  for (const chunk of centralChunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  out.set(eocd, cursor);
  return out;
}
