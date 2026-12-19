import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

// The address the API must use. In production it is another container, never localhost.
vi.hoisted(() => {
  process.env.RAG_SERVICE_URL = 'http://rag.example.test:8001/';
});

const details = {
  id: 990001, title: 'Sync Test Movie', original_title: 'Sync Test Movie', original_language: 'en',
  genres: [{ id: 1, name: 'Comedy' }], budget: 0, revenue: 0, popularity: 10, vote_average: 7, vote_count: 5,
  runtime: 100, poster_path: null, backdrop_path: null, overview: 'A test.', release_date: '2026-12-01',
  credits: { cast: [], crew: [] }, videos: { results: [] }, release_dates: { results: [] },
};

vi.mock('../../src/services/tmdb.client.js', async (original) => ({
  ...(await original<typeof import('../../src/services/tmdb.client.js')>()),
  getGenreMap: vi.fn(async () => new Map([[1, 'Comedy']])),
  fetchAllNowPlayingIndia: vi.fn(async () => [details]),
  getMovieDetails: vi.fn(async () => details),
}));
vi.mock('../../src/services/showtime-generator.service.js', () => ({ catchUpShowtimes: vi.fn(async () => undefined) }));

import mongoose from 'mongoose';
import { prisma } from '../../src/config/database.js';
import { redis } from '../../src/config/redis.js';
import { Movie } from '../../src/models/mongo/Movie.js';
import { syncMoviesFromTMDB } from '../../src/services/movie-sync.service.js';
import { resetStores } from '../helpers/fixtures.js';

const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));

beforeAll(async () => {
  expect(process.env.MONGODB_URI).toMatch(/_test/); // this file deletes movies
  await mongoose.connect(process.env.MONGODB_URI!);
  vi.stubGlobal('fetch', fetchMock);
});

beforeEach(async () => {
  await resetStores();
  await Movie.deleteMany({});
  fetchMock.mockClear();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await Movie.deleteMany({});
  await mongoose.disconnect();
  await prisma.$disconnect();
  await redis.quit();
});

it('asks the configured AI search service to rebuild after a movie sync', async () => {
  const status = await syncMoviesFromTMDB();

  expect(status.totalMovies).toBe(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith('http://rag.example.test:8001/index/rebuild', { method: 'POST' });
});

it('still finishes the sync when the AI search service is down', async () => {
  fetchMock.mockRejectedValueOnce(new Error('fetch failed'));
  expect((await syncMoviesFromTMDB()).status).toBe('completed');
});
