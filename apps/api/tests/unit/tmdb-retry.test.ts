import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMovieDetails } from '../../src/services/tmdb.client.js';

const ok = () => new Response(JSON.stringify({ id: 1, title: 'X' }), { status: 200 });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('TMDB client retries', () => {
  it('retries a network error and a 503, then succeeds', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(ok());
    vi.stubGlobal('fetch', fetchMock);

    const p = getMovieDetails(1);
    await vi.runAllTimersAsync();
    await expect(p).resolves.toMatchObject({ title: 'X' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 404', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('nope', { status: 404, statusText: 'Not Found' }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(getMovieDetails(1)).rejects.toThrow('404');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives up after three failed attempts', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchMock);
    const p = getMovieDetails(1);
    const assertion = expect(p).rejects.toThrow('fetch failed');
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
