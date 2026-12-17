import { createKeeper } from './blob-keeper';

const setup = () => {
  const at = {
    time: 0,
    sync: true,
    fresh: [] as string[],
    server: ['a', 'A', 'b', 'B', 'big'],
    pending: [] as string[],
    inUse: { shown: ['a', 'b'], behind: ['A', 'B'], rest: ['big'] },
    asked: [] as string[],
    removed: [] as string[],
  };
  const here = new Set<string>();
  const run = createKeeper({
    inUse: () => at.inUse,
    stored: async () => [...here],
    keep: async (hash) => {
      at.asked.push(hash);
      if (!at.server.includes(hash)) return false;
      here.add(hash);
      return true;
    },
    forget: async (hash) => {
      if (!at.pending.includes(hash)) here.delete(hash);
    },
    remove: async (hash) => {
      at.removed.push(hash);
      here.delete(hash);
    },
    inSync: () => at.sync,
    isNew: (hash) => at.fresh.includes(hash),
    now: () => at.time,
  });
  return { at, here, run };
};

describe('createKeeper', () => {
  it('gets what is shown first, then originals, and no large file', async () => {
    const { at, run } = setup();
    await run();
    await run();
    expect(at.asked).toEqual(['a', 'b', 'A', 'B']);
  });

  it('asks again later for one the server has not got yet', async () => {
    const { at, here, run } = setup();
    at.server = ['a', 'A', 'B'];
    await run();
    at.server.push('b');
    await run();
    expect(here.has('b')).toBe(false);
    at.time = 60_000;
    await run();
    expect(here.has('b')).toBe(true);
  });

  it('deletes what was deleted elsewhere, once that is sure', async () => {
    const { at, here, run } = setup();
    await run();
    at.inUse = { shown: ['a'], behind: ['A'], rest: [] };
    await run();
    expect(here.has('B')).toBe(true);
    // Not in sync it could be back, and the wait starts over.
    at.time = 60_000;
    at.sync = false;
    await run();
    at.sync = true;
    await run();
    expect(here.has('B')).toBe(true);
    at.time = 120_000;
    await run();
    expect([...here].sort()).toEqual(['A', 'a']);
  });

  it('leaves be what is new here or waits to be uploaded', async () => {
    const { at, here, run } = setup();
    here.add('new').add('waiting');
    at.fresh = ['new'];
    at.pending = ['waiting'];
    for (at.time = 0; at.time < 300_000; at.time += 60_000) await run();
    expect(here.has('new') && here.has('waiting')).toBe(true);
  });

  it('takes back one deleted on its way here', async () => {
    const { at, run } = setup();
    let asked = 0;
    const { inUse } = at;
    Object.defineProperty(at, 'inUse', {
      get: () => (asked++ ? { shown: [], behind: [], rest: [] } : inUse),
    });
    at.server = ['a'];
    await run();
    expect(at.removed).toContain('a');
  });
});
