import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';

/**
 * hls.js is ~75 kB gzipped and only needed on browsers without native HLS, so
 * the player imports it dynamically. The mock below records the lifecycle it
 * would have run, letting the tests assert which link was tried, and can emit
 * the fatal error that makes the player advance to the next server.
 */
const hlsMock = vi.hoisted(() => ({
  instances: [] as Array<{
    loadSource: (url: string) => void;
    attachMedia: (el: unknown) => void;
    destroy: () => void;
    emit: (event: string, data?: unknown) => void;
    sources: string[];
  }>,
  supported: true,
}));

vi.mock('hls.js/light', () => {
  class FakeHls {
    static Events = { MANIFEST_PARSED: 'manifestParsed', ERROR: 'error' };
    static isSupported = () => hlsMock.supported;

    sources: string[] = [];
    loadSource = vi.fn((url: string) => {
      this.sources.push(url);
    });
    attachMedia = vi.fn();
    destroy = vi.fn();
    private handlers: Record<string, Array<(event: string, data?: unknown) => void>> = {};

    constructor() {
      hlsMock.instances.push(this);
    }

    on(event: string, handler: (event: string, data?: unknown) => void) {
      (this.handlers[event] ||= []).push(handler);
    }

    emit(event: string, data?: unknown) {
      for (const handler of this.handlers[event] ?? []) handler(event, data);
    }
  }

  return { default: FakeHls };
});

// Imported after the mock so the component picks up the fake module.
const { HlsPlayer } = await import('./HlsPlayer');

const SERVERS = [
  { name: 'Server 1', type: 'direct', url: 'https://cdn.example.test/one.m3u8?auth=1' },
  { name: 'Server 2', type: 'referer', url: 'https://cdn.example.test/two.m3u8?auth=2' },
];

const canPlayTypeSpy = vi.spyOn(HTMLMediaElement.prototype, 'canPlayType');
// jsdom logs "Not implemented" for both of these; the player only ever calls
// them defensively, so stub them to keep the test output readable.
vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

beforeEach(() => {
  hlsMock.instances.length = 0;
  hlsMock.supported = true;
  canPlayTypeSpy.mockReturnValue('');
});

afterEach(() => {
  cleanup();
  canPlayTypeSpy.mockReset();
});

describe('HlsPlayer', () => {
  it('plays natively on Safari/iOS without loading hls.js', async () => {
    canPlayTypeSpy.mockReturnValue('maybe');

    render(<HlsPlayer servers={SERVERS} title="Arsenal vs Chelsea live stream" />);

    const video = screen.getByTestId('hls-video') as HTMLVideoElement;
    await waitFor(() => expect(video.getAttribute('src')).toBe(SERVERS[0].url));
    // No MSE shim was needed, so no hls.js instance was created.
    expect(hlsMock.instances).toHaveLength(0);
  });

  it('attaches hls.js to the video when the browser has no native HLS', async () => {
    render(<HlsPlayer servers={SERVERS} title="Arsenal vs Chelsea live stream" />);

    await waitFor(() => expect(hlsMock.instances).toHaveLength(1));
    const instance = hlsMock.instances[0];

    expect(instance.loadSource).toHaveBeenCalledWith(SERVERS[0].url);
    expect(instance.attachMedia).toHaveBeenCalledWith(screen.getByTestId('hls-video'));
    expect(screen.getByText(/Connecting to Server 1/)).toBeTruthy();
  });

  it('advances to the next server when a link fails fatally', async () => {
    render(<HlsPlayer servers={SERVERS} title="Arsenal vs Chelsea live stream" />);

    await waitFor(() => expect(hlsMock.instances).toHaveLength(1));
    act(() => {
      hlsMock.instances[0].emit('error', { fatal: true, type: 'networkError' });
    });

    await waitFor(() => expect(hlsMock.instances).toHaveLength(2));
    expect(hlsMock.instances[0].destroy).toHaveBeenCalled();
    expect(hlsMock.instances[1].loadSource).toHaveBeenCalledWith(SERVERS[1].url);
  });

  it('shows an error with a retry once every link has failed', async () => {
    render(<HlsPlayer servers={[SERVERS[0]]} title="Arsenal vs Chelsea live stream" />);

    await waitFor(() => expect(hlsMock.instances).toHaveLength(1));
    act(() => {
      hlsMock.instances[0].emit('error', { fatal: true, type: 'networkError' });
    });

    expect(await screen.findByText(/This stream link is not responding/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /retry/i })).toBeTruthy();
  });

  it('ignores non-fatal hls.js errors', async () => {
    render(<HlsPlayer servers={SERVERS} title="Arsenal vs Chelsea live stream" />);

    await waitFor(() => expect(hlsMock.instances).toHaveLength(1));
    act(() => {
      hlsMock.instances[0].emit('error', { fatal: false, type: 'bufferStalledError' });
    });

    expect(hlsMock.instances).toHaveLength(1);
    expect(hlsMock.instances[0].destroy).not.toHaveBeenCalled();
  });

  it('explains when neither native HLS nor MSE is available', async () => {
    hlsMock.supported = false;

    render(<HlsPlayer servers={SERVERS} title="Arsenal vs Chelsea live stream" />);

    expect(await screen.findByText(/cannot play HLS video/i)).toBeTruthy();
  });

  it('renders a friendly message when the match has no links at all', () => {
    render(<HlsPlayer servers={[]} title="Arsenal vs Chelsea live stream" />);

    expect(screen.getByText(/No stream link/i)).toBeTruthy();
    expect(screen.queryByTestId('hls-video')).toBeNull();
  });
});
