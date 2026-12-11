import fixWebmDuration from 'fix-webm-duration';
import type { LocalVoiceRecordingAttachment } from 'stream-chat';
import { fromPartial } from '@total-typescript/shoehorn';
import * as transcoder from '../../transcode';
import * as wavTranscoder from '../../transcode/wav';
import {
  DEFAULT_AUDIO_TRANSCODER_CONFIG,
  MediaRecorderController,
  MediaRecordingState,
  RECORDED_MIME_TYPE_BY_BROWSER,
  RecordingAttachmentType,
} from '../MediaRecorderController';
import {
  AmplitudeRecorderState,
  DEFAULT_AMPLITUDE_RECORDER_CONFIG,
} from '../AmplitudeRecorder';
import { defaultTranslatorFunction } from '../../../../i18n';
import type { TranslationContextValue } from '../../../../context';
import * as audioSampling from '../../../Attachment/audioSampling';
import * as reactFileUtils from '../../../ReactFileUtilities/utils';
import { generateVoiceRecordingAttachment } from '../../../../mock-builders';
import { AudioContextMock, MediaRecorderMock } from '../../../../mock-builders/browser';
import { generateDataavailableEvent } from '../../../../mock-builders/browser/events/dataavailable';
import type { MediaRecorderMock as MediaRecorderMockType } from '../../../../mock-builders/browser';

const fileObjectURL = 'fileObjectURL';
const nanoidMockValue = 'randomNanoId';
const fileMock = fromPartial<File>({ name: 'fileName' });

const recordedChunkCount = 10;
const dataPoints = Array.from({ length: recordedChunkCount }, (_, i) => i);
vi.mock('nanoid', () => ({
  nanoid: () => nanoidMockValue,
}));

vi.spyOn(wavTranscoder, 'encodeToWav').mockImplementation((file) =>
  Promise.resolve(new Blob([file], { type: 'audio/wav' })),
);

const mp3EncoderMock = vi.fn((file) =>
  Promise.resolve(new Blob([file], { type: 'audio/mp3' })),
);

vi.mock('fix-webm-duration', () => ({ default: vi.fn((blob) => blob) }));

vi.spyOn(audioSampling, 'resampleWaveformData').mockReturnValue(dataPoints);

const createFileFromBlobsSpy = vi
  .spyOn(reactFileUtils, 'createFileFromBlobs')
  .mockReturnValue(fileMock);

const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
const expectRegistersError = async ({
  action,
  controller,
  errorMsg,
  notificationMsg,
}: {
  action: () => void | Promise<void>;
  controller: MediaRecorderController;
  errorMsg: string;
  notificationMsg?: string;
}) => {
  let error: Error | undefined;
  let notification: { text: string; type: string } | undefined;
  const errorSubscription = controller.error.subscribe((e) => {
    error = e;
  });
  const notificationSubscription =
    notificationMsg &&
    controller.notification.subscribe((n) => {
      notification = n;
    });
  await action();
  expect(error?.message).toBe(errorMsg);
  expect(consoleErrorSpy.mock.calls[0][0]).toBe('[MEDIA RECORDER ERROR]');
  expect(consoleErrorSpy.mock.calls[0][1].message).toBe(errorMsg);
  if (notificationMsg)
    expect(notification).toStrictEqual(
      expect.objectContaining({ text: notificationMsg, type: 'error' }),
    );
  expect(controller.mediaRecorder).toBeUndefined();

  errorSubscription.unsubscribe();
  notificationSubscription?.unsubscribe();
};

window.MediaRecorder = MediaRecorderMock as unknown as typeof MediaRecorder;

window.AudioContext = AudioContextMock as unknown as typeof AudioContext;

// eslint-disable-next-line
window.URL.createObjectURL = vi.fn(() => fileObjectURL);
// eslint-disable-next-line
window.URL.revokeObjectURL = vi.fn();

const samplingIntervals = new Set<ReturnType<typeof setInterval>>();
const nativeSetInterval = globalThis.setInterval;

const trackSamplingInterval = ((...args: Parameters<typeof setInterval>) => {
  const interval = nativeSetInterval(...args);
  samplingIntervals.add(interval);
  return interval;
}) as typeof setInterval;

const clearSamplingIntervals = () => {
  samplingIntervals.forEach((interval) => clearInterval(interval));
  samplingIntervals.clear();
};

describe('MediaRecorderController', () => {
  beforeAll(() => {
    vi.spyOn(globalThis, 'setInterval').mockImplementation(trackSamplingInterval);
  });
  beforeEach(() => {
    (navigator as any).mediaDevices = {
      getUserMedia: vi.fn().mockResolvedValue({}),
    };
  });
  afterEach(() => {
    clearSamplingIntervals();
    vi.clearAllMocks();
  });
  afterAll(() => {
    vi.mocked(globalThis.setInterval).mockRestore();
  });

  it('provides defaults on initiation (non-Safari)', () => {
    const controller = new MediaRecorderController();
    expect(controller.mediaRecorderConfig).toStrictEqual(
      expect.objectContaining({ mimeType: RECORDED_MIME_TYPE_BY_BROWSER.audio.others }),
    );
    expect(controller.transcoderConfig).toStrictEqual(
      expect.objectContaining(DEFAULT_AUDIO_TRANSCODER_CONFIG),
    );
    expect(controller.amplitudeRecorderConfig).toStrictEqual(
      expect.objectContaining(DEFAULT_AMPLITUDE_RECORDER_CONFIG),
    );
    expect(controller.t).toStrictEqual(defaultTranslatorFunction);
    expect(controller.mediaType).toStrictEqual('audio');
    expect(controller.customGenerateRecordingTitle).toBeUndefined();
  });

  it('provides defaults on initiation (Safari)', () => {
    MediaRecorder.isTypeSupported['mockReturnValueOnce'](false);
    const controller = new MediaRecorderController();
    expect(controller.mediaRecorderConfig).toStrictEqual(
      expect.objectContaining({ mimeType: RECORDED_MIME_TYPE_BY_BROWSER.audio.safari }),
    );
    expect(controller.transcoderConfig).toStrictEqual(
      expect.objectContaining(DEFAULT_AUDIO_TRANSCODER_CONFIG),
    );
    expect(controller.amplitudeRecorderConfig).toStrictEqual(
      expect.objectContaining(DEFAULT_AMPLITUDE_RECORDER_CONFIG),
    );
    expect(controller.t).toStrictEqual(defaultTranslatorFunction);
    expect(controller.mediaType).toStrictEqual('audio');
    expect(controller.customGenerateRecordingTitle).toBeUndefined();
  });

  it('overrides the defaults on initiation', () => {
    const config = {
      amplitudeRecorderConfig: {
        analyserConfig: {
          fftSize: 64,
          maxDecibels: -6,
          minDecibels: -90,
        },
        sampleCount: 50,
        samplingFrequencyMs: 30,
      },
      mediaRecorderConfig: { mimeType: 'audio/ogg' },
      transcoderConfig: {
        sampleRate: 22050,
        targetMimeType: 'audio/wav',
      },
    };
    const generateRecordingTitle = vi.fn();
    const t = vi.fn() as unknown as TranslationContextValue['t'];
    const controller = new MediaRecorderController({
      config,
      generateRecordingTitle,
      t,
    });
    expect(controller.mediaRecorderConfig).toStrictEqual(
      expect.objectContaining(config.mediaRecorderConfig),
    );
    expect(controller.transcoderConfig).toStrictEqual(
      expect.objectContaining(config.transcoderConfig),
    );
    expect(controller.amplitudeRecorderConfig).toStrictEqual(
      expect.objectContaining(config.amplitudeRecorderConfig),
    );
    expect(controller.t).toStrictEqual(t);
    expect(controller.mediaType).toStrictEqual('audio');
    expect(controller.customGenerateRecordingTitle).toStrictEqual(generateRecordingTitle);
  });

  it('overrides the defaults on initiation partially', () => {
    const generateRecordingTitle = vi.fn();
    const controller = new MediaRecorderController({ generateRecordingTitle });
    expect(controller.customGenerateRecordingTitle).toStrictEqual(generateRecordingTitle);
    expect(controller.mediaRecorderConfig).toStrictEqual(
      expect.objectContaining({ mimeType: RECORDED_MIME_TYPE_BY_BROWSER.audio.others }),
    );
    expect(controller.transcoderConfig).toStrictEqual(
      expect.objectContaining(DEFAULT_AUDIO_TRANSCODER_CONFIG),
    );
    expect(controller.amplitudeRecorderConfig).toStrictEqual(
      expect.objectContaining(DEFAULT_AMPLITUDE_RECORDER_CONFIG),
    );
    expect(controller.t).toStrictEqual(defaultTranslatorFunction);
    expect(controller.mediaType).toStrictEqual('audio');
  });

  it('generates a default recording audio title', () => {
    const controller = new MediaRecorderController();
    expect(controller.generateRecordingTitle('audio/webm')).toMatch(
      /audio_recording_.+\.webm/,
    );
  });

  it('generates a custom recording audio title', () => {
    const title = 'Test title';
    const controller = new MediaRecorderController({
      generateRecordingTitle: () => title,
    });
    expect(controller.generateRecordingTitle('audio/webm')).toBe(title);
  });

  describe('start', () => {
    it('checks device permission if unknown', async () => {
      const controller = new MediaRecorderController();
      controller.permission.state.next(undefined);
      const permissionCheckSpy = vi
        .spyOn(controller.permission, 'check')
        .mockImplementation(async () => {});
      await controller.start();
      expect(permissionCheckSpy).toHaveBeenCalledWith();
    });

    it.each([MediaRecordingState.RECORDING, MediaRecordingState.PAUSED])(
      'registers error if %s',
      async (recordingState) => {
        const controller = new MediaRecorderController();
        controller.recordingState.next(recordingState);
        await expectRegistersError({
          action: controller.start,
          controller,
          errorMsg: 'Cannot start recording. Recording already in progress',
        });
      },
    );

    describe.each([undefined, MediaRecordingState.STOPPED])(
      'recording in state %s',
      () => {
        describe.each([['denied'], ['prompt'], ['granted']])(
          'with permission "%s"',
          (permission) => {
            it('registers error on unavailable navigator.mediaDevices', async () => {
              (navigator as any).mediaDevices = undefined;
              const controller = new MediaRecorderController();
              controller.permission.state.next(permission as PermissionState);
              await expectRegistersError({
                action: controller.start,
                controller,
                errorMsg: 'Media recording is not supported',
                notificationMsg: 'Error starting recording',
              });
              expect(controller.recordingState.value).toBeUndefined();
            });

            it('registers error for video recording', async () => {
              const controller = new MediaRecorderController({
                config: { mediaRecorderConfig: { mimeType: 'video/webm' } },
              });
              controller.permission.state.next(permission as PermissionState);
              await expectRegistersError({
                action: controller.start,
                controller,
                errorMsg:
                  'Video recording is not supported. Provided MIME type: video/webm',
                notificationMsg: 'Error starting recording',
              });
              expect(controller.recordingState.value).toBeUndefined();
            });

            it('does not check device permission', async () => {
              const controller = new MediaRecorderController();
              controller.permission.state.next(permission as PermissionState);
              const permissionCheckSpy = vi
                .spyOn(controller.permission, 'check')
                .mockImplementation(async () => {});
              await controller.start();
              expect(permissionCheckSpy).not.toHaveBeenCalledWith();
            });

            it.each([['prevents accessing'], ['accesses'], ['accesses']])(
              '%s media devices',
              async () => {
                const controller = new MediaRecorderController();
                controller.permission.state.next(permission as PermissionState);
                await controller.start();
                if (permission === 'denied') {
                  expect(
                    window.navigator.mediaDevices.getUserMedia,
                  ).not.toHaveBeenCalled();
                  expect(controller.recordingState.value).toBeUndefined();
                } else {
                  expect(window.navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(
                    expect.objectContaining({ audio: true }),
                  );
                  expect(controller.recordingState.value).toBe(
                    MediaRecordingState.RECORDING,
                  );
                }
              },
            );

            it.each([['does not initiate'], ['initiates'], ['initiates']])(
              '%s amplitude recording for audio recording',
              async () => {
                const controller = new MediaRecorderController();
                controller.permission.state.next(permission as PermissionState);
                await controller.start();
                if (permission === 'denied') {
                  expect(controller.amplitudeRecorder).toBeUndefined();
                } else {
                  expect(controller.amplitudeRecorder.state.value).toBe(
                    AmplitudeRecorderState.RECORDING,
                  );
                }
              },
            );
            it('starts MediaRecorder', async () => {
              const controller = new MediaRecorderController();
              await controller.start();
              expect(controller.mediaRecorder.start).toHaveBeenCalledWith();
            });

            it('handles runtime error', async () => {
              const controller = new MediaRecorderController();
              const errorMsg = 'User media error';
              window.navigator.mediaDevices.getUserMedia['mockRejectedValueOnce'](
                new Error(errorMsg),
              );
              await expectRegistersError({
                action: controller.start,
                controller,
                errorMsg,
                notificationMsg: 'Error starting recording',
              });
              expect(controller.recordingState.value).toBeUndefined();
            });
          },
        );
      },
    );
  });

  describe('pause', () => {
    it('pauses recording', async () => {
      const controller = new MediaRecorderController();
      expect(controller.recordedChunkDurations).toHaveLength(0);
      await controller.start();
      controller.pause();
      expect(controller.startTime).toBeUndefined();
      expect(controller.recordingState.value).toBe(MediaRecordingState.PAUSED);
      expect(controller.mediaRecorder.pause).toHaveBeenCalledWith();
      expect(controller.amplitudeRecorder.state.value).toBe(
        AmplitudeRecorderState.STOPPED,
      );
      controller.resume();
      controller.pause();
      expect(controller.recordedChunkDurations).toHaveLength(2);
    });

    it.each<MediaRecordingState | undefined>([
      MediaRecordingState.PAUSED,
      MediaRecordingState.STOPPED,
      undefined,
    ])('does nothing if recording state is %s', (recordingState) => {
      const controller = new MediaRecorderController();
      controller.recordingState.next(recordingState);
      controller.pause();
      expect(controller.recordedChunkDurations).toHaveLength(0);
      expect(controller.recordingState.value).toBe(recordingState);
    });

    // Regression: on iOS Safari, stop followed by an immediate pause leaves the native recorder
    // 'inactive' while recordingState can still read RECORDING, and pause() then throws
    // InvalidStateError.
    it('does not pause the native recorder when its state is inactive', async () => {
      const controller = new MediaRecorderController();
      await controller.start();
      const recorder = controller.mediaRecorder as unknown as MediaRecorderMockType;
      // The native recorder went inactive (e.g. native stop() or an interruption) while
      // recordingState did not change.
      recorder.state = 'inactive';
      recorder.pause.mockImplementation(() => {
        if (recorder.state === 'inactive') {
          throw new DOMException(
            "The MediaRecorder's state cannot be inactive",
            'InvalidStateError',
          );
        }
        recorder.state = 'paused';
      });

      expect(() => controller.pause()).not.toThrow();
      expect(recorder.pause).not.toHaveBeenCalled();
    });
  });

  describe('resume', () => {
    it('resumes paused recording', async () => {
      const controller = new MediaRecorderController();
      await controller.start();
      controller.pause();
      controller.resume();
      expect(controller.startTime).toBeDefined();
      expect(controller.mediaRecorder.resume).toHaveBeenCalledWith();
      expect(controller.amplitudeRecorder.state.value).toBe(
        AmplitudeRecorderState.RECORDING,
      );
      expect(controller.recordingState.value).toBe(MediaRecordingState.RECORDING);
    });

    it.each<MediaRecordingState | undefined>([
      MediaRecordingState.RECORDING,
      MediaRecordingState.STOPPED,
      undefined,
    ])('does nothing if recording state is %s', (recordingState) => {
      const controller = new MediaRecorderController();
      controller.recordingState.next(recordingState);
      controller.resume();
      expect(controller.recordedChunkDurations).toHaveLength(0);
      expect(controller.recordingState.value).toBe(recordingState);
    });

    // Like pause(): resume() throws InvalidStateError unless the native recorder is 'paused'.
    it('does not resume the native recorder when its state is inactive', async () => {
      const controller = new MediaRecorderController();
      await controller.start();
      controller.pause();
      const recorder = controller.mediaRecorder as unknown as MediaRecorderMockType;
      recorder.state = 'inactive';
      recorder.resume.mockImplementation(() => {
        if (recorder.state !== 'paused') {
          throw new DOMException(
            "The MediaRecorder's state cannot be inactive",
            'InvalidStateError',
          );
        }
        recorder.state = 'recording';
      });

      expect(() => controller.resume()).not.toThrow();
      expect(recorder.resume).not.toHaveBeenCalled();
    });
  });

  describe('stop', () => {
    it('returns existing recording when mediaRecorder is inactive', async () => {
      const controller = new MediaRecorderController();
      const existingRecording =
        generateVoiceRecordingAttachment() as LocalVoiceRecordingAttachment;
      controller.recording.next(existingRecording);
      // stop() returns the existing recording only when mediaRecorder.state is 'inactive'.
      await controller.start();
      (controller.mediaRecorder as unknown as MediaRecorderMockType).state = 'inactive';
      expect(await controller.stop()).toStrictEqual(
        expect.objectContaining(existingRecording),
      );
    });

    it.each<MediaRecordingState | undefined>([MediaRecordingState.STOPPED, undefined])(
      'does nothing if recording state is %s',
      async (recordingState) => {
        const controller = new MediaRecorderController();
        controller.recordingState.next(recordingState);
        expect(await controller.stop()).toBeUndefined();
        expect(controller.recordingState.value).toBe(recordingState);
      },
    );

    it.each([MediaRecordingState.RECORDING, MediaRecordingState.PAUSED])(
      'stops recording if recording state is %s',
      async (recordingState) => {
        const controller = new MediaRecorderController();
        await controller.start();
        (controller.mediaRecorder as unknown as MediaRecorderMockType).state =
          MediaRecordingState.RECORDING;
        if (recordingState === MediaRecordingState.PAUSED) {
          controller.pause();
          (controller.mediaRecorder as unknown as MediaRecorderMockType).state =
            MediaRecordingState.PAUSED;
        }
        const voiceRecording =
          generateVoiceRecordingAttachment() as LocalVoiceRecordingAttachment;
        setTimeout(() => {
          controller.signalRecordingReady?.(voiceRecording);
        }, 0);
        const stopResult = await controller.stop();
        expect(stopResult).toStrictEqual(expect.objectContaining(voiceRecording));
        expect(controller.startTime).toBeUndefined();
        expect(controller.mediaRecorder.stop).toHaveBeenCalledWith();
        expect(controller.amplitudeRecorder.state.value).toBe(
          AmplitudeRecorderState.STOPPED,
        );
        expect(controller.recordingState.value).toBe(MediaRecordingState.STOPPED);
      },
    );
  });

  describe('releaseMicrophone, cleanUp and handOverRecording', () => {
    // A started controller with a live microphone stream and a finished recording.
    const setUpStoppedController = async () => {
      const controller = new MediaRecorderController();
      await controller.start();
      const track = { stop: vi.fn() };
      const stream = { active: true, getTracks: () => [track], removeTrack: vi.fn() };
      const mediaRecorder =
        controller.mediaRecorder as unknown as MediaRecorderMockType & {
          stream: typeof stream;
        };
      mediaRecorder.stream = stream;
      mediaRecorder.stop();
      const recording =
        generateVoiceRecordingAttachment() as LocalVoiceRecordingAttachment;
      controller.recording.next(recording);
      controller.recordingState.next(MediaRecordingState.STOPPED);
      controller.recordingUri = 'recording-uri';
      return { controller, mediaRecorder, recording, track };
    };

    it('releaseMicrophone stops the microphone and keeps the recording', async () => {
      const { controller, mediaRecorder, recording, track } =
        await setUpStoppedController();
      controller.releaseMicrophone();
      expect(track.stop).toHaveBeenCalledWith();
      expect(controller.amplitudeRecorder?.state.value).toBe(
        AmplitudeRecorderState.CLOSED,
      );
      expect(mediaRecorder.removeEventListener).toHaveBeenCalledWith(
        'dataavailable',
        controller.handleDataavailableEvent,
      );
      expect(controller.recording.value).toBe(recording);
      expect(controller.recordingState.value).toBe(MediaRecordingState.STOPPED);
      expect(window.URL.revokeObjectURL).not.toHaveBeenCalled();
    });

    it('keeps the recording for stop() after releaseMicrophone', async () => {
      const { controller, recording } = await setUpStoppedController();
      controller.releaseMicrophone();
      expect(await controller.stop()).toBe(recording);
    });

    it('cleanUp stops the microphone and drops the recording', async () => {
      const { controller, track } = await setUpStoppedController();
      controller.cleanUp();
      expect(track.stop).toHaveBeenCalledWith();
      expect(controller.amplitudeRecorder?.state.value).toBe(
        AmplitudeRecorderState.CLOSED,
      );
      expect(controller.recording.value).toBeUndefined();
      expect(controller.recordingState.value).toBeUndefined();
      expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('recording-uri');
    });

    it('renewRecordingUri gives the recording a new object URL from its file', async () => {
      const { controller, recording } = await setUpStoppedController();
      const file = new File(['audio'], 'recording.aac', { type: 'audio/aac' });
      controller.recording.next({
        ...recording,
        localMetadata: { ...recording.localMetadata, file },
      });
      vi.mocked(window.URL.createObjectURL).mockReturnValueOnce('renewed-uri');
      controller.renewRecordingUri();
      expect(window.URL.createObjectURL).toHaveBeenCalledWith(file);
      expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('recording-uri');
      expect(controller.recordingUri).toBe('renewed-uri');
      expect(controller.recording.value).toMatchObject({
        asset_url: 'renewed-uri',
        localMetadata: { file, previewUri: 'renewed-uri' },
      });
    });

    it('renewRecordingUri leaves the URL alone without a recording', async () => {
      const { controller } = await setUpStoppedController();
      controller.recording.next(undefined);
      const createCalls = vi.mocked(window.URL.createObjectURL).mock.calls.length;
      controller.renewRecordingUri();
      expect(window.URL.createObjectURL).toHaveBeenCalledTimes(createCalls);
      expect(window.URL.revokeObjectURL).not.toHaveBeenCalled();
      expect(controller.recordingUri).toBe('recording-uri');
    });

    it('renewRecordingUri leaves the URL alone when the recording has no file', async () => {
      const { controller, recording } = await setUpStoppedController();
      const recordingWithoutFile = {
        ...recording,
        localMetadata: { ...recording.localMetadata, file: undefined },
      } as unknown as typeof recording;
      controller.recording.next(recordingWithoutFile);
      const createCalls = vi.mocked(window.URL.createObjectURL).mock.calls.length;
      controller.renewRecordingUri();
      expect(window.URL.createObjectURL).toHaveBeenCalledTimes(createCalls);
      expect(window.URL.revokeObjectURL).not.toHaveBeenCalled();
      expect(controller.recordingUri).toBe('recording-uri');
      expect(controller.recording.value).toBe(recordingWithoutFile);
    });

    it('handOverRecording stops the microphone and drops the recording but keeps its object URL', async () => {
      const { controller, track } = await setUpStoppedController();
      controller.handOverRecording();
      expect(track.stop).toHaveBeenCalledWith();
      expect(controller.recording.value).toBeUndefined();
      expect(controller.recordingState.value).toBeUndefined();
      expect(controller.recordingUri).toBeUndefined();
      // Neither now nor when the recorder is cleaned up later, e.g. on unmount.
      controller.cleanUp();
      expect(window.URL.revokeObjectURL).not.toHaveBeenCalled();
    });
  });

  describe('handleDataavailable event handler', () => {
    it('does nothing if event does not contain data', () => {
      const controller = new MediaRecorderController();
      controller.handleDataavailableEvent(
        fromPartial<BlobEvent>(
          generateDataavailableEvent({
            dataOverrides: { data: new Blob([], { type: 'audio/webm' }) },
          }),
        ),
      );
      expect(controller.recording.value).toBeUndefined();
    });

    it('handles error', () => {
      const errorMsg = 'Error making voice recording';
      const controller = new MediaRecorderController();
      const makeVoiceRecordingSpy = vi
        .spyOn(controller, 'makeVoiceRecording')
        .mockRejectedValue(new Error(errorMsg));
      expectRegistersError({
        action: () =>
          controller.handleDataavailableEvent(
            fromPartial<BlobEvent>(generateDataavailableEvent()),
          ),
        controller,
        errorMsg,
        notificationMsg: 'An error has occurred during the recording processing',
      });
      makeVoiceRecordingSpy.mockRestore();
    });

    it('does not emit recording if generation was unsuccessful', async () => {
      const controller = new MediaRecorderController();
      const makeVoiceRecordingSpy = vi
        .spyOn(controller, 'makeVoiceRecording')
        .mockResolvedValue(undefined);
      await controller.handleDataavailableEvent(
        fromPartial<BlobEvent>(generateDataavailableEvent()),
      );
      expect(controller.recording.value).toBeUndefined();
      makeVoiceRecordingSpy.mockRestore();
    });

    it('emits recording if generation was successful', async () => {
      const controller = new MediaRecorderController();
      const voiceRecording =
        generateVoiceRecordingAttachment() as LocalVoiceRecordingAttachment;
      const makeVoiceRecordingSpy = vi
        .spyOn(controller, 'makeVoiceRecording')
        .mockResolvedValue(voiceRecording);
      await controller.handleDataavailableEvent(
        fromPartial<BlobEvent>(generateDataavailableEvent()),
      );
      expect(controller.recording.value).toStrictEqual(
        expect.objectContaining(voiceRecording),
      );
      makeVoiceRecordingSpy.mockRestore();
    });
  });

  describe('makeVoiceRecording', () => {
    it('does not generate recording if no data was recorded', async () => {
      const controller = new MediaRecorderController();
      const recording = await controller.makeVoiceRecording();
      expect(recording).toBeUndefined();
    });

    it('revokes URI of the previous recording', async () => {
      const recordingUri = 'recordingUri';
      const controller = new MediaRecorderController();
      controller.recordingUri = recordingUri;
      await controller.makeVoiceRecording();
      expect(window.URL.revokeObjectURL).toHaveBeenCalledWith(recordingUri);
    });

    it.each([
      ['does not add', 'audio/mp4'],
      ['adds', 'audio/webm'],
      ['does not add', 'audio/ogg'],
    ])('%s recording duration to %s recording', async (_, mimeType) => {
      const controller = new MediaRecorderController({
        config: { mediaRecorderConfig: { mimeType } },
      });
      controller.recordedData.push(new Blob(['1'], { type: mimeType }));
      await controller.makeVoiceRecording();
      if (mimeType === 'audio/webm') {
        expect(fixWebmDuration).toHaveBeenCalledTimes(1);
      } else {
        expect(fixWebmDuration).not.toHaveBeenCalled();
      }
    });

    it.each([
      ['does not transcode', 'audio/mp4'],
      ['transcodes', 'audio/webm'],
      ['transcodes', 'audio/ogg'],
    ])('%s recording of MIME type %s', async (_, mimeType) => {
      const transcodeSpy = vi
        .spyOn(transcoder, 'transcode')
        .mockImplementation((opts) =>
          Promise.resolve(new Blob([opts.blob], { type: 'audio/wav' })),
        );

      const controller = new MediaRecorderController({
        config: { mediaRecorderConfig: { mimeType } },
      });
      controller.recordedData.push(new Blob(['1'], { type: mimeType }));
      await controller.makeVoiceRecording();
      if (mimeType === 'audio/mp4') {
        expect(transcodeSpy).not.toHaveBeenCalled();
      } else {
        expect(transcodeSpy).toHaveBeenCalledTimes(1);
      }
      transcodeSpy.mockRestore();
    });

    it.each([
      ['audio/mp4', 'audio/mp4'],
      ['audio/wav', 'audio/webm'],
      ['audio/wav', 'audio/ogg'],
    ])(
      'generates recording of MIME type %s for original recording of MIME type %s',
      async (targetMimeType, recordedMimeType) => {
        const controller = new MediaRecorderController({
          config: { mediaRecorderConfig: { mimeType: recordedMimeType } },
        });

        controller.recordedData = [
          new Blob([new Uint8Array(dataPoints)], { type: recordedMimeType }),
        ];
        controller.recordedChunkDurations = dataPoints.map((n) => n * 1000);
        const recordedFile = new File(controller.recordedData, fileMock.name);
        createFileFromBlobsSpy.mockReturnValue(recordedFile);

        const recording = await controller.makeVoiceRecording();

        expect(recording).toStrictEqual(
          expect.objectContaining({
            asset_url: fileObjectURL,
            // duration, file_size, mime_type and waveform_data live under `custom`.
            custom: {
              duration: dataPoints.reduce((acc, n) => acc + n),
              file_size: recordedChunkCount,
              mime_type: targetMimeType,
              waveform_data: dataPoints,
            },
            localMetadata: {
              file: recordedFile,
              id: nanoidMockValue,
              previewUri: fileObjectURL,
              uploadState: 'pending',
            },
            title: recordedFile.name,
            type: RecordingAttachmentType.VOICE_RECORDING,
          }),
        );
        createFileFromBlobsSpy.mockReturnValue(fileMock);
      },
    );

    it.each([
      ['audio/mp3', 'audio/webm'],
      ['audio/mp3', 'audio/ogg'],
    ])(
      'executes the custom MP3 encoder for MIME type %s',
      async (targetMimeType, recordedMimeType) => {
        const controller = new MediaRecorderController({
          config: {
            mediaRecorderConfig: { mimeType: recordedMimeType },
            transcoderConfig: { encoder: mp3EncoderMock },
          },
        });

        controller.recordedData = [
          new Blob([new Uint8Array(dataPoints)], { type: recordedMimeType }),
        ];
        controller.recordedChunkDurations = dataPoints.map((n) => n * 1000);
        const recordedFile = new File(controller.recordedData, fileMock.name);
        createFileFromBlobsSpy.mockReturnValue(recordedFile);

        const recording = await controller.makeVoiceRecording();

        expect(mp3EncoderMock).toHaveBeenCalledWith(
          recordedFile,
          DEFAULT_AUDIO_TRANSCODER_CONFIG.sampleRate,
        );
        expect(recording).toStrictEqual(
          expect.objectContaining({
            asset_url: fileObjectURL,
            // duration, file_size, mime_type and waveform_data live under `custom`.
            custom: {
              duration: dataPoints.reduce((acc, n) => acc + n),
              file_size: recordedChunkCount,
              mime_type: targetMimeType,
              waveform_data: dataPoints,
            },
            localMetadata: {
              file: recordedFile,
              id: nanoidMockValue,
              previewUri: fileObjectURL,
              uploadState: 'pending',
            },
            title: recordedFile.name,
            type: RecordingAttachmentType.VOICE_RECORDING,
          }),
        );
        createFileFromBlobsSpy.mockReturnValue(fileMock);
      },
    );

    it('does not executed custom encoder for MIME type audio/mp4', async () => {
      const targetMimeType = 'audio/mp4';
      const recordedMimeType = 'audio/mp4';
      const controller = new MediaRecorderController({
        config: {
          mediaRecorderConfig: { mimeType: recordedMimeType },
          transcoderConfig: { encoder: mp3EncoderMock },
        },
      });

      controller.recordedData = [
        new Blob([new Uint8Array(dataPoints)], { type: recordedMimeType }),
      ];
      controller.recordedChunkDurations = dataPoints.map((n) => n * 1000);
      const recordedFile = new File(controller.recordedData, fileMock.name);
      createFileFromBlobsSpy.mockReturnValue(recordedFile);

      const recording = await controller.makeVoiceRecording();

      expect(mp3EncoderMock).not.toHaveBeenCalled();
      expect(recording).toStrictEqual(
        expect.objectContaining({
          asset_url: fileObjectURL,
          // duration, file_size, mime_type and waveform_data live under `custom`.
          custom: {
            duration: dataPoints.reduce((acc, n) => acc + n),
            file_size: recordedChunkCount,
            mime_type: targetMimeType,
            waveform_data: dataPoints,
          },
          localMetadata: {
            file: recordedFile,
            id: nanoidMockValue,
            previewUri: fileObjectURL,
            uploadState: 'pending',
          },
          title: recordedFile.name,
          type: RecordingAttachmentType.VOICE_RECORDING,
        }),
      );
      createFileFromBlobsSpy.mockReturnValue(fileMock);
    });
  });
});
