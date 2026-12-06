import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, link, unlink, readdir } from 'node:fs/promises';
import path from 'node:path';

const protocol = 'optigrid-blox-import-v1';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const validId = (value) => /^[1-9]\d{0,14}$/.test(value);
const validKey = (value) => /^(offerte|technisch|bijlagen|pdf|(?:origineel|aangepast)-[1-9]\d{0,14})$/.test(value);
const httpError = (status, message) => Object.assign(new Error(message), { status });

async function readBody(req, limit) {
  const declaredLength = Number(req.headers['content-length'] || 0);
  if (declaredLength > limit) throw httpError(413, 'Bestand te groot');
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw httpError(413, 'Bestand te groot');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function parseJson(bytes) {
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    throw httpError(400, 'Ongeldige JSON');
  }
}

function jsonObject(bytes) {
  const value = parseJson(bytes);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw httpError(400, 'Object verwacht');
  }
  return value;
}

function isImage(bytes) {
  return bytes.length > 8 && (
    (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  );
}

function filename(key) {
  if (key === 'pdf') return 'offerte.pdf';
  if (/^(offerte|technisch|bijlagen)$/.test(key)) return `${key}.json`;
  return `${key}.image`;
}

function keyFromFilename(name) {
  if (name === 'offerte.pdf') return 'pdf';
  return name.replace(/\.(json|image)$/, '');
}

async function listFiles(directory) {
  const result = {};
  let names;
  try {
    names = await readdir(directory);
  } catch (error) {
    if (error.code === 'ENOENT') return result;
    throw error;
  }
  for (const name of names) {
    const key = keyFromFilename(name);
    if (!validKey(key) || filename(key) !== name) continue;
    const bytes = await readFile(path.join(directory, name));
    result[key] = { bytes: bytes.length, sha256: sha(bytes) };
  }
  return result;
}

async function writeOnce(directory, name, bytes) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const destination = path.join(directory, name);
  const temporary = path.join(directory, `.tmp-${randomUUID()}`);
  await writeFile(temporary, bytes, { mode: 0o600, flag: 'wx' });
  try {
    try {
      await link(temporary, destination);
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const previous = await readFile(destination);
      if (sha(previous) !== sha(bytes)) throw httpError(409, 'Revisieconflict');
      return false;
    }
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

function validateFile(key, bytes, offerId) {
  if (!bytes.length) throw httpError(400, 'Leeg bestand');
  if (key === 'pdf') {
    if (bytes.subarray(0, 5).toString() !== '%PDF-') throw httpError(400, 'PDF verwacht');
    return;
  }
  if (key.startsWith('origineel-') || key.startsWith('aangepast-')) {
    if (!isImage(bytes)) throw httpError(400, 'JPEG/PNG verwacht');
    return;
  }
  if (key === 'bijlagen') {
    const files = parseJson(bytes);
    if (!Array.isArray(files) || files.some((file) => (
      !file || String(file.ownerId) !== offerId || file.tableName !== 'Offer' || !validId(String(file.id))
    ))) throw httpError(400, 'Ongeldige bijlagen');
    return;
  }
  const offer = jsonObject(bytes);
  if (key === 'offerte' && (
    String(offer.id) !== offerId || offer.offerStatus?.id !== 4 || offer.offerType?.id !== 5
  )) throw httpError(400, 'Niet gewonnen airco-offerte');
}

/** @param {{ root?: string, token?: string, maxBytes?: number }} [options] */
export function createBloxImport({ root, token, maxBytes = 32 * 1024 * 1024 } = {}) {
  if (!root || !path.isAbsolute(root) || typeof token !== 'string' || token.length < 32) {
    throw new Error('Configureer een absoluut privépad en token van minstens 32 tekens');
  }

  const expectedTokenHash = Buffer.from(sha(token));
  let activeRequests = 0;

  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const reply = (status, value) => {
      res.statusCode = status;
      res.end(JSON.stringify({ protocol, ...value }));
    };

    const authorization = String(req.headers.authorization || '');
    const suppliedTokenHash = Buffer.from(sha(authorization.replace(/^Bearer /, '')));
    if (!authorization.startsWith('Bearer ') || !timingSafeEqual(expectedTokenHash, suppliedTokenHash)) {
      return reply(401, { error: 'Niet geautoriseerd' });
    }
    if (activeRequests >= 2) return reply(429, { error: 'Te veel aanvragen' });
    activeRequests += 1;

    try {
      const url = new URL(req.url, 'http://localhost');
      const parts = url.pathname.split('/').filter(Boolean);
      if (req.method === 'GET' && url.pathname === '/health') return reply(200, { ok: true });
      if (parts[0] !== 'offers' || !validId(parts[1] || '') || !/^[a-f0-9]{64}$/.test(parts[2] || '')) {
        throw httpError(404, 'Route onbekend');
      }

      const offerId = parts[1];
      const directory = path.join(root, offerId, parts[2]);
      if (req.method === 'GET' && parts.length === 3) {
        return reply(200, { files: await listFiles(directory) });
      }
      if (req.method === 'PUT' && parts.length === 5 && parts[3] === 'files' && validKey(parts[4])) {
        const key = parts[4];
        const bytes = await readBody(req, maxBytes);
        validateFile(key, bytes, offerId);
        const created = await writeOnce(directory, filename(key), bytes);
        return reply(200, { key, bytes: bytes.length, sha256: sha(bytes), created });
      }
      if (req.method === 'POST' && parts.length === 4 && parts[3] === 'complete') {
        const options = jsonObject(await readBody(req, 4096));
        const files = await listFiles(directory);
        const required = ['offerte', 'technisch', 'bijlagen', 'pdf'];
        if (!required.every((key) => files[key])) throw httpError(409, 'Basisbestanden ontbreken');
        const attachments = parseJson(await readFile(path.join(directory, 'bijlagen.json')));
        for (const attachment of attachments.filter((item) => item.isImage)) {
          const originalKey = `origineel-${attachment.id}`;
          required.push(originalKey);
          if (files[originalKey]?.bytes !== Number(attachment.fileSize)) {
            throw httpError(409, 'Originele foto ontbreekt of grootte wijkt af');
          }
          if (options.adjusted === true && attachment.hasAdjusted) required.push(`aangepast-${attachment.id}`);
        }
        if (!required.every((key) => files[key])) throw httpError(409, 'Foto ontbreekt');
        const marker = Buffer.from(JSON.stringify({
          complete: true,
          adjusted: options.adjusted === true,
          files: Object.fromEntries(required.map((key) => [key, files[key]])),
        }, null, 2));
        await writeOnce(directory, options.adjusted === true ? 'complete-adjusted.json' : 'complete.json', marker);
        return reply(200, { complete: true, files });
      }
      throw httpError(404, 'Route onbekend');
    } catch (error) {
      if (!res.destroyed && !res.writableEnded) {
        reply(error.status || 500, { error: error.status ? error.message : 'Interne opslagfout' });
      }
    } finally {
      activeRequests -= 1;
    }
  };
}
