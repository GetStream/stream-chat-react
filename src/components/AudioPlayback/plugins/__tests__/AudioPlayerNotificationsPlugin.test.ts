import { fromPartial } from '@total-typescript/shoehorn';
import type { StreamTFunction } from '../../../../i18n/types';

import { audioPlayerNotificationsPluginFactory } from '../AudioPlayerNotificationsPlugin';
import { mockT } from '../../../../mock-builders/translator';

describe('audioPlayerNotificationsPluginFactory', () => {
  const t: StreamTFunction = mockT as StreamTFunction;

  const makeNotifier = () => {
    const addNotification = vi.fn();
    return {
      addNotification,
    };
  };

  it('reports mapped error messages for known errCodes', () => {
    const { addNotification } = makeNotifier();
    const plugin = audioPlayerNotificationsPluginFactory({
      addNotification,
      t,
    });

    plugin.onError?.({ errCode: 'failed-to-start', player: fromPartial({}) });

    expect(addNotification).toHaveBeenCalledTimes(1);
    let call = addNotification.mock.calls[0][0];
    expect(call.message).toBe('Failed to play the recording');
    expect(call.type).toBe('browser:audio:playback:error');
    expect(call.emitter).toBe('AudioPlayer');
    expect(call.severity).toBe('error');
    expect(call.context).toEqual({ errCode: 'failed-to-start' });

    plugin.onError?.({ errCode: 'not-playable', player: fromPartial({}) });
    call = addNotification.mock.calls[1][0];
    expect(call.message).toBe(
      'Recording format is not supported and cannot be reproduced',
    );

    plugin.onError?.({ errCode: 'seek-not-supported', player: fromPartial({}) });
    call = addNotification.mock.calls[2][0];
    expect(call.message).toBe('Cannot seek in the recording');
  });

  it('keeps the browser error as the original error of a coded failure', () => {
    const { addNotification } = makeNotifier();
    const plugin = audioPlayerNotificationsPluginFactory({
      addNotification,
      t,
    });
    const browserError = new Error('NotAllowedError');

    plugin.onError?.({
      errCode: 'failed-to-start',
      error: browserError,
      player: fromPartial({}),
    });

    const call = addNotification.mock.calls[0][0];
    expect(call.message).toBe('Failed to play the recording');
    expect(call.error).toBe(browserError);
  });

  it('reports the generic message and keeps the browser error if no errCode', () => {
    const { addNotification } = makeNotifier();
    const plugin = audioPlayerNotificationsPluginFactory({
      addNotification,
      t,
    });
    const browserError = new Error('X-Error');

    plugin.onError?.({ error: browserError, player: fromPartial({}) });

    const call = addNotification.mock.calls[0][0];
    expect(call.message).toBe('Error reproducing the recording');
    expect(call.error).toBe(browserError);
  });

  it('falls back to generic message if no errCode and no Error', () => {
    const { addNotification } = makeNotifier();
    const plugin = audioPlayerNotificationsPluginFactory({
      addNotification,
      t,
    });

    plugin.onError?.({ player: fromPartial({}) });

    const call = addNotification.mock.calls[0][0];
    expect(call.message).toBe('Error reproducing the recording');
  });

  it('debounces seek-not-supported notifications', () => {
    const { addNotification } = makeNotifier();
    const plugin = audioPlayerNotificationsPluginFactory({
      addNotification,
      t,
    });
    const dateNowSpy = vi.spyOn(Date, 'now');

    dateNowSpy
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1200)
      .mockReturnValueOnce(1800)
      .mockReturnValueOnce(2201);

    plugin.onError?.({ errCode: 'seek-not-supported', player: fromPartial({}) });
    plugin.onError?.({ errCode: 'seek-not-supported', player: fromPartial({}) });
    plugin.onError?.({ errCode: 'seek-not-supported', player: fromPartial({}) });
    plugin.onError?.({ errCode: 'seek-not-supported', player: fromPartial({}) });

    expect(addNotification).toHaveBeenCalledTimes(2);
    expect(addNotification.mock.calls[0][0].message).toBe('Cannot seek in the recording');
    expect(addNotification.mock.calls[1][0].message).toBe('Cannot seek in the recording');

    dateNowSpy.mockRestore();
  });
});
