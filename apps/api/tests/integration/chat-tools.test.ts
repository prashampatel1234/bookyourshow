import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/config/database.js';
import { connectMongoDB, disconnectMongoDB } from '../../src/config/mongodb.js';
import { Movie } from '../../src/models/mongo/Movie.js';
import { lockSeats } from '../../src/services/seat-lock.service.js';
import { runTool, toolDefinitions } from '../../src/services/chat/chat-tools.js';
import { assertTestDatabases, createShowtime, createUser, resetStores } from '../helpers/fixtures.js';

const ctx = { city: 'Ahmedabad' };

async function seedMovies() {
  await assertTestDatabases(); // never touch the dev catalogue
  await Movie.deleteMany({});
  await Movie.create([
    { tmdbId: 1, title: 'Test Movie', slug: 'test-movie', genres: ['Action'], language: 'Hindi', rating: 7.9, status: 'now_showing', isActive: true, description: 'A heist goes wrong.' },
    { tmdbId: 2, title: 'Laugh Riot', slug: 'laugh-riot', genres: ['Comedy'], language: 'English', rating: 6.5, status: 'now_showing', isActive: true, description: 'Two friends on a road trip.' },
    { tmdbId: 3, title: 'Next Year Saga', slug: 'next-year-saga', genres: ['Drama'], language: 'Tamil', rating: 0, status: 'upcoming', isActive: true, description: 'Coming soon.' },
  ]);
}

beforeAll(async () => {
  await connectMongoDB();
});
afterAll(async () => {
  await assertTestDatabases();
  await Movie.deleteMany({});
  await disconnectMongoDB();
});
beforeEach(async () => {
  await resetStores();
  await seedMovies();
});

describe('chat tools', () => {
  it('only offers get_my_bookings to signed-in users', () => {
    const guest = toolDefinitions(ctx).map((t) => t.function.name);
    const user = toolDefinitions({ ...ctx, userId: 'u1' }).map((t) => t.function.name);
    expect(guest).not.toContain('get_my_bookings');
    expect(user).toContain('get_my_bookings');
  });

  it('search_movies filters by genre and defaults to now showing', async () => {
    const res: any = await runTool('search_movies', JSON.stringify({ genre: 'comedy' }), ctx);
    expect(res.movies.map((m: any) => m.title)).toEqual(['Laugh Riot']);
    expect(res.movies[0].link).toBe('/movies/laugh-riot');

    const upcoming: any = await runTool('search_movies', JSON.stringify({ status: 'upcoming' }), ctx);
    expect(upcoming.movies.map((m: any) => m.title)).toEqual(['Next Year Saga']);
  });

  it('search_movies treats genre words in free text as a genre filter', async () => {
    const res: any = await runTool('search_movies', JSON.stringify({ query: 'a feel-good comedies night' }), ctx);
    expect(res.movies.map((m: any) => m.title)).toEqual(['Laugh Riot']);
  });

  it('list_theaters reports formats and seat types', async () => {
    await createShowtime();
    const res: any = await runTool('list_theaters', '{}', ctx);
    expect(res.theaters[0]).toMatchObject({ name: 'Test Cinema', formats: ['2D'], seatTypes: ['Classic', 'Prime', 'Prime Plus', 'Recliner'] });
  });

  it('get_showtimes resolves a partial title and returns server prices with booking links', async () => {
    const st = await createShowtime({ multiplier: 1.5 });
    const res: any = await runTool('get_showtimes', JSON.stringify({ movie: 'test mov' }), ctx);

    expect(res.movie.title).toBe('Test Movie');
    expect(res.totalShows).toBe(1);
    expect(res.shows[0]).toMatchObject({ time: '09:00 PM', theater: 'Test Cinema', format: '2D', fromPrice: 225, link: `/book/${st.id}` });
    expect(res.shows[0]).not.toHaveProperty('showtimeId'); // the id travels in the link only
  });

  it('get_showtimes searches across all movies with time filters and price sorting', async () => {
    const cheap = await createShowtime({ multiplier: 0.85 }); // 09:00 PM, from ₹127.50
    const pricey = await createShowtime({ multiplier: 1.3 });
    await prisma.showtime.update({ where: { id: pricey.id }, data: { movieTmdbId: 2, movieTitle: 'Laugh Riot' } });

    const late: any = await runTool('get_showtimes', JSON.stringify({ after: '20:00', sort: 'price' }), ctx);
    expect(late.movies).toBe(2);
    expect(late.shows.map((s: any) => [s.movie, s.fromPrice])).toEqual([['Test Movie', 127.5], ['Laugh Riot', 195]]);
    expect(late.shows[0].link).toBe(`/book/${cheap.id}`);

    const early: any = await runTool('get_showtimes', JSON.stringify({ before: '20:00' }), ctx);
    expect(early.totalShows).toBe(0);
  });

  it('get_showtimes filters by time of day and rejects dates outside the booking window', async () => {
    await createShowtime();
    const morning: any = await runTool('get_showtimes', JSON.stringify({ movie: 'Test Movie', time_of_day: 'morning' }), ctx);
    expect(morning.totalShows).toBe(0);

    const far: any = await runTool('get_showtimes', JSON.stringify({ movie: 'Test Movie', date: '2099-01-01' }), ctx);
    expect(far.error).toMatch(/Bookings are open from/);

    const unknown: any = await runTool('get_showtimes', JSON.stringify({ movie: 'Does Not Exist 42' }), ctx);
    expect(unknown.error).toMatch(/No movie matching/);

    expect(await runTool('get_showtimes', JSON.stringify({ after: '8 PM' }), ctx)).toHaveProperty('error');
  });

  it('get_showtimes offers other times when nothing plays at the requested one', async () => {
    const st = await createShowtime(); // 09:00 PM
    const none: any = await runTool('get_showtimes', JSON.stringify({ movie: 'Test Movie', time_of_day: 'evening' }), ctx);
    expect(none.totalShows).toBe(0);
    expect(none.otherTimes).toHaveLength(1);
    expect(none.otherTimes[0]).toMatchObject({ time: '09:00 PM', link: `/book/${st.id}` });
    expect(none.otherTimes[0]).not.toHaveProperty('_minutes');

    const night: any = await runTool('get_showtimes', JSON.stringify({ movie: 'Test Movie', time_of_day: 'night' }), ctx);
    expect(night.totalShows).toBe(1);
    expect(night).not.toHaveProperty('otherTimes');
  });

  it('get_seat_prices counts sold and held seats and uses the same seat grid as checkout', async () => {
    const st = await createShowtime({ multiplier: 1.25, preBooked: ['J1'] });
    await lockSeats(st.id, ['J2', 'J3'], 'BYS-HOLD01');

    const res: any = await runTool('get_seat_prices', JSON.stringify({ showtime_id: `/book/${st.id}` }), ctx);
    const recliner = res.tiers.find((t: any) => t.tier === 'Recliner');
    expect(recliner).toEqual({ tier: 'Recliner', price: 562.5, total: 10, available: 7 });
    expect(res.tiers.find((t: any) => t.tier === 'Classic')).toEqual({ tier: 'Classic', price: 187.5, total: 48, available: 48 });
    expect(res.link).toBe(`/book/${st.id}`);
  });

  it('get_my_bookings only returns the caller\'s own bookings', async () => {
    const st = await createShowtime();
    const { user: alice } = await createUser('Alice');
    const { user: bob } = await createUser('Bob');
    for (const [id, user] of [['BYS-ALICE1', alice], ['BYS-BOBBB1', bob]] as const) {
      await prisma.booking.create({
        data: { id, userId: user.id, showtimeId: st.id, movieTmdbId: 1, movieTitle: 'Test Movie', seats: [{ id: 'A1', tier: 'Classic', price: 225 }], totalAmount: 225, status: 'CONFIRMED' },
      });
    }

    const res: any = await runTool('get_my_bookings', '{}', { ...ctx, userId: alice.id });
    expect(res.bookings.map((b: any) => b.bookingId)).toEqual(['BYS-ALICE1']);
    expect(res.bookings[0]).toMatchObject({ seats: ['A1'], amount: 225, link: '/bookings/BYS-ALICE1' });

    const guest: any = await runTool('get_my_bookings', '{}', ctx);
    expect(guest.error).toMatch(/sign in/);
  });

  it('accepts the hand-written ids used by the seed data', async () => {
    const res: any = await runTool('get_seat_prices', JSON.stringify({ showtime_id: '00000000-0000-0000-0000-000000000101' }), ctx);
    expect(res.error ?? '').not.toMatch(/invalid/i); // "not found" is fine, a format error is not
  });

  it('returns validation errors to the model instead of throwing', async () => {
    expect(await runTool('get_seat_prices', JSON.stringify({ showtime_id: 'not-a-uuid' }), ctx)).toHaveProperty('error');
    expect(await runTool('get_showtimes', '{broken json', ctx)).toEqual({ error: 'Arguments were not valid JSON' });
    expect(await runTool('drop_tables', '{}', ctx)).toEqual({ error: 'Unknown tool "drop_tables"' });
  });
});
