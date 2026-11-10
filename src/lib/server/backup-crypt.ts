// Backup files leave the server only encrypted. Format: "SAFOBK1" | salt 16 | iv 12 | ciphertext | tag 16,
// AES-256-GCM with a key from scrypt(passphrase). The passphrase is kept off the server too.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

const MAGIC = Buffer.from("SAFOBK1");
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const key = (pass: string, salt: Buffer) => scryptSync(pass, salt, 32, SCRYPT);

export async function encryptFile(src: string, dest: string, pass: string) {
  if (pass.length < 16) throw new Error("BACKUP_PASSPHRASE is too short");
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(pass, salt), iv);
  const out = createWriteStream(dest, { mode: 0o600 });
  out.write(Buffer.concat([MAGIC, salt, iv]));
  await pipeline(createReadStream(src), cipher, out, { end: false });
  await new Promise<void>((ok, fail) => out.end(cipher.getAuthTag(), () => ok()).on("error", fail));
}

/** Reads an encrypted file (or its parts joined in order) and writes the original. */
export async function decryptFile(src: string, dest: string, pass: string) {
  const size = (await stat(src)).size;
  const fh = await open(src, "r");
  const head = Buffer.alloc(MAGIC.length + 28);
  const tag = Buffer.alloc(16);
  await fh.read(head, 0, head.length, 0);
  await fh.read(tag, 0, 16, size - 16);
  await fh.close();
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Bu Safo Kids zaxira fayli emas");
  const salt = head.subarray(MAGIC.length, MAGIC.length + 16);
  const iv = head.subarray(MAGIC.length + 16);
  const decipher = createDecipheriv("aes-256-gcm", key(pass, salt), iv);
  decipher.setAuthTag(tag);
  await pipeline(createReadStream(src, { start: head.length, end: size - 17 }), decipher, createWriteStream(dest, { mode: 0o600 }));
}

/** Telegram bots may send files up to 50 MB, so bigger files go in parts. */
export async function* chunks(file: string, size = 45 * 1024 * 1024) {
  let buf: Buffer[] = [];
  let len = 0;
  for await (const piece of createReadStream(file) as AsyncIterable<Buffer>) {
    let rest = piece;
    while (len + rest.length >= size) {
      const take = size - len;
      buf.push(rest.subarray(0, take));
      yield Buffer.concat(buf);
      buf = [];
      len = 0;
      rest = rest.subarray(take);
    }
    if (rest.length) {
      buf.push(rest);
      len += rest.length;
    }
  }
  if (len) yield Buffer.concat(buf);
}
