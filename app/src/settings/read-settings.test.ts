import { readSettings } from './read-settings';

describe('readSettings', () => {
  const defaults = { textSize: 'medium', crossOut: true };

  it('starts from the defaults', () => {
    expect(readSettings(null)).toEqual(defaults);
    expect(readSettings('{nope')).toEqual(defaults);
    expect(readSettings('null')).toEqual(defaults);
  });

  it('keeps what it knows and drops the rest', () => {
    expect(
      readSettings(
        '{"theme":"light","textSize":"huge","crossOut":false,"other":1}'
      )
    ).toEqual({ textSize: 'medium', crossOut: false });
  });
});
