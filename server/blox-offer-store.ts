import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const MAX_SOURCE_FILE_BYTES = 32 * 1024 * 1024;
const validId = (value: string) => /^[1-9]\d{0,14}$/.test(value);
const validHash = (value: string) => /^[a-f0-9]{64}$/.test(value);
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

export type BloxAttachment = {
  id: string;
  filename: string;
  mimeType: string;
  original: Buffer;
  adjusted?: Buffer;
};

export type CompleteBloxOffer = {
  offerId: string;
  sourceHash: string;
  adjusted: boolean;
  offer: Record<string, any>;
  technical: Record<string, any> | any[];
  attachmentManifest: any[];
  pdf: Buffer;
  attachments: BloxAttachment[];
};

function safeFilename(key: string): string {
  if (key === 'pdf') return 'offerte.pdf';
  if (/^(offerte|technisch|bijlagen)$/.test(key)) return `${key}.json`;
  return `${key}.image`;
}

function imageMime(bytes: Buffer): string | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  return null;
}

function jsonFile(bytes: Buffer, label: string): any {
  try { return JSON.parse(bytes.toString('utf8')); }
  catch { throw new Error(`Ongeldige ${label}-JSON in de centrale BLOX-opslag.`); }
}

async function readRegularFile(directory: string, name: string): Promise<Buffer | null> {
  const filePath = path.join(directory, name);
  try {
    const stat = await lstat(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_SOURCE_FILE_BYTES) return null;
    return await readFile(filePath);
  } catch (error: any) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

async function loadCompleteDirectory(root: string, offerId: string, hash: string): Promise<CompleteBloxOffer | null> {
  if (!validId(offerId) || !validHash(hash)) return null;
  const directory = path.join(root, offerId, hash);
  const adjustedMarkerBytes = await readRegularFile(directory, 'complete-adjusted.json');
  const markerBytes = adjustedMarkerBytes || await readRegularFile(directory, 'complete.json');
  if (!markerBytes) return null;
  let marker: any;
  try { marker = jsonFile(markerBytes, 'complete-marker'); } catch { return null; }
  if (marker?.complete !== true || !marker.files || typeof marker.files !== 'object') return null;
  const adjusted = Boolean(adjustedMarkerBytes);

  const bytesByKey = new Map<string, Buffer>();
  for (const [key, expected] of Object.entries(marker.files as Record<string, any>)) {
    if (!/^(offerte|technisch|bijlagen|pdf|(?:origineel|aangepast)-[1-9]\d{0,14})$/.test(key)) return null;
    const bytes = await readRegularFile(directory, safeFilename(key));
    if (!bytes || bytes.length !== Number(expected?.bytes) || sha256(bytes) !== expected?.sha256) return null;
    bytesByKey.set(key, bytes);
  }

  const offerBytes = bytesByKey.get('offerte');
  const technicalBytes = bytesByKey.get('technisch');
  const manifestBytes = bytesByKey.get('bijlagen');
  const pdf = bytesByKey.get('pdf');
  if (!offerBytes || !technicalBytes || !manifestBytes || !pdf || pdf.subarray(0, 5).toString() !== '%PDF-') return null;

  let offer: any;
  let technical: any;
  let attachmentManifest: any;
  try {
    offer = jsonFile(offerBytes, 'offerte');
    technical = jsonFile(technicalBytes, 'technische gegevens');
    attachmentManifest = jsonFile(manifestBytes, 'bijlagen');
  } catch { return null; }
  if (!offer || typeof offer !== 'object' || Array.isArray(offer)
    || String(offer.id) !== offerId || Number(offer.offerStatus?.id) !== 4 || Number(offer.offerType?.id) !== 5
    || !technical || typeof technical !== 'object' || !Array.isArray(attachmentManifest)) return null;

  const attachments: BloxAttachment[] = [];
  const requiredKeys = new Set(['offerte', 'technisch', 'bijlagen', 'pdf']);
  for (const item of attachmentManifest) {
    if (!item || String(item.ownerId) !== offerId || item.tableName !== 'Offer' || !validId(String(item.id))) return null;
    if (!item.isImage) continue;
    const id = String(item.id);
    const originalKey = `origineel-${id}`;
    requiredKeys.add(originalKey);
    const original = bytesByKey.get(originalKey);
    const mimeType = original && imageMime(original);
    if (!original || original.length !== Number(item.fileSize) || !mimeType) return null;
    let adjustedImage: Buffer | undefined;
    if (adjusted && item.hasAdjusted) {
      const adjustedKey = `aangepast-${id}`;
      requiredKeys.add(adjustedKey);
      adjustedImage = bytesByKey.get(adjustedKey);
      if (!adjustedImage || !imageMime(adjustedImage)) return null;
    }
    attachments.push({
      id,
      filename: String(item.fileName || item.filename || `werffoto-${id}`),
      mimeType,
      original,
      adjusted: adjustedImage,
    });
  }
  if ([...requiredKeys].some((key) => !bytesByKey.has(key))) return null;

  return { offerId, sourceHash: sha256(Buffer.from(`BLOX-OFFER:${offerId}`)), adjusted, offer, technical, attachmentManifest, pdf, attachments };
}

export async function listCompleteBloxOffers(root: string): Promise<Array<{ offerId: string; storageHash: string; sourceHash: string }>> {
  const latest = new Map<string, { offerId: string; storageHash: string; sourceHash: string; modified: number }>();
  let offerIds: any[];
  try { offerIds = await readdir(root, { withFileTypes: true }); }
  catch (error: any) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  for (const offerDir of offerIds) {
    if (!offerDir.isDirectory() || !validId(offerDir.name)) continue;
    const directories = await readdir(path.join(root, offerDir.name), { withFileTypes: true });
    for (const entry of directories) {
      if (!entry.isDirectory() || !validHash(entry.name)) continue;
      const directory = path.join(root, offerDir.name, entry.name);
      const adjustedMarker = await readRegularFile(directory, 'complete-adjusted.json');
      const markerName = adjustedMarker ? 'complete-adjusted.json' : 'complete.json';
      const markerBytes = adjustedMarker || await readRegularFile(directory, markerName);
      if (!markerBytes) continue;
      let marker: any;
      try { marker = jsonFile(markerBytes, 'complete-marker'); } catch { continue; }
      if (marker?.complete !== true || !marker.files || typeof marker.files !== 'object') continue;
      let structurallyComplete = true;
      for (const [key, expected] of Object.entries(marker.files as Record<string, any>)) {
        if (!/^(offerte|technisch|bijlagen|pdf|(?:origineel|aangepast)-[1-9]\d{0,14})$/.test(key) || !validHash(String(expected?.sha256 || ''))) {
          structurallyComplete = false; break;
        }
        try {
          const stat = await lstat(path.join(directory, safeFilename(key)));
          if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== Number(expected?.bytes)) structurallyComplete = false;
        } catch { structurallyComplete = false; }
        if (!structurallyComplete) break;
      }
      if (!structurallyComplete || !['offerte', 'technisch', 'bijlagen', 'pdf'].every((key) => marker.files[key])) continue;
      const offerBytes = await readRegularFile(directory, 'offerte.json');
      const manifestBytes = await readRegularFile(directory, 'bijlagen.json');
      const pdfBytes = await readRegularFile(directory, 'offerte.pdf');
      if (!offerBytes || !manifestBytes || !pdfBytes || pdfBytes.subarray(0, 5).toString() !== '%PDF-') continue;
      let offer: any;
      let manifest: any;
      try {
        offer = jsonFile(offerBytes, 'offerte');
        manifest = jsonFile(manifestBytes, 'bijlagen');
      } catch { continue; }
      if (String(offer?.id) !== offerDir.name || Number(offer?.offerStatus?.id) !== 4 || Number(offer?.offerType?.id) !== 5 || !Array.isArray(manifest)) continue;
      for (const attachment of manifest) {
        if (!attachment || String(attachment.ownerId) !== offerDir.name || attachment.tableName !== 'Offer' || !validId(String(attachment.id))) {
          structurallyComplete = false; break;
        }
        if (!attachment.isImage) continue;
        const original = marker.files[`origineel-${attachment.id}`];
        if (!original || Number(original.bytes) !== Number(attachment.fileSize)) { structurallyComplete = false; break; }
        if (adjustedMarker && attachment.hasAdjusted && !marker.files[`aangepast-${attachment.id}`]) { structurallyComplete = false; break; }
      }
      if (!structurallyComplete) continue;
      const stat = await lstat(path.join(directory, markerName));
      const item = { offerId: offerDir.name, storageHash: entry.name, sourceHash: sha256(Buffer.from(`BLOX-OFFER:${offerDir.name}`)), modified: stat.mtimeMs };
      const previous = latest.get(offerDir.name);
      if (!previous || item.modified > previous.modified) latest.set(offerDir.name, item);
    }
  }
  return [...latest.values()].sort((a, b) => Number(a.offerId) - Number(b.offerId))
    .map(({ modified: _modified, ...item }) => item);
}

export async function readCompleteBloxOffer(root: string, offerId: string, storageHash: string): Promise<CompleteBloxOffer | null> {
  return loadCompleteDirectory(root, offerId, storageHash);
}

function normalizeKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '').toLowerCase();
}

/** Finds explicitly named source values; no field is guessed from an unrelated scalar. */
export function findBloxScalar(value: unknown, keyPatterns: RegExp[], requiredPath?: RegExp): string {
  const matches: Array<{ score: number; value: string }> = [];
  const visit = (node: unknown, parts: string[], depth: number) => {
    if (depth > 8 || node === null || node === undefined) return;
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, [...parts, String(index)], depth + 1));
      return;
    }
    if (typeof node !== 'object') return;
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      const nextParts = [...parts, key];
      if (typeof child === 'string' || typeof child === 'number') {
        const pathText = normalizeKey(nextParts.join('.'));
        const keyText = normalizeKey(key);
        const matching = keyPatterns.findIndex((pattern) => pattern.test(keyText));
        const pathMatches = !requiredPath || requiredPath.test(pathText);
        const text = String(child).trim();
        if (matching >= 0 && pathMatches && text && text.length <= 500) {
          matches.push({ score: matching * 10 + Math.min(depth, 8), value: text });
        }
      } else {
        visit(child, nextParts, depth + 1);
      }
    }
  };
  visit(value, [], 0);
  matches.sort((a, b) => a.score - b.score);
  return matches[0]?.value || '';
}

/** Reads only explicit address fields used by the BLOX offer v0.3 export. */
export function findBloxOfferLocation(offer: unknown): { installationAddress: string; postalCode: string; city: string } {
  const record = offer && typeof offer === 'object' && !Array.isArray(offer)
    ? offer as Record<string, unknown>
    : {};
  const address = record.address && typeof record.address === 'object' && !Array.isArray(record.address)
    ? record.address as Record<string, unknown>
    : {};
  const scalar = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  return {
    installationAddress: scalar(address.summary) || findBloxScalar(offer, [/^(installationaddress|deliveryaddress|siteaddress|werfadres|streetaddress)$/i]),
    postalCode: scalar(address.postal) || findBloxScalar(offer, [/^(postalcode|zipcode|zip|postcode)$/i]),
    city: scalar(address.city) || findBloxScalar(offer, [/^(city|town|municipality|gemeente)$/i]),
  };
}

export function findBloxStringList(value: unknown, keyPatterns: RegExp[]): string[] {
  const found: string[] = [];
  const visit = (node: unknown, depth: number) => {
    if (depth > 8 || node === null || node === undefined) return;
    if (Array.isArray(node)) {
      for (const entry of node) {
        if (typeof entry === 'string' || typeof entry === 'number') {
          const text = String(entry).trim();
          if (text && text.length <= 180) found.push(text);
        } else visit(entry, depth + 1);
      }
      return;
    }
    if (typeof node !== 'object') return;
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      if (Array.isArray(child)) {
        if (keyPatterns.some((pattern) => pattern.test(normalizeKey(key)))) visit(child, depth + 1);
      } else if (child && typeof child === 'object') visit(child, depth + 1);
    }
  };
  visit(value, 0);
  return [...new Set(found)];
}

export function dataUrl(bytes: Buffer, mimeType: string): string {
  return `data:${mimeType};base64,${bytes.toString('base64')}`;
}

export function detectImageMime(bytes: Buffer): string | null { return imageMime(bytes); }
