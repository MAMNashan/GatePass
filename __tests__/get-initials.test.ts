import { getInitials } from '../src/utils/get-initials';

describe('getInitials', () => {
  test.each([
    ['Alex Perera (Sample)', 'AP'],
    ['maya silva fernando', 'MS'],
    ['Liam', 'L'],
    ['   ', ''],
  ])('returns initials for "%s"', (name, expected) => {
    expect(getInitials(name)).toBe(expected);
  });
});
