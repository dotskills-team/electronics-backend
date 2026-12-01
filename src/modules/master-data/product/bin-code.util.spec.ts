import { parseBinCode } from './bin-code.util';

describe('parseBinCode', () => {
  it.each([
    ['A-1-1', 'A-1-1'],
    ['A-2-3', 'A-2-3'],
    ['Z-99-99', 'Z-99-99'],
    ['a-1-1', 'A-1-1'],
    [' b - 12 - 4 ', 'B-12-4'],
    ['C-01-07', 'C-1-7'],
    ['A-১-২', 'A-1-2'],
  ])('accepts %p as %p', (input, expected) => {
    expect(parseBinCode(input)?.code).toBe(expected);
  });

  it('splits the code into rack, shelf and bin', () => {
    expect(parseBinCode('A-2-3')).toEqual({
      code: 'A-2-3',
      rack: 'A',
      shelf: 2,
      bin: 3,
    });
  });

  it.each([
    '',
    'A',
    'A-1',
    'A-1-1-1',
    'AA-1-1',
    '1-1-1',
    'A-0-1',
    'A-1-0',
    'A-100-1',
    'A-1-100',
    'A_1_1',
    'A 1 1',
    'অ-1-1',
    'A-০-১',
  ])('rejects %p', (input) => {
    expect(parseBinCode(input)).toBeNull();
  });
});
