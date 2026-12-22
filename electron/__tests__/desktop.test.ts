// @vitest-environment node
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { deflateRawSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IPOKER_CASH, STARS_ZOOM, UNIBET_CASH, WINAMAX_CASH } from "../../src/core/__tests__/samples";
import { Folders } from "../folders";
import { findHistories, ownerOf } from "../histories";
import { fileFor, serve } from "../site";
import { unlock } from "../unlock";
import { isNewer } from "../updates";
import { openExport, winamaxLink } from "../winamax";

let root: string;
const at = (...parts: string[]) => path.join(root, ...parts);
const put = (content: string | Uint8Array, ...parts: string[]) => {
  mkdirSync(path.dirname(at(...parts)), { recursive: true });
  writeFileSync(at(...parts), content);
  return at(...parts);
};
beforeEach(() => (root = mkdtempSync(path.join(tmpdir(), "pokboost-"))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("recherche des historiques", () => {
  it("trouve les dossiers des logiciels de poker avec leur pseudo, et ignore le reste", async () => {
    put(WINAMAX_CASH, "Roaming", "winamax", "documents", "accounts", "Léa", "history", "a.txt");
    put(WINAMAX_CASH, "Roaming", "winamax", "documents", "accounts", "Léa", "history", "2026", "b.txt");
    put("journal du logiciel", "Roaming", "winamax", "logs", "log.txt");
    put(STARS_ZOOM, "Local", "PokerStars.FR", "HandHistory", "hero", "c.txt");
    put(STARS_ZOOM, "Documents", "Photos", "d.txt");
    put(WINAMAX_CASH, "Downloads", "export", "e.txt");
    const found = await findHistories({ programs: [at("Roaming"), at("Local"), at("Documents"), at("absent")], open: [at("Downloads")] });
    expect(found.map(({ room, account, dir, files }) => [room, account, path.relative(root, dir).replaceAll("\\", "/"), files])).toEqual([
      ["Winamax", "Léa", "Roaming/winamax/documents/accounts/Léa/history", 2],
      ["PokerStars", "hero", "Local/PokerStars.FR/HandHistory/hero", 1],
      ["Winamax", null, "Downloads/export", 1],
    ]);
  });

  it("trouve les mains du réseau iPoker et d'Unibet, rangées autrement", async () => {
    put(IPOKER_CASH, "Local", "PMU Poker", "data", "Léa", "History", "Data", "Tables", "7000000001.xml");
    put(IPOKER_CASH, "Local", "PMU Poker", "data", "Léa", "History", "Data", "Tournaments", "7000000002.xml");
    put("<config/>", "Local", "PMU Poker", "data", "missions", "reglages.xml");
    put(UNIBET_CASH, "Documents", "Unibet Poker", "History", "Exports", "Automatic", "H1.txt");
    const found = await findHistories({ programs: [at("Local"), at("Documents")], open: [] });
    expect(found.map(({ room, account, dir, files }) => [room, account, path.relative(root, dir).replaceAll("\\", "/"), files])).toEqual([
      ["Réseau iPoker", "Léa", "Local/PMU Poker/data/Léa/History/Data", 2],
      ["Unibet", null, "Documents/Unibet Poker/History/Exports", 1],
    ]);
  });

  it("reste simple quand rien n'indique le pseudo", () => {
    expect(ownerOf(path.join("D:", "mains"))).toEqual({ dir: path.join("D:", "mains"), account: null });
    expect(ownerOf(path.join("x", "history", "2026-01"))).toEqual({ dir: path.join("x", "history"), account: null });
  });
});

describe("lecture du disque", () => {
  it("ne lit que les historiques des dossiers autorisés, et s'en souvient", async () => {
    const hand = put(WINAMAX_CASH, "mains", "sous-dossier", "a.txt");
    put("x", "mains", "photo.png");
    const secret = put("secret", "ailleurs", "secret.txt");
    const folders = new Folders(at("dossiers.json"));
    await expect(folders.list(at("mains"))).rejects.toThrow("non autorisé");
    await folders.allow(at("mains"));
    expect((await folders.list(at("mains"))).map((file) => file.name)).toEqual(["a.txt"]);
    expect(Buffer.from(await folders.read(hand)).toString()).toBe(WINAMAX_CASH);

    await expect(folders.read(secret)).rejects.toThrow("non autorisé");
    await expect(folders.read(at("mains", "..", "ailleurs", "secret.txt"))).rejects.toThrow("non autorisé");
    await expect(folders.read(at("mains", "photo.png"))).rejects.toThrow("pas un historique");
    expect(await new Folders(at("dossiers.json")).list(at("mains"))).toHaveLength(1);
  });
});

/* ── Archives protégées, fabriquées ici comme le ferait un logiciel d'archivage ── */

function zipWith(name: string, body: Uint8Array, method: number, size: number, extra: Uint8Array): Buffer {
  const label = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(1, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(size, 22);
  local.writeUInt16LE(label.length, 26);
  local.writeUInt16LE(extra.length, 28);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(1, 8);
  entry.writeUInt16LE(method, 10);
  entry.writeUInt32LE(body.length, 20);
  entry.writeUInt32LE(size, 24);
  entry.writeUInt16LE(label.length, 28);
  entry.writeUInt16LE(extra.length, 30);
  const start = local.length + label.length + extra.length + body.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(start, 16);
  return Buffer.concat([local, label, extra, body, entry, label, extra, end]);
}

function aesZip(text: string, password: string): Buffer {
  const salt = randomBytes(16);
  const keys = pbkdf2Sync(password, salt, 1000, 66, "sha1");
  const clear = deflateRawSync(text);
  const body = Buffer.alloc(clear.length);
  for (let i = 0; i < clear.length; i += 16) {
    const counter = Buffer.alloc(16);
    counter.writeUInt32LE(i / 16 + 1);
    const pad = createCipheriv("aes-256-ecb", keys.subarray(0, 32), null).update(counter);
    for (let k = i; k < Math.min(i + 16, clear.length); k++) body[k] = clear[k] ^ pad[k - i];
  }
  const extra = Buffer.from([0x01, 0x99, 7, 0, 2, 0, 0x41, 0x45, 3, 8, 0]);
  return zipWith("mains/a.txt", Buffer.concat([salt, keys.subarray(-2), body, Buffer.alloc(10)]), 99, text.length, extra);
}

describe("export protégé", () => {
  const sealed = (digest: string) => {
    const salt = randomBytes(8);
    let keys = Buffer.alloc(0);
    for (let block = Buffer.alloc(0); keys.length < 48; keys = Buffer.concat([keys, block])) block = createHash(digest).update(Buffer.concat([block, Buffer.from("sésame"), salt])).digest();
    const cipher = createCipheriv("aes-256-cbc", keys.subarray(0, 32), keys.subarray(32, 48));
    return Buffer.concat([Buffer.from("Salted__"), salt, cipher.update(gzipSync(WINAMAX_CASH)), cipher.final()]);
  };

  it("ouvre le chiffrement d'origine des archives zip", async () => {
    // Contenu chiffré par une autre bibliothèque (adm-zip), pour ne pas se vérifier soi-même.
    const body = "Z3viAc2EmfTLhIuyYY0X14jCUHNlxvtfcLmL9EW2MiDEvY3RDwvgU7np3hQ6A70W00J1q0znYdkqg7H9t0BFP0S+6Bqm1xF/Gsa/i5ELrQxFuKglZ5EKo4k8wBDEYbzj8AaMJy3dTFV8vf0Gl+C9FbFej3JFFP/01eXGXb4=";
    const data = zipWith("a.txt", Buffer.from(body, "base64"), 8, 624, new Uint8Array());
    const [history] = await unlock(data, "sésame");
    expect(Buffer.from(history.content).toString()).toBe("Winamax Poker - CashGame - HandId: #1-2-3 - Holdem no limit (0.01€/0.02€) - 2026/01/02 19:05:00 UTC\n".repeat(6));
    expect(await unlock(data, "autre")).toEqual([]);
  });

  it("ouvre l'AES des archives zip et les fichiers OpenSSL, avec le bon mot de passe seulement", async () => {
    for (const data of [aesZip(WINAMAX_CASH, "sésame"), sealed("sha256"), sealed("md5")]) {
      const [history] = await unlock(data, "sésame");
      expect(Buffer.from(history.content).toString()).toBe(WINAMAX_CASH);
      expect(await unlock(data, "autre")).toEqual([]);
    }
    expect(await unlock(randomBytes(4096), "sésame")).toEqual([]);
  });

  it("range les mains extraites dans un dossier, sans garder le mot de passe", async () => {
    const tools = { folder: at("exports"), request: vi.fn(), choose: async () => put(aesZip(WINAMAX_CASH, "sésame"), "export.dat") };
    const { ok, dir } = await openExport({ password: " sésame " }, tools);
    expect(ok).toBe(true);
    expect(readFileSync(path.join(dir!, "1-a.txt"), "utf8")).toBe(WINAMAX_CASH);
    expect(tools.request).not.toHaveBeenCalled();
    const failed = await openExport({ password: "autre" }, tools);
    expect(failed).toMatchObject({ ok: false, dir: null });
    expect(failed.message).toContain("Import des mains");
  });

  it("ne télécharge que depuis winamax.fr", async () => {
    expect(winamaxLink(" https://dl.winamax.fr/hh/a.dat ")).toBe("https://dl.winamax.fr/hh/a.dat");
    for (const link of ["http://winamax.fr/a", "https://winamax.fr.exemple.com/a", "https://fauxwinamax.fr/a", "file:///c:/a", "bonjour"]) expect(winamaxLink(link)).toBeNull();
    const request = vi.fn(async () => new Response(null, { status: 410 }));
    const tools = { folder: at("exports"), request, choose: async () => null };
    expect((await openExport({ url: "https://exemple.com/a.dat", password: "x" }, tools)).ok).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect((await openExport({ url: "https://dl.winamax.fr/a.dat", password: "x" }, tools)).message).toContain("expiré");
  });
});

describe("interface servie par l'application", () => {
  it("reste dans son dossier et annonce le bon type", async () => {
    put("<p>bonjour</p>", "dist", "index.html");
    put("secret", "secret.txt");
    const page = await serve(at("dist"), "app://projet-pok/");
    expect([page.status, page.headers.get("content-type"), await page.text()]).toEqual([200, "text/html; charset=utf-8", "<p>bonjour</p>"]);
    expect((await serve(at("dist"), "app://projet-pok/absent.js")).status).toBe(404);
    for (const url of ["app://projet-pok/%2e%2e%2fsecret.txt", "app://projet-pok/..%5csecret.txt", "app://projet-pok/%"]) expect(fileFor(at("dist"), url), url).toBeNull();
    // Celle-ci est ramenée à la racine par la lecture de l'adresse elle-même.
    expect((await serve(at("dist"), "app://projet-pok/../secret.txt")).status).toBe(404);
  });
});

describe("mises à jour", () => {
  it("compare les versions nombre par nombre", () => {
    expect([isNewer("1.2.0", "1.1.9"), isNewer("v1.10.0", "1.9.0"), isNewer("1.0.0", "1.0.0"), isNewer("0.9.9", "1.0.0")]).toEqual([true, true, false, false]);
  });
});
