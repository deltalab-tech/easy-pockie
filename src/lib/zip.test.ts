import { describe, expect, it } from 'vitest';
import { crc32, createZip } from './zip';

describe('createZip', () => {
  it('uses the standard checksum', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('stores each file and lists it in the directory', async () => {
    const blob = createZip([{ name: 'a.csv', text: 'á;1' }, { name: 'b.csv', text: 'x' }], new Date(2026, 0, 2, 3, 4, 6));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    expect(view.getUint32(view.getUint32(end + 16, true), true)).toBe(0x02014b50);
    expect(new TextDecoder().decode(bytes.slice(30, 35))).toBe('a.csv');
    expect(new TextDecoder().decode(bytes.slice(35, 39))).toBe('á;1');
  });
});
