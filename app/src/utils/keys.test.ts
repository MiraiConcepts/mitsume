import { isComposing, letterOf } from './keys';

describe('letterOf', () => {
  it('goes by the key where the letter is not Latin', () => {
    expect(letterOf({ key: 'я', code: 'KeyZ' })).toBe('z');
    expect(letterOf({ key: 'Ζ', code: 'KeyZ' })).toBe('z');
  });
  it('goes by the letter where it is, wherever its key is', () => {
    // Dvorak, and AZERTY.
    expect(letterOf({ key: 'k', code: 'KeyV' })).toBe('k');
    expect(letterOf({ key: 'Z', code: 'KeyW' })).toBe('z');
  });
  it('leaves other keys be', () => {
    expect(letterOf({ key: 'Backspace', code: 'Backspace' })).toBe('backspace');
    expect(letterOf({ key: 'é', code: 'Digit2' })).toBe('é');
  });
});

describe('isComposing', () => {
  it('knows both ways to say so', () => {
    expect(isComposing({ isComposing: true })).toBe(true);
    expect(isComposing({ keyCode: 229 })).toBe(true);
    expect(isComposing({ keyCode: 27 })).toBe(false);
  });
});
