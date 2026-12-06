import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { listCompleteBloxOffers, readCompleteBloxOffer } from './blox-offer-store.ts';

const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function putPackage(root: string, offerId: string, storageHash: string, statusId = 4) {
  const directory = path.join(root, offerId, storageHash);
  await mkdir(directory, { recursive: true });
  const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
  const files: Record<string, Buffer> = {
    'offerte.json': Buffer.from(JSON.stringify({ id: Number(offerId), offerStatus: { id: statusId }, offerType: { id: 5 } })),
    'technisch.json': Buffer.from(JSON.stringify({ model: 'Climate 3000i' })),
    'bijlagen.json': Buffer.from(JSON.stringify([{ id: 42, ownerId: Number(offerId), tableName: 'Offer', isImage: true, fileSize: image.length, fileName: 'werf.png' }])),
    'offerte.pdf': Buffer.from('%PDF-1.7\nminimal fixture'),
    'origineel-42.image': image,
  };
  for (const [filename, bytes] of Object.entries(files)) await writeFile(path.join(directory, filename), bytes);
  await writeFile(path.join(directory, 'complete.json'), JSON.stringify({
    complete: true,
    adjusted: false,
    files: {
      offerte: { bytes: files['offerte.json'].length, sha256: digest(files['offerte.json']) },
      technisch: { bytes: files['technisch.json'].length, sha256: digest(files['technisch.json']) },
      bijlagen: { bytes: files['bijlagen.json'].length, sha256: digest(files['bijlagen.json']) },
      pdf: { bytes: files['offerte.pdf'].length, sha256: digest(files['offerte.pdf']) },
      'origineel-42': { bytes: image.length, sha256: digest(image) },
    },
  }));
  return { directory, image };
}

test('only a complete, validated winning offer with intact attachments is importable', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'optigrid-blox-'));
  try {
    const complete = await putPackage(root, '142114', 'a'.repeat(64));
    await putPackage(root, '142115', 'b'.repeat(64), 11);
    const partialDir = path.join(root, '142116', 'c'.repeat(64));
    await mkdir(partialDir, { recursive: true });
    const offers = await listCompleteBloxOffers(root);
    assert.deepEqual(offers.map((offer) => offer.offerId), ['142114']);

    const loaded = await readCompleteBloxOffer(root, '142114', 'a'.repeat(64));
    assert.equal(loaded?.offerId, '142114');
    assert.equal(loaded?.attachments.length, 1);
    assert.deepEqual(loaded?.attachments[0].original, complete.image);
    assert.equal(loaded?.technical && (loaded.technical as any).model, 'Climate 3000i');

    await writeFile(path.join(complete.directory, 'origineel-42.image'), Buffer.from('tampered!!'));
    assert.equal(await readCompleteBloxOffer(root, '142114', 'a'.repeat(64)), null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('source field extraction matches explicit customer paths and never substitutes unrelated names', async () => {
  const { findBloxScalar, findBloxStringList, findBloxOfferLocation } = await import('./blox-offer-store.ts');
  const payload = {
    customer: { name: 'Test klant', email: 'klant@example.invalid' },
    salesperson: { name: 'Verkoper' },
    technical: { requiredMaterials: ['koperleiding', 'kabel'] },
  };
  assert.equal(findBloxScalar(payload, [/^(customername|clientname|contactname|name)$/i], /customer|client|contact|klant/i), 'Test klant');
  assert.deepEqual(findBloxStringList(payload, [/^(requiredresources|requiredmaterials)$/i]), ['koperleiding', 'kabel']);
  assert.deepEqual(findBloxOfferLocation({ address: { summary: 'Voorbeeldstraat 10', postal: '9690', city: 'Kluisbergen' } }), {
    installationAddress: 'Voorbeeldstraat 10', postalCode: '9690', city: 'Kluisbergen',
  });
});
