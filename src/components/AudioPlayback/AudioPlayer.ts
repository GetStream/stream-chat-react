import { StateStore } from '@stream-io/state-store';
import throttle from 'lodash.throttle';
import type { AudioPlayerPlugin } from './plugins';
import type { AudioPlayerPool } from './AudioPlayerPool';

export type AudioPlayerErrorCode =
  | 'failed-to-start'
  | 'not-playable'
  | 'seek-not-supported'
  | (string & {});

export type RegisterAudioPlayerErrorParams = {
  error?: Error;
  errCode?: AudioPlayerErrorCode;
};

export type AudioPlayerDescriptor = {
  id: string;
  src: string;
  /** Audio duration in seconds. */
  durationSeconds?: number;
  fileSize?: number | string;
  /**
   * MIME type checked with `canPlayType` when the player is created. When unsupported,
   * `canPlayRecord` is false and `play` registers a `'not-playable'` error.
   */
  mimeType?: string;
  title?: string;
  waveformData?: number[];
};

export type AudioPlayerPlayAudioParams = {
  currentPlaybackRate?: number;
  playbackRates?: number[];
};

export type AudioPlayerState = {
  /** Signals whether the browser can play the record. */
  canPlayRecord: boolean;
  /** Current playback speed. Starts as the first item of `playbackRates`. */
  currentPlaybackRate: number;
  /** Audio duration in seconds, from descriptor or loaded metadata. */
  durationSeconds?: number;
  /** Audio element held by the player, `null` while it holds none. */
  elementRef: HTMLAudioElement | null;
  /** Signals whether the playback is in progress. */
  isPlaying: boolean;
  /** Keeps the latest playback error reference. */
  playbackError: Error | null;
  /** Available playback speeds. Defaults to 1.0, 1.5 and 2.0. */
  playbackRates: number[];
  /** Playback progress expressed in percent. */
  progressPercent: number;
  /** Playback progress expressed in seconds. */
  secondsElapsed: number;
};

export type AudioPlayerOptions = AudioPlayerDescriptor & {
  /** Playback speeds that replace the defaults (1.0, 1.5, 2.0). */
  playbackRates?: number[];
  plugins?: AudioPlayerPlugin[];
  pool: AudioPlayerPool;
};

const DEFAULT_PLAYBACK_RATES = [1.0, 1.5, 2.0];

const PLAYBACK_START_HOOK_FAILED_MESSAGE = 'Playback start hook failed';

const isSeekable = (audioElement: HTMLAudioElement) =>
  !(audioElement.duration === Infinity || isNaN(audioElement.duration));

export const defaultRegisterAudioPlayerError = ({
  error,
}: RegisterAudioPlayerErrorParams = {}) => {
  if (!error) return;
  console.error('[AUDIO PLAYER]', error);
};

export const elementIsPlaying = (audioElement: HTMLAudioElement | null) =>
  audioElement && !(audioElement.paused || audioElement.ended);

/** Whether `element.play()` rejected because something interrupted the start (`AbortError`). */
const isPlayInterrupted = (error: unknown) => (error as Error)?.name === 'AbortError';

export type SeekFn = (params: {
  clientX: number;
  currentTarget: HTMLDivElement;
}) => Promise<void>;

export class AudioPlayer {
  state: StateStore<AudioPlayerState>;
  private _data: AudioPlayerDescriptor;
  private _plugins = new Map<string, AudioPlayerPlugin>();
  private playTimeout: ReturnType<typeof setTimeout> | undefined = undefined;
  private unsubscribeEventListeners: (() => void) | null = null;
  private _pool: AudioPlayerPool;
  private _disposed = false;
  private _pendingLoadedMeta?: { element: HTMLAudioElement; onLoaded: () => void };
  private _elementIsReadyPromise?: Promise<boolean>;
  private _metadataProbe: HTMLAudioElement | null = null;
  private _metadataProbePromise?: Promise<void>;
  private _restoringPosition = false;
  private _removalTimeout: ReturnType<typeof setTimeout> | undefined = undefined;
  private _pluginIdsThatHandledPlaybackStart = new Set<string>();

  constructor({
    durationSeconds,
    fileSize,
    id,
    mimeType,
    playbackRates: customPlaybackRates,
    plugins,
    pool,
    src,
    title,
    waveformData,
  }: AudioPlayerOptions) {
    this._data = {
      durationSeconds,
      fileSize,
      id,
      mimeType,
      src,
      title,
      waveformData,
    };
    this._pool = pool;
    this.setPlugins(() => plugins ?? []);

    const playbackRates = customPlaybackRates?.length
      ? customPlaybackRates
      : DEFAULT_PLAYBACK_RATES;

    // The shared element is acquired lazily; a temporary `Audio` probes the MIME type instead.
    const canPlayRecord = mimeType ? !!new Audio().canPlayType(mimeType) : true;

    this.state = new StateStore<AudioPlayerState>({
      canPlayRecord,
      currentPlaybackRate: playbackRates[0],
      durationSeconds,
      elementRef: null,
      isPlaying: false,
      playbackError: null,
      playbackRates,
      progressPercent: 0,
      secondsElapsed: 0,
    });

    this.plugins.forEach((p) => p.onInit?.({ player: this }));
    this.preloadMetadata();
  }

  private get plugins(): AudioPlayerPlugin[] {
    return Array.from(this._plugins.values());
  }

  get canPlayRecord() {
    return this.state.getLatestValue().canPlayRecord;
  }

  get elementRef() {
    return this.state.getLatestValue().elementRef;
  }

  get isPlaying(): boolean {
    return this.state.getLatestValue().isPlaying;
  }

  get currentPlaybackRate() {
    return this.state.getLatestValue().currentPlaybackRate;
  }

  get playbackRates() {
    return this.state.getLatestValue().playbackRates;
  }

  get durationSeconds() {
    return this.state.getLatestValue().durationSeconds;
  }

  get fileSize() {
    return this._data.fileSize;
  }

  get id() {
    return this._data.id;
  }

  get src() {
    return this._data.src;
  }

  get mimeType() {
    return this._data.mimeType;
  }

  get title() {
    return this._data.title;
  }

  get waveformData() {
    return this._data.waveformData;
  }

  get secondsElapsed() {
    return this.state.getLatestValue().secondsElapsed;
  }

  get progressPercent() {
    return this.state.getLatestValue().progressPercent;
  }

  get disposed() {
    return this._disposed;
  }

  private setDurationSeconds = (durationSeconds?: number) => {
    this._data.durationSeconds = durationSeconds;
    this.state.partialNext({ durationSeconds });
  };

  private ensureElementRef(): HTMLAudioElement {
    if (this._disposed) {
      throw new Error('AudioPlayer is disposed');
    }
    if (!this.elementRef) {
      const el = this._pool.acquireElement({
        owner: this,
        src: this.src,
      });
      this.setRef(el);
    }
    return this.elementRef as HTMLAudioElement;
  }
  private setPlaybackStartSafetyTimeout = () => {
    clearTimeout(this.playTimeout);
    this.playTimeout = setTimeout(() => {
      if (!this.elementRef) return;
      try {
        this.elementRef.pause();
        this.state.partialNext({ isPlaying: false });
      } catch (e) {
        this.registerError({ errCode: 'failed-to-start' });
      }
    }, 2000);
  };

  private updateDurationFromElement = (element: HTMLAudioElement) => {
    const duration = element.duration;
    if (
      typeof duration !== 'number' ||
      isNaN(duration) ||
      !isFinite(duration) ||
      duration <= 0
    ) {
      return;
    }
    this.setDurationSeconds(duration);
  };

  private clearMetadataProbe = () => {
    const probe = this._metadataProbe;
    this._metadataProbe = null;
    this._metadataProbePromise = undefined;

    if (!probe) return;

    try {
      probe.pause();
    } catch {
      // ignore
    }

    probe.removeAttribute('src');
    try {
      probe.load();
    } catch {
      // ignore
    }
  };

  private preloadMetadata = () => {
    if (
      this._disposed ||
      this.durationSeconds != null ||
      !this.src ||
      this._metadataProbePromise ||
      typeof document === 'undefined'
    ) {
      return;
    }

    const probe = document.createElement('audio');
    probe.preload = 'metadata';
    this._metadataProbe = probe;
    this._metadataProbePromise = new Promise((resolve) => {
      const cleanup = () => {
        probe.removeEventListener('loadedmetadata', handleLoadedMetadata);
        probe.removeEventListener('error', handleError);
        if (this._metadataProbe === probe) {
          this.clearMetadataProbe();
        } else {
          this._metadataProbePromise = undefined;
        }
        resolve();
      };

      const handleLoadedMetadata = () => {
        this.updateDurationFromElement(probe);
        cleanup();
      };

      const handleError = () => {
        cleanup();
      };

      probe.addEventListener('loadedmetadata', handleLoadedMetadata, { once: true });
      probe.addEventListener('error', handleError, { once: true });
      probe.src = this.src;
      try {
        probe.load();
      } catch {
        cleanup();
      }
    });
  };

  private clearPlaybackStartSafetyTimeout = () => {
    if (!this.elementRef) return;
    clearTimeout(this.playTimeout);
    this.playTimeout = undefined;
  };

  private clearPendingLoadedMeta = () => {
    const pending = this._pendingLoadedMeta;
    if (pending?.element && pending.onLoaded) {
      pending.element.removeEventListener('loadedmetadata', pending.onLoaded);
    }
    this._pendingLoadedMeta = undefined;
  };

  private restoreSavedPosition = (elementRef: HTMLAudioElement) => {
    const saved = this.secondsElapsed;
    if (!saved || saved <= 0) return;
    const apply = () => {
      const duration = elementRef.duration;
      const clamped =
        typeof duration === 'number' && !isNaN(duration) && isFinite(duration)
          ? Math.min(saved, duration)
          : saved;
      try {
        if (elementRef.currentTime === clamped) return;
        elementRef.currentTime = clamped;
        // Preempt UI with restored position to avoid flicker
        this.setSecondsElapsed(clamped);
      } catch {
        // ignore
      }
    };
    // readyState below 1 (HAVE_NOTHING): nothing is known about the media resource yet.
    if (elementRef.readyState < 1) {
      this.clearPendingLoadedMeta();
      this._restoringPosition = true;
      const onLoaded = () => {
        // Ensure this callback still belongs to the same pending registration and same element
        if (this._pendingLoadedMeta?.onLoaded !== onLoaded) return;
        this._pendingLoadedMeta = undefined;
        if (this.elementRef !== elementRef) {
          this._restoringPosition = false;
          return;
        }
        apply();
        this._restoringPosition = false;
      };
      elementRef.addEventListener('loadedmetadata', onLoaded, { once: true });
      this._pendingLoadedMeta = { element: elementRef, onLoaded };
    } else {
      this._restoringPosition = true;
      apply();
      this._restoringPosition = false;
    }
  };

  /** Whether a `play()` call is waiting for the element to start. */
  private get isStartingPlayback() {
    return this.playTimeout !== undefined;
  }

  /**
   * Loads `src` into the element this player holds, at the position reached so far, and resumes
   * playback if it was playing or starting: the same audio continues from its new address.
   */
  private switchElementSource = (elementRef: HTMLAudioElement, src: string) => {
    const resumes = !!elementIsPlaying(elementRef) || this.isStartingPlayback;
    if (elementRef.currentTime > 0) this.setSecondsElapsed(elementRef.currentTime);
    // A source the element could not load (an expired or revoked URL) does not make the new one
    // unplayable: playability comes from the MIME type again.
    this.state.partialNext({
      canPlayRecord: this.mimeType ? this.canPlayMimeType(this.mimeType) : true,
    });
    elementRef.src = src;
    this.restoreSavedPosition(elementRef);
    if (resumes) void this.play();
  };

  setDescriptor(descriptor: AudioPlayerDescriptor) {
    const previousSrc = this.src;
    this._data = { ...this._data, ...descriptor };
    if (descriptor.src !== previousSrc && this.elementRef) {
      this.switchElementSource(this.elementRef, descriptor.src);
      // The same audio keeps the duration known so far; the element's `loadedmetadata` refreshes it.
      if (descriptor.durationSeconds != null) {
        this.setDurationSeconds(descriptor.durationSeconds);
      }
      return;
    }
    if (descriptor.src && descriptor.src !== previousSrc) {
      this.clearMetadataProbe();
      if (descriptor.durationSeconds == null) {
        this.setDurationSeconds(undefined);
        this.preloadMetadata();
      } else {
        this.setDurationSeconds(descriptor.durationSeconds);
      }
      return;
    }
    if (descriptor.durationSeconds != null) {
      this.setDurationSeconds(descriptor.durationSeconds);
    }
  }

  private releaseElement({ resetState }: { resetState: boolean }) {
    this.clearPendingLoadedMeta();
    this.clearMetadataProbe();
    this._restoringPosition = false;
    if (resetState) {
      this.stop();
    } else {
      // Ensure isPlaying reflects reality, but keep progress/seconds
      this.state.partialNext({ isPlaying: false });
      if (this.elementRef) {
        try {
          this.elementRef.pause();
        } catch {
          // ignore
        }
      }
    }
    if (this.elementRef) {
      this._pool.releaseElement(this);
      this.setRef(null);
    }
  }

  private elementIsReady = (): Promise<boolean> => {
    if (this._elementIsReadyPromise) return this._elementIsReadyPromise;

    this._elementIsReadyPromise = new Promise((resolve) => {
      if (!this.elementRef) return resolve(false);
      const element = this.elementRef;
      const handleLoaded = () => {
        element.removeEventListener('loadedmetadata', handleLoaded);
        resolve(element.readyState > 0);
      };
      element.addEventListener('loadedmetadata', handleLoaded);
    });

    return this._elementIsReadyPromise;
  };

  private setRef = (elementRef: HTMLAudioElement | null) => {
    if (elementIsPlaying(this.elementRef)) {
      // preserve state during swap
      this.releaseElement({ resetState: false });
    }
    this.clearPendingLoadedMeta();
    this.clearMetadataProbe();
    this._restoringPosition = false;
    this._elementIsReadyPromise = undefined;
    this.state.partialNext({ elementRef });
    if (elementRef) {
      this.registerSubscriptions();
    }
  };

  setSecondsElapsed = (secondsElapsed: number) => {
    const duration = this.elementRef?.duration ?? this.durationSeconds;
    this.state.partialNext({
      progressPercent: duration && secondsElapsed ? (secondsElapsed / duration) * 100 : 0,
      secondsElapsed,
    });
  };

  setPlugins(setter: (currentPlugins: AudioPlayerPlugin[]) => AudioPlayerPlugin[]) {
    this._plugins = setter(this.plugins).reduce((acc, plugin) => {
      if (plugin.id) {
        acc.set(plugin.id, plugin);
      }
      return acc;
    }, new Map<string, AudioPlayerPlugin>());
  }

  canPlayMimeType = (mimeType: string) => {
    if (!mimeType) return false;
    if (this.elementRef) return !!this.elementRef.canPlayType(mimeType);
    return !!new Audio().canPlayType(mimeType);
  };

  play = async (params?: AudioPlayerPlayAudioParams) => {
    if (this._disposed) return;
    const elementRef = this.ensureElementRef();
    if (elementIsPlaying(this.elementRef)) {
      if (this.isPlaying) return;
      this.state.partialNext({ isPlaying: true });
      return;
    }

    const { currentPlaybackRate, playbackRates } = {
      currentPlaybackRate: this.currentPlaybackRate,
      playbackRates: this.playbackRates,
      ...params,
    };

    if (!this.canPlayRecord) {
      this.registerError({ errCode: 'not-playable' });
      return;
    }

    this.restoreSavedPosition(elementRef);

    elementRef.playbackRate = currentPlaybackRate ?? this.currentPlaybackRate;

    this.setPlaybackStartSafetyTimeout();
    const startTimeout = this.playTimeout;
    const startSrc = this.src;

    try {
      await elementRef.play();
      this.state.partialNext({
        currentPlaybackRate,
        isPlaying: true,
        playbackRates,
      });
      this._pool.setActiveAudioPlayer(this);
    } catch (e) {
      // A start interrupted by a new source is not a failure: the switch resumes playback itself.
      const replacedBySourceSwitch = isPlayInterrupted(e) && this.src !== startSrc;
      if (!replacedBySourceSwitch) {
        this.registerError({ error: e as Error });
        this.state.partialNext({ isPlaying: false });
      }
    } finally {
      // A later `play()` may have armed its own safety timeout, which stays.
      if (this.playTimeout === startTimeout) this.clearPlaybackStartSafetyTimeout();
    }
  };

  pause = () => {
    if (!elementIsPlaying(this.elementRef)) return;
    this.clearPlaybackStartSafetyTimeout();

    // existence of the element already checked by elementIsPlaying
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    this.elementRef!.pause();
    this.state.partialNext({ isPlaying: false });
  };

  stop = () => {
    this.pause();
    this.state.partialNext({ isPlaying: false });
    this.setSecondsElapsed(0);
    if (this.elementRef) this.elementRef.currentTime = 0;
  };

  togglePlay = async () => (this.isPlaying ? this.pause() : await this.play());

  increasePlaybackRate = () => {
    let currentPlaybackRateIndex = this.state
      .getLatestValue()
      .playbackRates.findIndex((rate) => rate === this.currentPlaybackRate);
    if (currentPlaybackRateIndex === -1) {
      currentPlaybackRateIndex = 0;
    }
    const nextIndex =
      currentPlaybackRateIndex === this.playbackRates.length - 1
        ? 0
        : currentPlaybackRateIndex + 1;
    const currentPlaybackRate = this.playbackRates[nextIndex];
    this.state.partialNext({ currentPlaybackRate });
    if (this.elementRef) {
      this.elementRef.playbackRate = currentPlaybackRate;
    }
  };

  seek = throttle<SeekFn>(async ({ clientX, currentTarget }) => {
    let element = this.elementRef;
    if (!this.elementRef) {
      element = this.ensureElementRef();
      const isReady = await this.elementIsReady();
      if (!isReady) return;
    }
    if (!currentTarget || !element) return;
    if (!isSeekable(element)) {
      this.registerError({ errCode: 'seek-not-supported' });
      return;
    }

    const { width, x } = currentTarget.getBoundingClientRect();

    const ratio = (clientX - x) / width;
    if (ratio > 1 || ratio < 0) return;
    const currentTime = ratio * element.duration;
    this.setSecondsElapsed(currentTime);
    element.currentTime = currentTime;
  }, 16);

  private reportPlaybackStart() {
    if (!this.isPlaying || this.secondsElapsed <= 0) return;

    this.plugins.forEach(({ id, onPlaybackStarted }) => {
      if (!onPlaybackStarted || this._pluginIdsThatHandledPlaybackStart.has(id)) return;
      if (this.pluginHandlesPlaybackStart(onPlaybackStarted)) {
        this._pluginIdsThatHandledPlaybackStart.add(id);
      }
    });
  }

  private pluginHandlesPlaybackStart(
    onPlaybackStarted: NonNullable<AudioPlayerPlugin['onPlaybackStarted']>,
  ) {
    try {
      return onPlaybackStarted({ player: this });
    } catch (error) {
      defaultRegisterAudioPlayerError({
        error:
          error instanceof Error
            ? error
            : new Error(PLAYBACK_START_HOOK_FAILED_MESSAGE, { cause: error }),
      });
      return true;
    }
  }

  registerError = (params: RegisterAudioPlayerErrorParams) => {
    defaultRegisterAudioPlayerError(params);
    this.plugins.forEach(({ onError }) => onError?.({ player: this, ...params }));
  };

  /**
   * Disposes the player: releases its element and listeners, runs plugins' `onRemove`, and
   * deregisters it from the pool.
   */
  requestRemoval = () => {
    this._disposed = true;
    this.cancelScheduledRemoval();
    this.clearPendingLoadedMeta();
    this.clearMetadataProbe();
    this._restoringPosition = false;
    this.releaseElement({ resetState: true });
    this.unsubscribeEventListeners?.();
    this.unsubscribeEventListeners = null;
    this.plugins.forEach(({ onRemove }) => onRemove?.({ player: this }));
    this._pool.deregister(this.id);
  };

  cancelScheduledRemoval = () => {
    clearTimeout(this._removalTimeout);
    this._removalTimeout = undefined;
  };

  scheduleRemoval = (ms: number = 0) => {
    this.cancelScheduledRemoval();
    this._removalTimeout = setTimeout(() => {
      if (this.disposed) return;
      this.requestRemoval();
    }, ms);
  };

  /**
   * Releases the element and its listeners without disposing the player. Used by
   * `AudioPlaybackArbiter` to hand the shared element to another player.
   */
  releaseElementForHandoff = () => {
    if (!this.elementRef) return;
    this.releaseElement({ resetState: false });
    this.unsubscribeEventListeners?.();
    this.unsubscribeEventListeners = null;
  };

  registerSubscriptions = () => {
    this.unsubscribeEventListeners?.();

    const audioElement = this.elementRef;
    if (!audioElement) return;

    const handleEnded = () => {
      if (audioElement) {
        this.updateDurationFromElement(audioElement);
      }
      this.stop();
    };

    const handleError = (e: HTMLMediaElementEventMap['error']) => {
      // `audio.error.code` is 1 MEDIA_ERR_ABORTED, 2 MEDIA_ERR_NETWORK, 3 MEDIA_ERR_DECODE or
      // 4 MEDIA_ERR_SRC_NOT_SUPPORTED. The error is only logged; code 4 also marks the record
      // as not playable.
      const audio = e.currentTarget as HTMLAudioElement | null;
      const state: Partial<AudioPlayerState> = { isPlaying: false };

      if (!audio?.error?.code) {
        this.state.partialNext(state);
        return;
      }

      if (audio.error.code === 4) {
        state.canPlayRecord = false;
        this.state.partialNext(state);
      }

      const errorMsg = [
        undefined,
        'MEDIA_ERR_ABORTED: fetch aborted by user',
        'MEDIA_ERR_NETWORK: network failed while fetching',
        'MEDIA_ERR_DECODE: audio fetched but couldn’t decode',
        'MEDIA_ERR_SRC_NOT_SUPPORTED: source not supported',
      ][audio?.error?.code];
      if (!errorMsg) return;

      defaultRegisterAudioPlayerError({ error: new Error(errorMsg + ` (${audio.src})`) });
    };

    const handleTimeupdate = () => {
      const t = audioElement?.currentTime ?? 0;
      // Ignore spurious zero during restore/handoff to avoid UI flicker
      if (this._restoringPosition && t === 0) return;
      // Also avoid regressing UI to zero if we already have non-zero progress and we're not playing
      if (!this.isPlaying && t === 0 && this.secondsElapsed > 0) return;
      this.setSecondsElapsed(t);
      this.reportPlaybackStart();
    };

    const handleLoadedMetadata = () => {
      if (audioElement) {
        this.updateDurationFromElement(audioElement);
      }
    };

    audioElement.addEventListener('ended', handleEnded);
    audioElement.addEventListener('error', handleError);
    audioElement.addEventListener('loadedmetadata', handleLoadedMetadata);
    audioElement.addEventListener('timeupdate', handleTimeupdate);

    this.unsubscribeEventListeners = () => {
      audioElement.pause();
      audioElement.removeEventListener('ended', handleEnded);
      audioElement.removeEventListener('error', handleError);
      audioElement.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audioElement.removeEventListener('timeupdate', handleTimeupdate);
    };
  };
}
