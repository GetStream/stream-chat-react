import { fromPartial } from '@total-typescript/shoehorn';
import { AudioPlayer, type AudioPlayerOptions, elementIsPlaying } from '../AudioPlayer';
import type { AudioPlayerPool } from '../AudioPlayerPool';

// Keeps throttle synchronous so seek assertions are deterministic.
vi.mock('lodash.throttle', () => ({
  default: (fn: (...args: unknown[]) => unknown) => fn,
}));

// Filters jsdom's "Not implemented" console errors.
const originalConsoleError = console.error;
beforeAll(() => {
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    const msg = String(args[0]?.message ?? args[0] ?? '');
    if (/Not implemented/i.test(msg)) return;
    originalConsoleError(...args);
  });
});

const SRC = 'https://example.com/a.mp3';
const MIME = 'audio/mpeg';

const createdAudios: HTMLAudioElement[] = [];
const makeErrorPlugin = () => {
  const onError = vi.fn();
  return {
    onError,
    plugin: { id: 'TestErrorPlugin', onError },
  };
};

const makePlayer = (overrides: Partial<AudioPlayerOptions> = {}) => {
  const pool = fromPartial<AudioPlayerPool>({
    acquireElement: ({ src }: { ownerId: string; src: string }) => new Audio(src),
    deregister: () => {},
    releaseElement: () => {},
    setActiveAudioPlayer: vi.fn(),
  });
  return new AudioPlayer({
    durationSeconds: 100,
    id: 'id-1',
    mimeType: MIME,
    pool,
    src: SRC,
    ...overrides,
  });
};

describe('AudioPlayer', () => {
  beforeEach(() => {
    const RealAudio = window.Audio;
    vi.spyOn(window, 'Audio').mockImplementation(function AudioMock(...args) {
      const el = new RealAudio(...args);
      createdAudios.push(el);
      return el;
    });

    // Stub core media methods
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => ({}));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() =>
      Promise.resolve(),
    );
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => ({}));
    // Default media flags
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(true);
    vi.spyOn(HTMLMediaElement.prototype, 'ended', 'get').mockReturnValue(false);
    vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(100);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    createdAudios.length = 0;
  });

  it('constructor sets initial state (canPlayRecord & playbackRates)', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');

    const player = makePlayer({ playbackRates: [1, 1.25, 1.5] });

    // State comes from the real StateStore
    expect(player.isPlaying).toBe(false);
    expect(player.canPlayRecord).toBe(true);
    expect(player.currentPlaybackRate).toBe(1);
    expect(player.playbackRates).toEqual([1, 1.25, 1.5]);
    expect(player.src).toBe(SRC);
    expect(player.mimeType).toBe(MIME);
    expect(player.durationSeconds).toBe(100);
    expect(player.state.getLatestValue().durationSeconds).toBe(100);
  });

  it('preloads metadata and updates duration before playback starts', () => {
    const probe = document.createElement('audio');
    const createElementSpy = vi.spyOn(document, 'createElement').mockReturnValue(probe);
    const durationSpy = vi.spyOn(probe, 'duration', 'get').mockReturnValue(42);

    const player = makePlayer({ durationSeconds: undefined });

    probe.dispatchEvent(new Event('loadedmetadata'));

    expect(createElementSpy).toHaveBeenCalledWith('audio');
    expect(player.durationSeconds).toBe(42);
    expect(player.state.getLatestValue().durationSeconds).toBe(42);

    durationSpy.mockRestore();
  });

  it('constructor marks not playable when mimeType unsupported', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('');
    expect(makePlayer({ mimeType: 'audio/unknown' }).canPlayRecord).toBe(false);
  });

  it('canPlayMimeType delegates to elementRef.canPlayType', () => {
    const player = makePlayer();
    // attach an element so canPlayMimeType uses elementRef
    player['ensureElementRef']();
    const spy = vi.spyOn(player.elementRef, 'canPlayType').mockReturnValue('probably');
    expect(player.canPlayMimeType('audio/ogg')).toBe(true);
    expect(spy).toHaveBeenCalledWith('audio/ogg');
  });

  it('play() success updates isPlaying and playbackRate', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
    const player = makePlayer({ playbackRates: [1, 1.5, 2] });

    await player.play({ currentPlaybackRate: 1.5 });

    expect(player.isPlaying).toBe(true);
    expect(player.currentPlaybackRate).toBe(1.5);
    expect(player.elementRef.playbackRate).toBe(1.5);

    expect(player['_pool'].setActiveAudioPlayer).toHaveBeenCalledWith(player);
  });

  it('play() early-return path when element is already playing', async () => {
    const player = makePlayer();

    // Make element look like it's already playing
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);

    // attach and spy on the concrete element
    player['ensureElementRef']();
    const playSpy = vi.spyOn(player.elementRef, 'play');

    await player.play();
    expect(player.isPlaying).toBe(true);
    expect(playSpy).not.toHaveBeenCalled();
  });

  it('play() when not playable triggers registerError {errCode:not-playable}', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('');
    const { onError, plugin } = makeErrorPlugin();
    const player = makePlayer({ mimeType: 'audio/zzz', plugins: [plugin] });
    await player.play();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ errCode: 'not-playable', player }),
    );
    expect(player.isPlaying).toBe(false);
  });

  it('play() when element.play rejects triggers registerError(error) and isPlaying=false', async () => {
    const { onError, plugin } = makeErrorPlugin();
    const player = makePlayer({ plugins: [plugin] });
    player['ensureElementRef']();
    vi.spyOn(player.elementRef, 'play').mockRejectedValueOnce(new Error('x'));
    await player.play();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ errCode: 'not-playable', player }),
    );
    expect(player.isPlaying).toBe(false);
  });

  it('safety timeout pauses if play did not resolve within 2000ms', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
    vi.useFakeTimers({ now: Date.now() });
    const { onError, plugin } = makeErrorPlugin();
    const player = makePlayer({ plugins: [plugin] });

    let resolve: (value: void | PromiseLike<void>) => void;
    // attach and stub play to a pending promise
    player['ensureElementRef']();
    vi.spyOn(player.elementRef, 'play').mockImplementation(
      () =>
        new Promise((res) => {
          resolve = res;
        }),
    );
    const pauseSpy = vi.spyOn(player.elementRef!, 'pause').mockImplementation(() => {});

    const playPromise = player.play();
    vi.advanceTimersByTime(2000);
    resolve!();
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(player.isPlaying).toBe(false);
    expect(onError).not.toHaveBeenCalled();

    vi.useRealTimers();
    await Promise.resolve(playPromise);
  });

  it('safety timeout registers failed-to-start if pause throws', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
    vi.useFakeTimers({ now: Date.now() });
    const { onError, plugin } = makeErrorPlugin();
    const player = makePlayer({ plugins: [plugin] });

    let resolve: (value: void | PromiseLike<void>) => void;
    player['ensureElementRef']();
    vi.spyOn(player.elementRef, 'play').mockImplementation(
      () =>
        new Promise((res) => {
          resolve = res;
        }),
    );
    vi.spyOn(player.elementRef, 'pause').mockImplementation(() => {
      throw new Error('nope');
    });

    player.play();
    vi.advanceTimersByTime(2000);
    resolve();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ errCode: 'failed-to-start', player }),
    );

    vi.useRealTimers();
  });

  it('pause() when element is playing updates state and calls audioElement.pause()', () => {
    const player = makePlayer();
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);

    player['ensureElementRef']();
    const pauseSpy = vi.spyOn(player.elementRef, 'pause');
    player.pause();
    expect(pauseSpy).toHaveBeenCalled();
    expect(player.isPlaying).toBe(false);
  });

  it('pause() when element is not playing does nothing', () => {
    const player = makePlayer();
    player['ensureElementRef']();
    const pauseSpy = vi.spyOn(player.elementRef, 'pause');
    player.pause();
    expect(pauseSpy).not.toHaveBeenCalled();
  });

  it('increasePlaybackRate() updates state even before the element is attached', () => {
    const player = makePlayer({ playbackRates: [1, 1.5, 2] });

    expect(player.elementRef).toBeNull();

    player.increasePlaybackRate();

    expect(player.currentPlaybackRate).toBe(1.5);
  });

  describe('setDescriptor with a new src while holding the element', () => {
    // Loading a new source pauses a real element, which jsdom does not do.
    const pauseOnSourceChange = () => {
      let paused = true;
      vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(
        () => paused,
      );
      vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (
        this: HTMLMediaElement,
        value: string,
      ) {
        this.setAttribute('src', value);
        paused = true;
      });
      return { setPaused: (value: boolean) => (paused = value) };
    };

    const SWITCHED_POSITION = 12;

    const makePlayingPlayer = (overrides: Partial<AudioPlayerOptions> = {}) => {
      vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
      const { setPaused } = pauseOnSourceChange();
      const player = makePlayer({ src: 'blob:local', ...overrides });
      const element = player['ensureElementRef']();
      setPaused(false);
      element.currentTime = SWITCHED_POSITION;
      player.state.partialNext({
        isPlaying: true,
        secondsElapsed: SWITCHED_POSITION - 1,
      });
      return { element, player };
    };

    it('continues a playing player from the element position on the new source', () => {
      const { element, player } = makePlayingPlayer();
      const playSpy = vi.spyOn(element, 'play');

      player.setDescriptor({ id: 'id-1', src: SRC });
      element.currentTime = 0;
      element.dispatchEvent(new Event('loadedmetadata'));

      expect(element.getAttribute('src')).toBe(SRC);
      expect(element.currentTime).toBe(SWITCHED_POSITION);
      expect(playSpy).toHaveBeenCalledTimes(1);
    });

    it('keeps the progress while the new source loads', () => {
      const { element, player } = makePlayingPlayer();

      player.setDescriptor({ id: 'id-1', src: SRC });
      element.currentTime = 0;
      element.dispatchEvent(new Event('timeupdate'));

      expect(player.secondsElapsed).toBe(SWITCHED_POSITION);
    });

    it('keeps the known duration when the new descriptor has none', () => {
      const { player } = makePlayingPlayer({ durationSeconds: 42 });

      player.setDescriptor({ id: 'id-1', src: SRC });

      expect(player.durationSeconds).toBe(42);
    });

    it('resumes a start that the switch interrupted, without reporting an error', async () => {
      vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
      pauseOnSourceChange();
      const { onError, plugin } = makeErrorPlugin();
      const player = makePlayer({ plugins: [plugin], src: 'blob:local' });
      const element = player['ensureElementRef']();
      let rejectFirstStart: (error: Error) => void = () => {};
      const playSpy = vi
        .spyOn(element, 'play')
        .mockImplementationOnce(
          () => new Promise<void>((_, reject) => (rejectFirstStart = reject)),
        );
      const firstStart = player.play();

      player.setDescriptor({ id: 'id-1', src: SRC });
      rejectFirstStart(new DOMException('interrupted', 'AbortError'));
      await firstStart;

      expect(playSpy).toHaveBeenCalledTimes(2);
      expect(onError).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(player.isPlaying).toBe(true));
    });

    it('keeps the safety timeout of the start that resumes playback', async () => {
      vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
      pauseOnSourceChange();
      vi.useFakeTimers({ now: Date.now() });
      const player = makePlayer({ src: 'blob:local' });
      const element = player['ensureElementRef']();
      let rejectFirstStart: (error: Error) => void = () => {};
      vi.spyOn(element, 'play')
        .mockImplementationOnce(
          () => new Promise<void>((_, reject) => (rejectFirstStart = reject)),
        )
        // The resumed start never settles.
        .mockImplementationOnce(() => new Promise<void>(() => {}));
      const pauseSpy = vi.spyOn(element, 'pause');
      const firstStart = player.play();

      player.setDescriptor({ id: 'id-1', src: SRC });
      rejectFirstStart(new DOMException('interrupted', 'AbortError'));
      await firstStart;
      vi.advanceTimersByTime(2000);

      expect(pauseSpy).toHaveBeenCalledTimes(1);
      expect(player.isPlaying).toBe(false);
      vi.useRealTimers();
    });

    it('reports a start that fails for another reason during a source switch', async () => {
      vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
      pauseOnSourceChange();
      const { onError, plugin } = makeErrorPlugin();
      const player = makePlayer({ plugins: [plugin], src: 'blob:local' });
      const element = player['ensureElementRef']();
      let rejectFirstStart: (error: Error) => void = () => {};
      vi.spyOn(element, 'play').mockImplementationOnce(
        () => new Promise<void>((_, reject) => (rejectFirstStart = reject)),
      );
      const firstStart = player.play();

      player.setDescriptor({ id: 'id-1', src: SRC });
      rejectFirstStart(new DOMException('blocked', 'NotAllowedError'));
      await firstStart;

      expect(onError).toHaveBeenCalled();
    });

    it('reports a start interrupted without a source switch', async () => {
      vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
      const { onError, plugin } = makeErrorPlugin();
      const player = makePlayer({ plugins: [plugin] });
      const element = player['ensureElementRef']();
      vi.spyOn(element, 'play').mockRejectedValueOnce(
        new DOMException('interrupted', 'AbortError'),
      );

      await player.play();

      expect(onError).toHaveBeenCalled();
      expect(player.isPlaying).toBe(false);
    });

    it('plays the new source after the previous one failed to load', async () => {
      vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
      pauseOnSourceChange();
      const player = makePlayer({ src: 'blob:revoked' });
      const element = player['ensureElementRef']();
      Object.defineProperty(element, 'error', {
        configurable: true,
        value: { code: 4 } as MediaError,
      });
      element.dispatchEvent(new Event('error'));
      expect(player.canPlayRecord).toBe(false);
      const playSpy = vi.spyOn(element, 'play').mockResolvedValue();

      player.setDescriptor({ id: 'id-1', src: SRC });
      await player.play();

      expect(player.canPlayRecord).toBe(true);
      expect(playSpy).toHaveBeenCalledTimes(1);
    });

    it('keeps the position of a paused player without starting playback', () => {
      pauseOnSourceChange();
      const player = makePlayer({ src: 'blob:local' });
      const element = player['ensureElementRef']();
      player.state.partialNext({ secondsElapsed: SWITCHED_POSITION });
      const playSpy = vi.spyOn(element, 'play');

      player.setDescriptor({ id: 'id-1', src: SRC });
      element.dispatchEvent(new Event('loadedmetadata'));

      expect(element.getAttribute('src')).toBe(SRC);
      expect(element.currentTime).toBe(SWITCHED_POSITION);
      expect(playSpy).not.toHaveBeenCalled();
    });
  });

  it('stop() pauses, resets secondsElapsed and currentTime', () => {
    const player = makePlayer();
    player['ensureElementRef']();
    const pauseSpy = vi.spyOn(player, 'pause');
    player.state.partialNext({ secondsElapsed: 50 });
    expect(player.secondsElapsed).toBe(50);

    player.stop();
    expect(pauseSpy).toHaveBeenCalled();
    expect(player.secondsElapsed).toBe(0);
    expect(player.elementRef.currentTime).toBe(0);
  });

  it('ended event resets playback state to initial position', () => {
    const player = makePlayer();

    player.play();
    player.state.partialNext({ isPlaying: true });
    player.setSecondsElapsed(50);

    expect(player.state.getLatestValue().secondsElapsed).toBe(50);

    player.elementRef.dispatchEvent(new Event('ended'));

    const st = player.state.getLatestValue();
    expect(st.isPlaying).toBe(false);
    expect(st.secondsElapsed).toBe(0);
    expect(st.progressPercent).toBe(0);
    expect(player.elementRef.currentTime).toBe(0);
  });

  it('togglePlay delegates to play() / pause()', async () => {
    const p = makePlayer();

    const playSpy = vi.spyOn(p, 'play');
    const pauseSpy = vi.spyOn(p, 'pause');

    await p.togglePlay();
    expect(playSpy).toHaveBeenCalled();

    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
    p.state.partialNext({ isPlaying: true });
    await p.togglePlay();
    expect(pauseSpy).toHaveBeenCalled();
    p.state.partialNext({ isPlaying: false });
  });

  it('increasePlaybackRate cycles through playbackRates', () => {
    const p = makePlayer({ playbackRates: [1, 1.25, 1.5] });
    p.play();
    expect(p.currentPlaybackRate).toBe(1);
    expect(p.elementRef.playbackRate).toBe(1);

    p.increasePlaybackRate();
    expect(p.currentPlaybackRate).toBe(1.25);
    expect(p.elementRef.playbackRate).toBe(1.25);

    p.increasePlaybackRate();
    expect(p.currentPlaybackRate).toBe(1.5);
    expect(p.elementRef.playbackRate).toBe(1.5);

    p.increasePlaybackRate();
    expect(p.currentPlaybackRate).toBe(1);
    expect(p.elementRef.playbackRate).toBe(1);
  });

  it('seek updates currentTime and progress when seekable', () => {
    const p = makePlayer();
    p.play();
    vi.spyOn(p.elementRef, 'duration', 'get').mockReturnValue(120);

    const target = document.createElement('div');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(
      fromPartial<DOMRect>({ width: 100, x: 0 }),
    );

    p.seek({ clientX: 50, currentTarget: target });

    expect(p.elementRef.currentTime).toBeCloseTo(60, 5);
    expect(p.state.getLatestValue().progressPercent).toBeCloseTo(50, 5);
    expect(p.state.getLatestValue().secondsElapsed).toBeCloseTo(60, 5);
  });

  it('seek does nothing if ratio is out of 0..1', () => {
    const p = makePlayer();
    p.play();
    vi.spyOn(p.elementRef, 'duration', 'get').mockReturnValue(120);
    const target = document.createElement('div');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(
      fromPartial<DOMRect>({ width: 100, x: 0 }),
    );

    p.seek({ clientX: 150, currentTarget: target }); // clientX > width
    expect(p.state.getLatestValue().secondsElapsed).toBe(0);
  });

  it('seek emits errCode seek-not-supported when not seekable', () => {
    const { onError, plugin } = makeErrorPlugin();
    const player = makePlayer({ plugins: [plugin] });
    player['ensureElementRef']();

    // not seekable
    vi.spyOn(player.elementRef, 'duration', 'get').mockReturnValue(NaN);

    const target = document.createElement('div');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(
      fromPartial<DOMRect>({ width: 100, x: 0 }),
    );

    player.seek({ clientX: 50, currentTarget: target });

    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ errCode: 'seek-not-supported', player }),
    );
  });

  it('setSecondsElapsed updates seconds and progressPercent in state', () => {
    const p = makePlayer();
    p.play();
    vi.spyOn(p.elementRef, 'duration', 'get').mockReturnValue(200);

    p.setSecondsElapsed(40);
    const st = p.state.getLatestValue();
    expect(st.secondsElapsed).toBe(40);
    expect(st.progressPercent).toBeCloseTo(20, 5); // 40/200*100
  });

  it('elementIsPlaying utility', () => {
    const el = document.createElement('audio');

    const pausedSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'paused', 'get')
      .mockReturnValue(true);
    const endedSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'ended', 'get')
      .mockReturnValue(false);

    expect(elementIsPlaying(el)).toBe(false);

    pausedSpy.mockReturnValue(false);
    expect(elementIsPlaying(el)).toBe(true);

    endedSpy.mockReturnValue(true);
    expect(elementIsPlaying(el)).toBe(false);
  });

  it('requestRemoval clears element (load not called) and nulls elementRef, notifies plugins', () => {
    const onRemove = vi.fn();
    const player = makePlayer({ plugins: [{ id: 'TestOnRemove', onRemove }] });

    // attach concrete element to spy on load()
    player['ensureElementRef']();
    const el = createdAudios[1];
    const loadSpy = vi.spyOn(el, 'load');

    expect(player.elementRef).toBe(el);

    player.requestRemoval();

    expect(loadSpy).not.toHaveBeenCalled();
    expect(player.elementRef).toBeNull();
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ player }));
  });

  it('play() after requestRemoval is a no-op (player disposed)', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
    const player = makePlayer();

    // ensure element exists before removal
    player['ensureElementRef']();
    const firstEl = createdAudios[1];
    expect(player.elementRef).toBe(firstEl);

    player.requestRemoval();
    expect(player.elementRef).toBeNull();

    await player.play();

    // disposed: play() should not recreate element or change state
    expect(player.elementRef).toBeNull();
    expect(player.isPlaying).toBe(false);
    expect(createdAudios.length).toBe(2);
  });

  describe('playback start', () => {
    beforeEach(() => {
      vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
    });

    const makePlaybackStartPlugin = (
      id = 'TestPlaybackStartPlugin',
      handlesStart: () => boolean = () => true,
    ) => {
      const onPlaybackStarted = vi.fn(handlesStart);
      return { onPlaybackStarted, plugin: { id, onPlaybackStarted } };
    };

    const progressTo = (player: AudioPlayer, seconds: number) => {
      player.elementRef.currentTime = seconds;
      player.elementRef.dispatchEvent(new Event('timeupdate'));
    };

    it('is reported to plugins on the first progress while playing', async () => {
      const { onPlaybackStarted, plugin } = makePlaybackStartPlugin();
      const player = makePlayer({ plugins: [plugin] });

      await player.play();
      progressTo(player, 0.25);

      expect(onPlaybackStarted).toHaveBeenCalledTimes(1);
      expect(onPlaybackStarted).toHaveBeenCalledWith({ player });
    });

    it('is not reported while playback has not advanced', async () => {
      const { onPlaybackStarted, plugin } = makePlaybackStartPlugin();
      const player = makePlayer({ plugins: [plugin] });

      await player.play();
      progressTo(player, 0);

      expect(onPlaybackStarted).not.toHaveBeenCalled();
    });

    it('is not reported for progress without playback', () => {
      const { onPlaybackStarted, plugin } = makePlaybackStartPlugin();
      const player = makePlayer({ plugins: [plugin] });

      player['ensureElementRef']();
      progressTo(player, 2);

      expect(onPlaybackStarted).not.toHaveBeenCalled();
    });

    it('is not reported when the start fails', async () => {
      const { onPlaybackStarted, plugin } = makePlaybackStartPlugin();
      const player = makePlayer({ plugins: [plugin] });
      player['ensureElementRef']();
      vi.spyOn(player.elementRef, 'play').mockRejectedValueOnce(new Error('x'));

      await player.play();
      progressTo(player, 0.25);

      expect(onPlaybackStarted).not.toHaveBeenCalled();
    });

    it('is reported again on the next progress until a plugin handles it', async () => {
      const handlesStart = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
      const { onPlaybackStarted, plugin } = makePlaybackStartPlugin(
        'TestPlaybackStartPlugin',
        handlesStart,
      );
      const player = makePlayer({ plugins: [plugin] });

      await player.play();
      progressTo(player, 0.25);
      progressTo(player, 0.5);
      progressTo(player, 0.75);

      expect(onPlaybackStarted).toHaveBeenCalledTimes(2);
    });

    it('is not reported again once handled, also after a pause and a new start', async () => {
      const { onPlaybackStarted, plugin } = makePlaybackStartPlugin();
      const player = makePlayer({ plugins: [plugin] });

      await player.play();
      progressTo(player, 0.25);
      player.state.partialNext({ isPlaying: false });
      await player.play();
      progressTo(player, 0.5);

      expect(onPlaybackStarted).toHaveBeenCalledTimes(1);
    });

    it('is tracked separately for each plugin', async () => {
      const handling = makePlaybackStartPlugin('HandlingPlugin');
      const deferring = makePlaybackStartPlugin('DeferringPlugin', () => false);
      const player = makePlayer({ plugins: [handling.plugin, deferring.plugin] });

      await player.play();
      progressTo(player, 0.25);
      progressTo(player, 0.5);

      expect(handling.onPlaybackStarted).toHaveBeenCalledTimes(1);
      expect(deferring.onPlaybackStarted).toHaveBeenCalledTimes(2);
    });

    it('logs a throwing plugin once and still reports the start to the other plugins', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const playbackStartError = new Error('handler failed');
      const throwing = makePlaybackStartPlugin('ThrowingPlugin', () => {
        throw playbackStartError;
      });
      const handling = makePlaybackStartPlugin('HandlingPlugin');
      const player = makePlayer({ plugins: [throwing.plugin, handling.plugin] });

      await player.play();
      progressTo(player, 0.25);
      progressTo(player, 0.5);

      expect(throwing.onPlaybackStarted).toHaveBeenCalledTimes(1);
      expect(handling.onPlaybackStarted).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledWith('[AUDIO PLAYER]', playbackStartError);
    });

    it('logs a value that is not an Error as the cause and still reports the start to the other plugins', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const thrownValue = Object.create(null);
      const throwing = makePlaybackStartPlugin('ThrowingPlugin', () => {
        throw thrownValue;
      });
      const handling = makePlaybackStartPlugin('HandlingPlugin');
      const player = makePlayer({ plugins: [throwing.plugin, handling.plugin] });

      await player.play();
      progressTo(player, 0.25);

      const [, loggedError] = consoleError.mock.calls[0];
      expect(loggedError).toBeInstanceOf(Error);
      expect((loggedError as Error).cause).toBe(thrownValue);
      expect(handling.onPlaybackStarted).toHaveBeenCalledTimes(1);
    });
  });
});
