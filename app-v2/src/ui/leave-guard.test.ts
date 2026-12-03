import { describe, it, expect } from 'vitest';
import { holdLeave, mayLeave } from './leave-guard';

describe('leave guard (DS-01)', () => {
  it('lets the dock leave when nothing is held', () => {
    expect(mayLeave()).toBe(true);
  });

  it('asks the held guard, and stops asking once it is let go', () => {
    let answer = false;
    const release = holdLeave(() => answer);
    expect(mayLeave()).toBe(false);
    answer = true;
    expect(mayLeave()).toBe(true);
    release();
    answer = false;
    expect(mayLeave()).toBe(true);
  });

  it('an older guard let go late does not drop the newer one', () => {
    const releaseOld = holdLeave(() => true);
    const releaseNew = holdLeave(() => false);
    releaseOld();
    expect(mayLeave()).toBe(false);
    releaseNew();
    expect(mayLeave()).toBe(true);
  });
});
