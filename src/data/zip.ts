/** Lecture d'une archive .zip sans bibliothèque : table centrale + décompression native. */

export interface ZipEntry {
  name: string;
  bytes(): Promise<Uint8Array>;
}

/** Contenu protégé d'une archive, avec son champ « extra » (il décrit le chiffrement AES). */
export interface Sealed {
  data: Uint8Array;
  method: number;
  extra: DataView;
}

/** Retire la protection : rend le contenu compressé et sa méthode de compression. */
export type Unseal = (sealed: Sealed) => { data: Uint8Array; method: number };

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_ENTRY = 0x04034b50;

/** Au-delà, l'archive est refusée : un historique de mains n'atteint jamais cette taille une fois ouvert. */
const MAX_ENTRY = 200 * 1024 * 1024;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const isZip = (bytes: Uint8Array): boolean => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

export function readZip(bytes: Uint8Array, unseal?: Unseal): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END_OF_DIRECTORY) end--;
  if (end < 0) throw new Error("Archive .zip incomplète ou abîmée");

  const entries: ZipEntry[] = [];
  let at = view.getUint32(end + 16, true);
  for (let i = 0, count = view.getUint16(end + 10, true); i < count; i++) {
    if (view.getUint32(at, true) !== DIRECTORY_ENTRY) throw new Error("Archive .zip abîmée");
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const extra = new DataView(bytes.buffer, bytes.byteOffset + at + 46 + nameLength, extraLength);
    at += 46 + nameLength + extraLength + view.getUint16(at + 32, true);
    if (name.endsWith("/")) continue;
    entries.push({
      name,
      async bytes() {
        if (flags & 1 && !unseal) throw new Error("Archive protégée par un mot de passe");
        if (size > MAX_ENTRY) throw new Error("Fichier trop volumineux dans l'archive");
        if (view.getUint32(local, true) !== LOCAL_ENTRY) throw new Error("Archive .zip abîmée");
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        const stored = { data: bytes.subarray(start, start + packed), method };
        const opened = flags & 1 ? unseal!({ ...stored, extra }) : stored;
        if (opened.method === 0) return opened.data;
        if (opened.method === 8) return inflate(opened.data);
        throw new Error("Compression non prise en charge");
      },
    });
  }
  return entries;
}
