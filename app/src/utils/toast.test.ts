import { currentToast, showToast, subscribeToToast } from './toast';

describe('showToast', () => {
  it('shows one at a time, the latest', () => {
    showToast({ icon: 'check', message: 'one' });
    showToast({ icon: 'archive', message: 'two' });
    expect(currentToast()?.message).toBe('two');
  });

  it('shows the same message again as a new toast', () => {
    showToast({ icon: 'check', message: 'same' });
    const before = currentToast();
    showToast({ icon: 'check', message: 'same' });
    expect(currentToast()?.id).not.toBe(before?.id);
  });

  it('only takes away its own toast', () => {
    const dismissFirst = showToast({ icon: 'check', message: 'one' });
    const dismissSecond = showToast({ icon: 'check', message: 'two' });
    dismissFirst();
    expect(currentToast()?.message).toBe('two');
    dismissSecond();
    expect(currentToast()).toBeNull();
  });

  it('tells subscribers until they leave', () => {
    let calls = 0;
    const leave = subscribeToToast(() => (calls += 1));
    const dismiss = showToast({ icon: 'check', message: 'one' });
    dismiss();
    leave();
    showToast({ icon: 'check', message: 'two' })();
    expect(calls).toBe(2);
  });
});
