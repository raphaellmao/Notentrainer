// Gepacktes MusicXML (.mxl) ist eine ZIP-Datei. Hier nur das Nötigste: Verzeichnis lesen, eine Datei
// entpacken (gespeichert oder „deflate“ – mit der im Browser eingebauten DecompressionStream, auch in Node).

const u16 = (b, i) => b[i] | (b[i + 1] << 8);
const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

export const isZip = (bytes) => bytes.length > 4 && u32(bytes, 0) === 0x04034b50;

// Inhaltsverzeichnis: [{ name, method, size, offset }]
export function zipEntries(bytes) {
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65536); i--) {
    if (u32(bytes, i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('keine gültige ZIP-Datei');
  const count = u16(bytes, end + 10);
  let p = u32(bytes, end + 16);
  const entries = [];
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (u32(bytes, p) !== 0x02014b50) throw new Error('ZIP-Verzeichnis beschädigt');
    const method = u16(bytes, p + 10);
    const size = u32(bytes, p + 20);
    const nameLen = u16(bytes, p + 28);
    const extraLen = u16(bytes, p + 30);
    const commentLen = u16(bytes, p + 32);
    const offset = u32(bytes, p + 42);
    entries.push({ name: dec.decode(bytes.subarray(p + 46, p + 46 + nameLen)), method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readEntry(bytes, entry) {
  const p = entry.offset;
  if (u32(bytes, p) !== 0x04034b50) throw new Error('ZIP-Eintrag beschädigt');
  const start = p + 30 + u16(bytes, p + 26) + u16(bytes, p + 28);
  const data = bytes.subarray(start, start + entry.size);
  if (entry.method === 0) return data;
  if (entry.method === 8) return inflate(data);
  throw new Error('ZIP-Packverfahren wird nicht unterstützt');
}

// .mxl → MusicXML-Text: die Datei, die META-INF/container.xml nennt, sonst die erste .xml/.musicxml
export async function musicXmlFromMxl(bytes) {
  const entries = zipEntries(bytes);
  const text = async (e) => new TextDecoder('utf-8').decode(await readEntry(bytes, e));
  const container = entries.find((e) => e.name === 'META-INF/container.xml');
  let target = null;
  if (container) {
    const path = /full-path\s*=\s*"([^"]+)"/.exec(await text(container))?.[1];
    target = entries.find((e) => e.name === path);
  }
  target ??= entries.find((e) => /\.(musicxml|xml)$/i.test(e.name) && !e.name.startsWith('META-INF/'));
  if (!target) throw new Error('keine Noten in der .mxl-Datei gefunden');
  return text(target);
}
