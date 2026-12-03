import { describe, expect, it } from 'vitest';
import { parseColour, setSurface, surfaceOf, systemSurface } from './systemSurface';

describe('the system area takes the colour of what is under it', () => {
  it('reads every colour the papers come as, a dimmed one (mixed in linear light) included', () => {
    expect(parseColour('rgb(255, 253, 250)')).toEqual([255, 253, 250, 1]);
    expect(parseColour('rgba(28, 32, 44, 0.3)')).toEqual([28, 32, 44, 0.3]);
    expect(parseColour('#f7efdf')).toEqual([247, 239, 223, 1]);
    const dimmed = parseColour('color(srgb-linear 0.5 0.5 0.5)')!;
    expect(dimmed[0]).toBeCloseTo(188, 0);
    expect(parseColour('transparent')).toEqual([0, 0, 0, 0]);
    expect(parseColour('oklch(0.5 0.1 200)')).toBeNull();
  });

  it('finds the opaque surface under an element, a translucent layer laid over it', () => {
    const outer = document.createElement('div');
    outer.style.backgroundColor = 'rgb(17, 26, 43)';
    const veil = document.createElement('div');
    veil.style.backgroundColor = 'rgba(255, 255, 255, 0.5)';
    const inner = document.createElement('div');
    outer.append(veil);
    veil.append(inner);
    document.body.append(outer);
    expect(surfaceOf(inner)).toBe('#888d95'); // (17, 26, 43) half under white: (136, 140.5, 149)
    veil.style.backgroundColor = 'transparent';
    expect(surfaceOf(inner)).toBe('#111a2b');
    outer.remove();
  });

  it('gives the paper before the section, and the section back when the article closes', () => {
    setSurface('section', '#f5f6f8');
    expect(systemSurface()).toBe('#f5f6f8');
    setSurface('reader', '#111a2b');
    expect(systemSurface()).toBe('#111a2b');
    setSurface('section', '#0e1014');
    expect(systemSurface()).toBe('#111a2b');
    setSurface('reader', null);
    expect(systemSurface()).toBe('#0e1014');
  });

  it('writes one theme-color, one strip that paints nothing, and the root background', () => {
    document.head.insertAdjacentHTML('beforeend', '<meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)">');
    setSurface('reader', '#f7efdf');
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    expect(metas).toHaveLength(1);
    expect(metas[0].getAttribute('content')).toBe('#f7efdf');
    const strips = document.querySelectorAll<HTMLElement>('.system-surface');
    expect(strips).toHaveLength(1);
    const s = strips[0].style;
    expect([s.position, s.top, s.height, s.pointerEvents, s.backgroundClip]).toEqual(['fixed', '0px', '12px', 'none', 'text']);
    expect(strips[0].getAttribute('aria-hidden')).toBe('true');
    expect(strips[0].textContent).toBe('');
    expect(document.documentElement.style.backgroundColor).toBe('rgb(247, 239, 223)');
  });

  it('replaces the strip for a new colour (WebKit may keep the colour of an element it has seen), and leaves it be for the same', () => {
    const before = document.querySelector('.system-surface');
    setSurface('reader', '#f7efdf');
    expect(document.querySelector('.system-surface')).toBe(before);
    setSurface('reader', '#211c19');
    const after = document.querySelectorAll('.system-surface');
    expect(after).toHaveLength(1);
    expect(after[0]).not.toBe(before);
  });
});
