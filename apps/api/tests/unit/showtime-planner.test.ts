import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({ prisma: {} }));
vi.mock('../../src/config/redis.js', () => ({ redis: {} }));
vi.mock('../../src/models/mongo/Movie.js', () => ({ Movie: {} }));

import { planScreenMovies } from '../../src/services/showtime-generator.service.js';

// Mirrors the seeded Ahmedabad setup: 8 standard, 3 IMAX-class, 1 3D, 1 4DX
const screen = (id: string, format: string, theaterScreens = 3) => ({
  id, format, theaterScreens, rows: 10, cols: 16, seatLayout: [],
});
const SCREENS = [
  ...['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'].map((id) => screen(id, 'Standard')),
  screen('imax1', 'IMAX'), screen('imax2', 'IMAX'), screen('macro', 'IMAX'),
  screen('3d', '3D'), screen('4dx', '4DX'),
];
const MOVIES = Array.from({ length: 20 }, (_, i) => ({
  tmdbId: 1000 + i,
  title: `Movie ${i}`,
  formats: i < 3 ? ['2D', 'IMAX', '3D'] : ['2D'],
  rank: i,
}));

describe('showtime planner', () => {
  it('schedules every active movie on every day of the week', () => {
    for (let day = 0; day < 7; day++) {
      const plan = planScreenMovies(SCREENS, MOVIES, 20_000 + day, 4);
      const scheduled = new Set([...plan.values()].flat().map((m) => m.tmdbId));
      expect(scheduled.size).toBe(20);
      expect([...plan.keys()].sort()).toEqual(SCREENS.map((s) => s.id).sort()); // no screen left dark
    }
  });

  it('only puts format-capable movies on specialty screens', () => {
    const plan = planScreenMovies(SCREENS, MOVIES, 20_000, 4);
    for (const id of ['imax1', 'imax2', 'macro', '3d']) {
      expect(plan.get(id)!.every((m) => m.formats.includes(id === '3d' ? '3D' : 'IMAX'))).toBe(true);
    }
    expect(plan.get('4dx')!.length).toBeGreaterThan(0); // no 4DX releases → plays 2D instead of sitting empty
  });

  it('is deterministic for a given day', () => {
    const a = planScreenMovies(SCREENS, MOVIES, 20_123, 4);
    const b = planScreenMovies(SCREENS, MOVIES, 20_123, 4);
    expect([...a.entries()].map(([k, v]) => [k, v.map((m) => m.tmdbId)])).toEqual(
      [...b.entries()].map(([k, v]) => [k, v.map((m) => m.tmdbId)]),
    );
  });
});
