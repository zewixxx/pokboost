/**
 * Ouvre un export protégé par un mot de passe. Winamax ne publie pas le format de ses fichiers .dat :
 * on essaie les protections courantes (archive zip, OpenSSL), et seul un contenu reconnu comme un historique est gardé.
 */
import { createCipheriv, createDecipheriv, createHash, pbkdf2Sync } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { decodeText, roomOf } from "../src/core/parsers";
import { isZip, readZip, type Unseal } from "../src/data/zip";

export interface History {
  name: string;
  content: Uint8Array;
}

/* ── Archives zip ───────────────────────────────────────────────── */

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc32 = (crc: number, byte: number) => CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8);

/** Chiffrement d'origine des archives zip. */
function zipCrypto(data: Uint8Array, password: string): Uint8Array {
  let [a, b, c] = [0x12345678, 0x23456789, 0x34567890];
  const mix = (byte: number) => {
    a = crc32(a, byte);
    b = (Math.imul(b + (a & 0xff), 0x08088405) + 1) | 0;
    c = crc32(c, b >>> 24);
  };
  for (const byte of Buffer.from(password)) mix(byte);
  const clear = data.map((byte) => {
    const key = (c | 2) & 0xffff;
    const out = byte ^ ((Math.imul(key, key ^ 1) >>> 8) & 0xff);
    mix(out);
    return out;
  });
  // Les douze premiers octets sont du remplissage aléatoire.
  return clear.subarray(12);
}

/** Chiffrement AES des archives zip (norme WinZip). `strength` : 1, 2 ou 3 pour 128, 192 ou 256 bits. */
function zipAes(data: Uint8Array, strength: number, password: string): Uint8Array {
  const size = 8 + strength * 8;
  const salt = data.subarray(0, size / 2);
  const keys = pbkdf2Sync(password, salt, 1000, size * 2 + 2, "sha1");
  if (!keys.subarray(-2).equals(data.subarray(salt.length, salt.length + 2))) throw new Error("Mot de passe refusé");
  const body = data.subarray(salt.length + 2, data.length - 10);
  // Le compteur de cette norme avance dans l'autre sens que celui de Node : on chiffre donc les compteurs nous-mêmes.
  const counters = Buffer.alloc(Math.ceil(body.length / 16) * 16);
  for (let i = 0; i < counters.length; i += 16) counters.writeUInt32LE(i / 16 + 1, i);
  const stream = createCipheriv(`aes-${size * 8}-ecb`, keys.subarray(0, size), null).update(counters);
  return body.map((byte, i) => byte ^ stream[i]);
}

const AES = 99;

const unsealWith =
  (password: string): Unseal =>
  ({ data, method, extra }) => {
    if (method !== AES) return { data: zipCrypto(data, password), method };
    for (let at = 0; at + 4 <= extra.byteLength; at += 4 + extra.getUint16(at + 2, true))
      if (extra.getUint16(at, true) === 0x9901) return { data: zipAes(data, extra.getUint8(at + 8), password), method: extra.getUint16(at + 9, true) };
    throw new Error("Archive .zip abîmée");
  };

/* ── Fichiers « openssl enc » ───────────────────────────────────── */

function derive(password: string, salt: Uint8Array, digest: string, size: number): Buffer {
  let keys = Buffer.alloc(0);
  for (let block = Buffer.alloc(0); keys.length < size; keys = Buffer.concat([keys, block])) block = createHash(digest).update(block).update(password).update(salt).digest();
  return keys;
}

function* openSsl(data: Buffer, password: string): Generator<Buffer> {
  if (data.toString("latin1", 0, 8) !== "Salted__") return;
  const salt = data.subarray(8, 16);
  for (const size of [32, 16])
    for (const keys of [derive(password, salt, "sha256", size + 16), derive(password, salt, "md5", size + 16), pbkdf2Sync(password, salt, 10_000, size + 16, "sha256")])
      try {
        const decipher = createDecipheriv(`aes-${size * 8}-cbc`, keys.subarray(0, size), keys.subarray(size, size + 16));
        yield Buffer.concat([decipher.update(data.subarray(16)), decipher.final()]);
      } catch {
        // Mauvaise clé : on passe à la suivante.
      }
}

/* ── Contenu ────────────────────────────────────────────────────── */

const isHistory = (content: Uint8Array) => roomOf(decodeText(content.subarray(0, 4096))) !== null;

async function historiesIn(data: Buffer, password: string): Promise<History[]> {
  if (data[0] === 0x1f && data[1] === 0x8b) return historiesIn(gunzipSync(data), password);
  if (!isZip(data)) return isHistory(data) ? [{ name: "export.txt", content: data }] : [];
  const found: History[] = [];
  for (const entry of readZip(data, unsealWith(password))) {
    const content = await entry.bytes().catch(() => null);
    if (content && isHistory(content)) found.push({ name: entry.name, content });
  }
  return found;
}

/** Historiques contenus dans l'export, ou une liste vide si rien de lisible n'en sort. */
export async function unlock(data: Buffer, password: string): Promise<History[]> {
  for (const candidate of [data, ...openSsl(data, password)]) {
    const found = await historiesIn(candidate, password).catch(() => []);
    if (found.length) return found;
  }
  return [];
}
