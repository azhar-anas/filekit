import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectUrlRegistry } from '../../src/lib/memory';

describe('ObjectUrlRegistry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tracks URLs by scope and revokes single or entire scopes cleanly', () => {
    let seq = 0;
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:mock-${++seq}`);
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const registry = new ObjectUrlRegistry();
    const u1 = registry.create(new Blob(['a']), 'compress');
    const u2 = registry.create(new Blob(['b']), 'compress');
    const u3 = registry.create(new Blob(['c']), 'merge');

    expect(createSpy).toHaveBeenCalledTimes(3);
    expect(registry.count('compress')).toBe(2);
    expect(registry.count('merge')).toBe(1);
    expect(registry.count()).toBe(3);

    registry.revoke(u1, 'compress');
    expect(revokeSpy).toHaveBeenCalledWith(u1);
    expect(registry.count('compress')).toBe(1);

    registry.revokeScope('compress');
    expect(revokeSpy).toHaveBeenCalledWith(u2);
    expect(registry.count('compress')).toBe(0);
    expect(registry.count('merge')).toBe(1);

    registry.revokeAll();
    expect(revokeSpy).toHaveBeenCalledWith(u3);
    expect(registry.count()).toBe(0);
  });
});
