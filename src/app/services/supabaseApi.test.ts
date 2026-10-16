import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('/utils/supabase/info', () => ({ projectId: 'test', publicAnonKey: 'test-public' }));
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.resetModules(); });

describe('prediction provider requests', () => {
  it('shares simultaneous identical requests without changing results', async () => {
    const { fetchSupabaseApi } = await import('./supabaseApi');
    const mock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ predictions: [{ id: 1 }] })));
    vi.stubGlobal('fetch', mock);
    const results = await Promise.all([
      fetchSupabaseApi('predictions', { market: 'classic', iso_date: '2026-10-16' }),
      fetchSupabaseApi('predictions', { iso_date: '2026-10-16', market: 'classic' }),
    ]);
    expect(mock).toHaveBeenCalledTimes(1);
    expect(results[0]).toEqual(results[1]);
  });

  it('honors a rate-limit cooldown and permits requests again afterwards', async () => {
    vi.useFakeTimers();
    const { fetchSupabaseApi } = await import('./supabaseApi');
    const mock = vi.fn()
      .mockResolvedValueOnce(new Response('{"error":"quota exceeded"}', { status: 429, headers: { 'Retry-After': '120' } }))
      .mockResolvedValueOnce(new Response('[]'));
    vi.stubGlobal('fetch', mock);
    await expect(fetchSupabaseApi('predictions')).rejects.toThrow('quota exceeded');
    await expect(fetchSupabaseApi('predictions')).rejects.toThrow('rate-limited');
    expect(mock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120_001);
    await expect(fetchSupabaseApi('predictions')).resolves.toEqual([]);
    expect(mock).toHaveBeenCalledTimes(2);
  });
});
