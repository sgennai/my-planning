// @vitest-environment jsdom
// CQ-01: the popover of a routine item whose item disappears while it is open (removed on another device and pulled
// in, or retired elsewhere) says so, and shows the item again if it comes back. Before the fix the "not found" return
// came before the popover's hooks: React happens to tolerate a return before the first hook, so this passed then too;
// the popover now runs its hooks in full on every render, as React requires.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { RoutineItemPopover } from './RoutineItemPopover';

afterEach(cleanup);

const item = { id: 'act-1', title: 'Morning walk', start: '07:00', duration: 30, category: 'health', note: '' };
const props = (routine: { id: string }[]) => ({
  context: { itemId: 'act-1', date: '2026-12-03T09:00:00.000Z' },
  routine,
  overrides: {},
  onClose: () => {},
  onUpdateItem: () => {},
  onDeleteItem: () => {},
  onSetOverride: () => {},
});

describe('RoutineItemPopover', () => {
  it('shows the item while it exists', () => {
    render(<RoutineItemPopover {...props([item])} />);
    expect(screen.getByText('Morning walk')).toBeTruthy();
  });

  it('says the item is gone when it disappears while open, without failing', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(<RoutineItemPopover {...props([item])} />);
    expect(() => rerender(<RoutineItemPopover {...props([])} />)).not.toThrow();
    expect(screen.getByText('Routine item not found')).toBeTruthy();
    // Nor does React report anything about the hooks (it logs such errors rather than throwing them).
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('shows the item again if it comes back', () => {
    const { rerender } = render(<RoutineItemPopover {...props([])} />);
    expect(screen.getByText('Routine item not found')).toBeTruthy();
    rerender(<RoutineItemPopover {...props([item])} />);
    expect(screen.getByText('Morning walk')).toBeTruthy();
  });
});
