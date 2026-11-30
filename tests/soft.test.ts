import { expect, test } from 'vitest';
import { softText } from '../src/export/soft';

test('a picture that is no finer than the Earth\'s picture says nothing', () => {
  expect(softText({ factor: 0.8, share: 0 }, 0, 'the Earth')).toBeNull();
  // Nor one that is finer by too little to see.
  expect(softText({ factor: 1.04, share: 1 }, 0, 'the Earth')).toBeNull();
});

test('one that is finer says over how much of the map, and by how much at the worst', () => {
  expect(softText({ factor: 1.21, share: 1 }, 0, 'the Earth')).toBe('The picture of the Earth is coarser than this export over all of the map, by up to 1.2 times.');
  expect(softText({ factor: 8.11, share: 0.731 }, 0, 'the Earth')).toBe('The picture of the Earth is coarser than this export over 73% of the map, by up to 8.1 times.');
  // A sliver is still some of the map, and not none of it.
  expect(softText({ factor: 5.36, share: 0.004 }, 0, 'the Earth')).toBe('The picture of the Earth is coarser than this export over 1% of the map, by up to 5.4 times.');
});

test('where a map stretches without end, it is not said by how many hundred times', () => {
  expect(softText({ factor: 1283.2, share: 0.84 }, 0, 'the Earth')).toBe('The picture of the Earth is coarser than this export over 84% of the map, by more than 20 times at its most stretched.');
});

test('tiles that did not come are said, with or without the rest', () => {
  expect(softText({ factor: 0.8, share: 0 }, 3, 'the Earth')).toBe('3 tiles of the picture of the Earth could not be fetched, and it is coarser where they are.');
  expect(softText({ factor: 0.8, share: 0 }, 1, 'the Earth')).toBe('1 tile of the picture of the Earth could not be fetched, and it is coarser where it is.');
  expect(softText({ factor: 2, share: 0.5 }, 3, 'the Earth')).toBe('The picture of the Earth is coarser than this export over 50% of the map, by up to 2 times. 3 tiles of the picture of the Earth could not be fetched, and it is coarser where they are.');
});

test('of a drawing it says how large the picture in it is, before anything else', () => {
  expect(softText({ factor: 0.8, share: 0 }, 0, 'the Earth', 4096)).toBe('In a drawing the Earth is a picture 4,096 pixels across.');
  expect(softText({ factor: 2, share: 0.5 }, 0, 'the Earth', 4096)).toBe('In a drawing the Earth is a picture 4,096 pixels across. The picture of the Earth is coarser than this export over 50% of the map, by up to 2 times.');
});

test('of another world it says the same of that world, by its name', () => {
  expect(softText({ factor: 2, share: 0.5 }, 1, 'Mars', 4096)).toBe(
    'In a drawing Mars is a picture 4,096 pixels across. The picture of Mars is coarser than this export over 50% of the map, by up to 2 times. 1 tile of the picture of Mars could not be fetched, and it is coarser where it is.',
  );
  expect(softText({ factor: 1.21, share: 1 }, 0, 'the Moon')).toBe('The picture of the Moon is coarser than this export over all of the map, by up to 1.2 times.');
});
