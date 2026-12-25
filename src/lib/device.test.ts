import { describe, expect, it } from 'vitest';
import { DESKTOP_MIN_WIDTH, TABLET_MIN_WIDTH, detectDevice } from './device';

describe('automatic device detection', () => {
  it('classifies phones, tablets and desktops from the viewport width', () => {
    expect(detectDevice(360)).toBe('mobile');
    expect(detectDevice(767)).toBe('mobile');
    expect(detectDevice(TABLET_MIN_WIDTH)).toBe('tablet');
    expect(detectDevice(1024)).toBe('tablet');
    expect(detectDevice(DESKTOP_MIN_WIDTH - 1)).toBe('tablet');
    expect(detectDevice(DESKTOP_MIN_WIDTH)).toBe('desktop');
    expect(detectDevice(1920)).toBe('desktop');
  });

  it('treats missing widths as mobile', () => {
    expect(detectDevice(Number.NaN)).toBe('mobile');
    expect(detectDevice(0)).toBe('mobile');
    expect(detectDevice(-10)).toBe('mobile');
  });
});
