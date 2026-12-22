import { describe, expect, it } from 'vitest';
import { MAX_SEATS, SEAT, SEATS, SECTIONS, inr, mmss } from '../cinemaLayout';

describe('cinemaLayout', () => {
  it('builds 76 seats: Silver A-C x10, Gold D-F x10, Recliner G-H x8', () => {
    expect(SEATS).toHaveLength(76);
    expect(SEAT.A1.section.name).toBe('Silver');
    expect(SEAT.E5.section.name).toBe('Gold');
    expect(SEAT.H8.section.name).toBe('Recliner');
    expect(SEAT.H9).toBeUndefined();
  });

  it('prices sections Silver 200, Gold 350, Recliner 600 and caps booking at 5 seats', () => {
    expect(SECTIONS.map((s) => s.price)).toEqual([200, 350, 600]);
    expect(MAX_SEATS).toBe(5);
  });

  it('formats rupees and timer text', () => {
    expect(inr(1050)).toContain('1,050');
    expect(mmss(102)).toBe('01:42');
    expect(mmss(0)).toBe('00:00');
    expect(mmss(-5)).toBe('00:00');
  });
});
