// A ZIP archive of finished files, for Libreria's batch export (user 2026-12-06: "più di una foto = un archivio zip", one
// download, no folder to pick). Stored, not deflated: the files are JPEGs, which deflate cannot shrink. The archive is a Blob
// made of the files' own Blobs plus small headers, so no file is copied (Chrome keeps large Blobs on disk, not in RAM). No
// ZIP64: an archive stays under ZIP_PART_MAX and the caller starts a new one past it (library.js exportAll).

/** Bytes per archive before the next one starts: under ZIP's 4 GiB offset limit, and a size every browser can download as
 * one Blob (2 GiB: a conservative choice, not measured). */
export const ZIP_PART_MAX = 2 ** 31;

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(bytes) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
/** MS-DOS date and time (local, 2 s steps), as ZIP stores them. */
function dos(d) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

/** An archive being filled: `await add(name, blob)`, then `size()` (bytes so far) and `blob()` (the .zip). */
export function zipWriter() {
  const parts = [], dir = [];
  let offset = 0;
  return {
    async add(name, blob) {
      const nm = new TextEncoder().encode(name), crc = crc32(new Uint8Array(await blob.arrayBuffer())), { time, date } = dos(new Date());
      const h = new DataView(new ArrayBuffer(30 + nm.length));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);   // version 2.0; UTF-8 names
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);   // method 0 (stored) at 8
      h.setUint32(18, blob.size, true); h.setUint32(22, blob.size, true); h.setUint16(26, nm.length, true);
      new Uint8Array(h.buffer).set(nm, 30);
      const c = new DataView(new ArrayBuffer(46 + nm.length));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true);
      c.setUint32(20, blob.size, true); c.setUint32(24, blob.size, true); c.setUint16(28, nm.length, true);
      c.setUint32(42, offset, true);
      new Uint8Array(c.buffer).set(nm, 46);
      parts.push(h.buffer, blob); dir.push(c.buffer);
      offset += h.byteLength + blob.size;
    },
    size: () => offset,
    count: () => dir.length,
    blob() {
      const dirSize = dir.reduce((s, b) => s + b.byteLength, 0), e = new DataView(new ArrayBuffer(22));
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, dir.length, true); e.setUint16(10, dir.length, true);
      e.setUint32(12, dirSize, true); e.setUint32(16, offset, true);
      return new Blob([...parts, ...dir, e.buffer], { type: 'application/zip' });
    },
  };
}
