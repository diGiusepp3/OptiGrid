import assert from 'node:assert/strict';
import test from 'node:test';
import { validatedPhotoQuestionHash } from './photo-question-cache.ts';

test('photo question key ignores ordering and duplicate photo records', () => {
  assert.equal(
    validatedPhotoQuestionHash(['photo-b', 'photo-a', 'photo-a'], 'Hoeveel binnenunits?'),
    validatedPhotoQuestionHash(['photo-a', 'photo-b'], 'Hoeveel binnenunits?'),
  );
});

test('photo question key normalizes letter case and punctuation', () => {
  assert.equal(
    validatedPhotoQuestionHash(['photo-a'], 'Hoeveel binnenunits?'),
    validatedPhotoQuestionHash(['photo-a'], 'HOEVEEL binnenunits'),
  );
});

test('photo question key requires an exact photo set and matching question', () => {
  const expected = validatedPhotoQuestionHash(['photo-a', 'photo-b'], 'Hoeveel binnenunits?');
  assert.notEqual(expected, validatedPhotoQuestionHash(['photo-a'], 'Hoeveel binnenunits?'));
  assert.notEqual(expected, validatedPhotoQuestionHash(['photo-a', 'photo-b'], 'Is er een stopcontact?'));
});

test('photo question cache is disabled without photos or a meaningful question', () => {
  assert.equal(validatedPhotoQuestionHash([], 'Hoeveel binnenunits?'), null);
  assert.equal(validatedPhotoQuestionHash(['photo-a'], '!?'), null);
});
