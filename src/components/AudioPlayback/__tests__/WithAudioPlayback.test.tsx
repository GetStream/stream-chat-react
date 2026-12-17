import React, { useEffect } from 'react';
import { act, cleanup, render } from '@testing-library/react';

import { useAudioPlayer, WithAudioPlayback } from '../WithAudioPlayback';
import type { AudioPlayer } from '../AudioPlayer';

const { mockAddNotification } = vi.hoisted(() => ({
  mockAddNotification: vi.fn(),
}));

vi.mock('../../../context', () => {
  const t = (key: string, second?: unknown, third?: unknown) => {
    const defaultValue = typeof second === 'string' ? second : undefined;
    const options = ((typeof second === 'object' ? second : third) ?? {}) as Record<
      string,
      unknown
    >;
    let template = defaultValue;
    if (template === undefined && typeof options.count === 'number') {
      template = (
        options.count === 1 ? options.defaultValue_one : options.defaultValue_other
      ) as string | undefined;
    }
    template ??= options.defaultValue as string | undefined;
    template ??= key;
    return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, name: string) => {
      const value = options[name];
      return value === undefined || value === null ? whole : String(value);
    });
  };
  return {
    __esModule: true,
    useTranslationContext: () => ({ t }),
  };
});

// Notification hooks used by useAudioPlayer.
vi.mock('../../Notifications', async (importOriginal: any) => ({
  ...(await importOriginal()),
  useNotificationApi: () => ({
    addNotification: mockAddNotification,
    addSystemNotification: vi.fn(),
  }),
  useNotificationTarget: () => 'channel',
}));

// make throttle a no-op (so seek/time-related stuff runs synchronously)
vi.mock('lodash.throttle', () => ({ default: (fn: any) => fn }));

// silence console.error in tests but capture calls for assertions
const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

const createdAudios = [];

beforeEach(() => {
  // Return a real <audio> so it has addEventListener/removeEventListener
  vi.spyOn(window, 'Audio').mockImplementation(function AudioMock(...args) {
    const el = document.createElement('audio');
    if (args[0]) {
      el.src = args[0];
      el.load();
    }
    createdAudios.push(el);
    return el;
  });

  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => ({}));
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() =>
    Promise.resolve(),
  );
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => ({}));

  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(true);
  vi.spyOn(HTMLMediaElement.prototype, 'ended', 'get').mockReturnValue(false);
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(100);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  createdAudios.length = 0;
  // mockAddNotification.mockReset();
  // defaultRegisterSpy.mockClear();
});

function RegisterPlayer({ onReady, params }) {
  const player = useAudioPlayer(params);
  useEffect(() => {
    if (!player) return;
    player.state.partialNext({ canPlayRecord: true });
    if (onReady) onReady(player);
  }, [player, onReady]);
  return null;
}

const renderWithProvider = ({ ui }) =>
  render(<WithAudioPlayback>{ui}</WithAudioPlayback>);

describe('WithAudioPlayback + useAudioPlayer', () => {
  it('useAudioPlayer returns undefined when src is missing', () => {
    let seen: AudioPlayer | undefined;
    renderWithProvider({
      ui: <RegisterPlayer onReady={(p) => (seen = p)} params={{}} />,
    });
    expect(seen).toBeUndefined();
  });

  it('creates an AudioPlayer when src is provided and does not associate audio element until played', () => {
    let player: AudioPlayer;
    renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });

    expect(player).toBeTruthy();
    expect(player.elementRef).toBeNull();
    // The constructor creates a temporary Audio to probe whether the type can be played.
    expect(createdAudios.length).toBe(1);
    expect(createdAudios[0].src).toBe('');

    player.play();
    expect(createdAudios[1].src).toBe('https://example.com/a.mp3');
    expect(player.src).toBe('https://example.com/a.mp3');
    expect(
      player['plugins']?.some?.((p) => p.id === 'AudioPlayerNotificationsPlugin'),
    ).toBe(true);
  });

  it('memoization: same props -> same player instance; changing src -> new instance', () => {
    const props = { mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' };
    let first, second, third;

    const { rerender } = renderWithProvider({
      ui: <RegisterPlayer onReady={(p) => (first = p)} params={props} />,
    });

    rerender(
      <WithAudioPlayback>
        <RegisterPlayer onReady={(p) => (second = p)} params={props} />
      </WithAudioPlayback>,
    );

    rerender(
      <WithAudioPlayback>
        <RegisterPlayer
          onReady={(p) => (third = p)}
          params={{ ...props, src: 'https://example.com/b.mp3' }}
        />
      </WithAudioPlayback>,
    );

    expect(first).toBe(second);
    expect(third).not.toBe(first);
  });

  it('keeps the player of a local (blob:) source when its uploaded URL replaces it', () => {
    const localProps = {
      mimeType: 'audio/mpeg',
      requester: 'message-1',
      src: 'blob:local',
    };
    const uploadedSrc = 'https://example.com/uploaded.mp3';
    let local: AudioPlayer | undefined;
    let uploaded: AudioPlayer | undefined;

    const { rerender } = renderWithProvider({
      ui: <RegisterPlayer onReady={(p) => (local = p)} params={localProps} />,
    });
    rerender(
      <WithAudioPlayback>
        <RegisterPlayer
          onReady={(p) => (uploaded = p)}
          params={{ ...localProps, src: uploadedSrc }}
        />
      </WithAudioPlayback>,
    );

    expect(uploaded).toBe(local);
    expect(uploaded?.src).toBe(uploadedSrc);
    expect(uploaded?.id).toBe(`message-1:${uploadedSrc}`);
  });

  it('keeps the player through a local source, its upload URL and a re-signed URL', () => {
    const params = { mimeType: 'audio/mpeg', requester: 'message-1' };
    const sources = [
      'blob:local',
      'https://cdn.example.com/a.mp3?Expires=1&Signature=x',
      'https://cdn.example.com/a.mp3?Expires=2&Signature=y',
    ];
    const players: AudioPlayer[] = [];

    const { rerender } = renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => players.push(p)}
          params={{ ...params, src: sources[0] }}
        />
      ),
    });
    sources.slice(1).forEach((src) =>
      rerender(
        <WithAudioPlayback>
          <RegisterPlayer onReady={(p) => players.push(p)} params={{ ...params, src }} />
        </WithAudioPlayback>,
      ),
    );

    expect(new Set(players).size).toBe(1);
    expect(players[0].src).toBe(sources[2]);
  });

  it('gives a widget whose URL names other audio a new player', () => {
    const params = { mimeType: 'audio/mpeg', requester: 'message-1' };
    let first: AudioPlayer | undefined;
    let second: AudioPlayer | undefined;

    const { rerender } = renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (first = p)}
          params={{ ...params, src: 'https://cdn.example.com/a.mp3' }}
        />
      ),
    });
    rerender(
      <WithAudioPlayback>
        <RegisterPlayer
          onReady={(p) => (second = p)}
          params={{ ...params, src: 'https://cdn.example.com/b.mp3' }}
        />
      </WithAudioPlayback>,
    );

    expect(second).not.toBe(first);
  });

  it('subscriptions: sets secondsElapsed and progress in state on timeupdate Event ', () => {
    let player: AudioPlayer;
    renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });

    player.play();

    const audio = createdAudios[1];
    vi.spyOn(audio, 'duration', 'get').mockReturnValue(200);
    vi.spyOn(audio, 'currentTime', 'get').mockReturnValue(50);

    act(() => {
      audio.dispatchEvent(new Event('timeupdate'));
    });

    const st = player.state.getLatestValue();
    expect(st.secondsElapsed).toBe(50);
    expect(st.progressPercent).toBeCloseTo(25, 5);
  });

  it('subscriptions: resets playback state on Event "ended"', () => {
    let player: AudioPlayer;
    renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => {
            player?.state.partialNext({ canPlayRecord: true });
            return (player = p);
          }}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });
    player.play();
    const audio = createdAudios[1];

    player.state.partialNext({ isPlaying: true });
    vi.spyOn(audio, 'duration', 'get').mockReturnValue(200);
    vi.spyOn(audio, 'currentTime', 'get').mockReturnValue(50);

    act(() => {
      audio.dispatchEvent(new Event('timeupdate'));
    });

    act(() => {
      audio.dispatchEvent(new Event('ended'));
    });

    const st = player.state.getLatestValue();
    expect(st.isPlaying).toBe(false);
    expect(st.secondsElapsed).toBe(0);
    expect(st.progressPercent).toBe(0);
  });

  it('subscriptions: error with MediaError.code=4 logs and sets canPlayRecord=false', () => {
    let player: AudioPlayer;
    renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });

    player.play();
    const audio = createdAudios[1];

    Object.defineProperty(audio, 'error', {
      configurable: true,
      get: () => ({ code: 4 }),
    });

    act(() => {
      audio.dispatchEvent(new Event('error'));
    });

    const st = player.state.getLatestValue();
    expect(st.isPlaying).toBe(false);
    expect(st.canPlayRecord).toBe(false);

    // defaultRegisterAudioPlayerError calls console.error('[AUDIO PLAYER]', error)
    // vi.spyOn on ESM namespace doesn't intercept internal calls, so assert via console.error
    const audioPlayerErrorCall = consoleErrorSpy.mock.calls.find(
      (c) => c[0] === '[AUDIO PLAYER]',
    );
    expect(audioPlayerErrorCall).toBeTruthy();
    const error = audioPlayerErrorCall[1];
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch('MEDIA_ERR_SRC_NOT_SUPPORTED');
    expect(error.message).toMatch('https://example.com/a.mp3');
  });

  it('registerError mapping: failed-to-start -> translated message and notification', () => {
    let player: AudioPlayer;
    renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });

    act(() => {
      player.registerError({ errCode: 'failed-to-start' });
    });

    expect(mockAddNotification).toHaveBeenCalled();
    const call = mockAddNotification.mock.calls[0][0];
    expect(call.message).toBe('Failed to play the recording');
    expect(call.type).toBe('browser:audio:playback:error');
    expect(call.emitter).toBe('AudioPlayer');
  });

  it('registerError mapping: not-playable / seek-not-supported', () => {
    let player: AudioPlayer;
    renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });

    act(() => {
      player.registerError({ errCode: 'not-playable' });
    });
    let call = mockAddNotification.mock.calls.pop()[0];
    expect(call.message).toBe(
      'Recording format is not supported and cannot be reproduced',
    );

    act(() => {
      player.registerError({ errCode: 'seek-not-supported' });
    });
    call = mockAddNotification.mock.calls.pop()[0];
    expect(call.message).toBe('Cannot seek in the recording');
  });

  it('registerError reports the generic message and keeps a provided Error as the original error', () => {
    let player: AudioPlayer;
    renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });

    const browserError = new Error('Boom!');
    act(() => {
      player.registerError({ error: browserError });
    });

    const call = mockAddNotification.mock.calls[0][0];
    expect(call.message).toBe('Error reproducing the recording');
    expect(call.error).toBe(browserError);
  });

  it('unmounting WithAudioPlayback clears pool: element src is cleared and load() called', () => {
    let player: AudioPlayer;
    const { unmount } = renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });

    player.play();
    const loadSpy = vi.spyOn(player.elementRef, 'load');
    expect(player.elementRef.src).toBe('https://example.com/a.mp3');

    unmount();

    // `src` is not asserted as '': JSDOM normalizes an empty `elementRef.src` to "http://localhost/".
    expect(player.elementRef).toBeNull();
    expect(loadSpy).toHaveBeenCalled();
  });

  it('unmounting WithAudioPlayback unsubscribes audio element listeners and pauses', () => {
    let player: AudioPlayer;
    const { unmount } = renderWithProvider({
      ui: (
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      ),
    });
    player.play();
    const audio = createdAudios[1];

    const removeSpy = vi.spyOn(audio, 'removeEventListener');
    const pauseSpy = vi.spyOn(audio, 'pause');

    // Unmount provider -> audioPlayers.clear() -> unsubscribe() -> removeEventListener + pause
    unmount();

    expect(pauseSpy).toHaveBeenCalled();

    const removedEvents = removeSpy.mock.calls.map((c) => c[0]);
    expect(removedEvents).toEqual(
      expect.arrayContaining(['ended', 'error', 'timeupdate']),
    );
  });

  it('re-mounting provider with same props creates a fresh player and cleans previous element', () => {
    const params = { mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' };

    let firstPlayer: AudioPlayer;
    const { unmount } = renderWithProvider({
      ui: <RegisterPlayer onReady={(p) => (firstPlayer = p)} params={params} />,
    });
    firstPlayer.play();

    expect(createdAudios.length).toBe(2);
    const firstEl = createdAudios[1];
    expect(firstPlayer).toBeTruthy();
    expect(firstPlayer.elementRef).toBe(firstEl);

    unmount();

    expect(firstPlayer.elementRef).toBeNull();

    // New provider -> new pool -> new player + new <audio>
    let secondPlayer: AudioPlayer;
    renderWithProvider({
      ui: <RegisterPlayer onReady={(p) => (secondPlayer = p)} params={params} />,
    });

    secondPlayer.play();

    expect(secondPlayer).toBeTruthy();
    expect(secondPlayer).not.toBe(firstPlayer);
    expect(createdAudios.length).toBe(4);
    expect(secondPlayer.elementRef).not.toBe(firstEl);
  });

  it('second player takes over the shared element, the first is released', () => {
    let p1, p2;
    renderWithProvider({
      ui: (
        <>
          <RegisterPlayer
            onReady={(p) => (p1 = p)}
            params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
          />
          <RegisterPlayer
            onReady={(p) => (p2 = p)}
            params={{ mimeType: 'audio/mpeg', src: 'https://example.com/b.mp3' }}
          />
        </>
      ),
    });

    expect(createdAudios.length).toBe(2);
    p1.play();
    const shared = p1.elementRef;
    expect(createdAudios.length).toBe(3);
    // timeupdate updates the progress of the playing player
    const sharedCurrentTimeSpy = vi
      .spyOn(shared, 'currentTime', 'get')
      .mockReturnValue(40);
    act(() => {
      shared.dispatchEvent(new Event('timeupdate'));
    });
    expect(p1.state.getLatestValue().secondsElapsed).toBe(40);

    p2.play();
    // Still one shared <audio>, handed over to p2 (the other two are canPlayType() probes)
    expect(createdAudios.length).toBe(3);
    expect(p1.elementRef).toBeNull();
    expect(p2.elementRef).toBe(shared);
    expect(p2.elementRef.src).toBe('https://example.com/b.mp3');
    // p1 should preserve last known progress after element handoff
    expect(p1.state.getLatestValue().secondsElapsed).toBe(40);

    // timeupdate with 20 updates p2 without regressing the paused p1 (anti-flicker)
    sharedCurrentTimeSpy.mockReturnValue(20);
    act(() => {
      shared.dispatchEvent(new Event('timeupdate'));
    });
    expect(p1.state.getLatestValue().secondsElapsed).toBe(40);
    expect(p2.state.getLatestValue().secondsElapsed).toBe(20);
  });

  it('stops playback started under a previous playbackScope', () => {
    // `Channel` keeps one provider mounted across a channel switch, so unmount cleanup never runs.
    // Without the scope, a voice message from the channel you just left would keep playing.
    let player: AudioPlayer;
    const channelA = { cid: 'messaging:a' };
    const channelB = { cid: 'messaging:b' };

    const { rerender } = render(
      <WithAudioPlayback playbackScope={channelA}>
        <RegisterPlayer
          onReady={(p) => (player = p)}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/a.mp3' }}
        />
      </WithAudioPlayback>,
    );

    player.play();
    expect(player.disposed).toBe(false);

    rerender(
      <WithAudioPlayback playbackScope={channelB}>
        <RegisterPlayer
          onReady={() => undefined}
          params={{ mimeType: 'audio/mpeg', src: 'https://example.com/b.mp3' }}
        />
      </WithAudioPlayback>,
    );

    expect(player.disposed).toBe(true);
  });
});
