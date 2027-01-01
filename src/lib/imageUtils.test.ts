import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCoverImageUrl,
  isAllowedImageFile,
  MAX_PROPERTY_IMAGES,
  normalizeCoverImages,
  removeImageById,
  replaceImageById,
  setCoverImageById,
  validateImageBatch,
} from './imageUtils.ts';
import type { PropertyImageItem } from '../types/domain.ts';

function makeImg(id: string, isCover = false): PropertyImageItem {
  return {
    id,
    url: `https://example.com/${id}.webp`,
    isCover,
    name: `${id}.webp`,
    sizeBytes: 120_000,
    contentType: 'image/webp',
    createdAt: '2026-01-01T00:00:00Z',
  };
}

test('accepts JPG, JPEG, PNG, and WebP files under 10 MB', () => {
  assert.equal(isAllowedImageFile({ name: 'a.jpg', type: 'image/jpeg', size: 1000 }).ok, true);
  assert.equal(isAllowedImageFile({ name: 'b.jpeg', type: 'image/jpeg', size: 1000 }).ok, true);
  assert.equal(isAllowedImageFile({ name: 'c.png', type: 'image/png', size: 1000 }).ok, true);
  assert.equal(isAllowedImageFile({ name: 'd.webp', type: 'image/webp', size: 1000 }).ok, true);
});

test('rejects unsupported file types and oversized files', () => {
  assert.equal(isAllowedImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 1000 }).ok, false);
  assert.equal(isAllowedImageFile({ name: 'anim.gif', type: 'image/gif', size: 1000 }).ok, false);
  assert.equal(isAllowedImageFile({ name: 'huge.jpg', type: 'image/jpeg', size: 12 * 1024 * 1024 }).ok, false);
  assert.equal(isAllowedImageFile({ name: 'empty.png', type: 'image/png', size: 0 }).ok, false);
});

test('enforces maximum of 10 images per property', () => {
  const incoming = Array.from({ length: 5 }, (_, i) => ({
    name: `photo_${i}.jpg`,
    type: 'image/jpeg',
    size: 50_000,
  }));
  const res = validateImageBatch(incoming, 8);
  assert.equal(res.accepted.length, 2);
  assert.equal(res.errors.length, 1);

  const full = validateImageBatch(incoming, MAX_PROPERTY_IMAGES);
  assert.equal(full.accepted.length, 0);
  assert.equal(full.errors.length, 1);
});

test('cover image defaults to first image and stays unique', () => {
  const normalized = normalizeCoverImages([makeImg('1'), makeImg('2'), makeImg('3')]);
  assert.equal(normalized[0].isCover, true);
  assert.equal(normalized[1].isCover, false);

  const switched = setCoverImageById(normalized, '2');
  assert.equal(switched.filter((i) => i.isCover).length, 1);
  assert.equal(getCoverImageUrl(switched), 'https://example.com/2.webp');
});

test('removing cover image promotes first remaining image', () => {
  const imgs = normalizeCoverImages([makeImg('1', true), makeImg('2'), makeImg('3')]);
  const afterRemove = removeImageById(imgs, '1');
  assert.equal(afterRemove.length, 2);
  assert.equal(afterRemove[0].id, '2');
  assert.equal(afterRemove[0].isCover, true);
});

test('replacing image preserves slot id and cover flag', () => {
  const imgs = normalizeCoverImages([makeImg('1', false), makeImg('2', true)]);
  const replaced = replaceImageById(imgs, '2', makeImg('new', false));
  assert.equal(replaced[1].id, '2');
  assert.equal(replaced[1].isCover, true);
  assert.equal(replaced[1].url, 'https://example.com/new.webp');
});
