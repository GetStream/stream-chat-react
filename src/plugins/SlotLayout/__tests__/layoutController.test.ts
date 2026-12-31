import { LayoutController } from '../layoutController/LayoutController';
import {
  restoreLayoutControllerState,
  serializeLayoutControllerState,
} from '../layoutController/serialization';

import type { Channel as StreamChannel } from 'stream-chat';
import type {
  ChatViewLayoutSnapshot,
  LayoutSlotBinding,
  SerializedLayoutSlotBinding,
} from '../layoutController/layoutControllerTypes';

// `openInLayout` takes an explicit `{ targetSlot }`: an occupied target is replaced and an unknown
// one is rejected. Kind-based default slot resolution lives in the navigation layer
// (`resolveDefaultTargetSlot`, covered by ChatViewNavigation.test.tsx). Runtime slot state is
// stored per view under `layouts[activeView]`; tests read it through `viewState`.

const makeChannel = (cid: string) => ({ cid }) as unknown as StreamChannel;
const makeBinding = (kind: string, source: unknown, key?: string) => ({
  key,
  payload: { key, kind, source },
});

const viewState = (controller: LayoutController) => {
  const state = controller.state.getLatestValue();
  return state.layouts![state.activeView]!;
};

describe('layoutController', () => {
  it('returns opened, replaced, and rejected outcomes from openInLayout()', () => {
    const controller = new LayoutController({
      initialState: {
        availableSlots: ['slot1'],
      },
    });

    const firstOpen = controller.openInLayout(
      makeBinding('channel', makeChannel('messaging:one'), 'messaging:one'),
      { targetSlot: 'slot1' },
    );
    const secondOpen = controller.openInLayout(
      makeBinding('channel', makeChannel('messaging:two'), 'messaging:two'),
      { targetSlot: 'slot1' },
    );
    controller.release('slot1');
    const rejectedOpen = controller.openInLayout(
      makeBinding('channel', makeChannel('messaging:three'), 'messaging:three'),
      { targetSlot: 'missing' },
    );

    expect(firstOpen).toMatchObject({ slot: 'slot1', status: 'opened' });
    expect(secondOpen).toMatchObject({ slot: 'slot1', status: 'replaced' });
    expect(rejectedOpen).toMatchObject({
      reason: 'no-available-slot',
      status: 'rejected',
    });
  });

  it('tracks occupiedAt when slot becomes occupied and clears it on release()', () => {
    const controller = new LayoutController({
      initialState: {
        availableSlots: ['slot1'],
      },
    });

    controller.openInLayout(
      makeBinding('channel', makeChannel('messaging:one'), 'messaging:one'),
      { targetSlot: 'slot1' },
    );
    const occupiedAt = viewState(controller).slotMeta.slot1?.occupiedAt;
    controller.release('slot1');

    expect(typeof occupiedAt).toBe('number');
    expect(viewState(controller).slotMeta.slot1).toBeUndefined();
    expect(viewState(controller).slotBindings.slot1).toBeUndefined();
  });

  it('supports duplicateEntityPolicy reject and move', () => {
    const rejectController = new LayoutController({
      duplicateEntityPolicy: 'reject',
      initialState: { availableSlots: ['slot1', 'slot2'] },
    });
    const duplicateChannel = makeChannel('messaging:duplicate');

    rejectController.openInLayout(
      makeBinding('channel', duplicateChannel, duplicateChannel.cid),
      {
        targetSlot: 'slot1',
      },
    );
    const rejectResult = rejectController.openInLayout(
      makeBinding('channel', duplicateChannel, duplicateChannel.cid),
      {
        targetSlot: 'slot2',
      },
    );

    expect(rejectResult).toMatchObject({
      reason: 'duplicate-binding',
      status: 'rejected',
    });

    const moveController = new LayoutController({
      duplicateEntityPolicy: 'move',
      initialState: { availableSlots: ['slot1', 'slot2'] },
    });

    moveController.openInLayout(
      makeBinding('channel', makeChannel('messaging:one'), 'messaging:one'),
      {
        targetSlot: 'slot1',
      },
    );
    moveController.openInLayout(
      makeBinding('channel', makeChannel('messaging:two'), 'messaging:two'),
      {
        targetSlot: 'slot2',
      },
    );
    moveController.openInLayout(
      makeBinding('channel', makeChannel('messaging:one'), 'messaging:one'),
      {
        targetSlot: 'slot2',
      },
    );

    const movedState = viewState(moveController);
    expect(movedState.slotBindings.slot1).toBeUndefined();
    expect((movedState.slotBindings.slot2?.payload as { kind: string }).kind).toBe(
      'channel',
    );
    expect(
      (
        (movedState.slotBindings.slot2?.payload as { source: StreamChannel })
          .source as StreamChannel
      ).cid,
    ).toBe('messaging:one');
  });

  it('reopens a binding in the slot that holds it under duplicateEntityPolicy reject', () => {
    const controller = new LayoutController({
      duplicateEntityPolicy: 'reject',
      initialState: { availableSlots: ['slot1', 'slot2'] },
    });
    const channel = makeChannel('messaging:one');
    const reopened = makeBinding('channel', channel, channel.cid);
    controller.openInLayout(makeBinding('channel', channel, channel.cid), {
      targetSlot: 'slot1',
    });

    expect(controller.openInLayout(reopened, { targetSlot: 'slot1' }).status).toBe(
      'replaced',
    );
    expect(viewState(controller).slotBindings.slot1).toBe(reopened);
  });

  it('getDuplicatePolicy reads the policy of a view without changing the layout', () => {
    const channel = makeChannel('messaging:one');
    const binding = makeBinding('channel', channel, channel.cid);
    const controller = new LayoutController({
      duplicateEntityPolicy: 'reject',
      initialState: { availableSlots: ['slot1', 'slot2'] },
    });
    controller.openInLayout(binding, { targetSlot: 'slot1' });
    controller.setActiveView('threads');
    const before = controller.state.getLatestValue();

    expect(
      controller.getDuplicatePolicy(binding, { targetSlot: 'slot2', view: 'channels' }),
    ).toBe('reject');
    expect(
      controller.getDuplicatePolicy(binding, { targetSlot: 'slot1', view: 'channels' }),
    ).toBeUndefined();
    expect(
      controller.getDuplicatePolicy(binding, { targetSlot: 'slot2', view: 'threads' }),
    ).toBeUndefined();
    expect(controller.state.getLatestValue()).toBe(before);
  });

  it('openInLayout ignores the policy it is given when nothing is a duplicate', () => {
    const controller = new LayoutController({
      initialState: { availableSlots: ['slot1', 'slot2'] },
    });
    const binding = makeBinding('channel', makeChannel('messaging:one'), 'messaging:one');

    expect(
      controller.openInLayout(binding, {
        duplicateEntityPolicy: 'reject',
        targetSlot: 'slot1',
      }).status,
    ).toBe('opened');
  });

  it('openInLayout applies the policy it is given', () => {
    const channel = makeChannel('messaging:one');
    const binding = makeBinding('channel', channel, channel.cid);
    const resolveDuplicateEntity = vi.fn(() => 'reject' as const);
    const controller = new LayoutController({
      initialState: { availableSlots: ['slot1', 'slot2'] },
      resolveDuplicateEntity,
    });
    controller.openInLayout(binding, { targetSlot: 'slot1' });
    controller.openInLayout(binding, {
      duplicateEntityPolicy: 'move',
      targetSlot: 'slot2',
    });

    expect(resolveDuplicateEntity).not.toHaveBeenCalled();
    expect(viewState(controller).slotBindings.slot1).toBeUndefined();
    expect(viewState(controller).slotBindings.slot2).toBe(binding);
  });

  it('openView updates activeView', () => {
    const controller = new LayoutController({
      initialState: {
        activeView: 'channels',
        availableSlots: ['slot1', 'slot2'],
      },
    });

    controller.openView('threads');
    expect(controller.state.getLatestValue()).toMatchObject({
      activeView: 'threads',
    });

    controller.openView('channels', { slot: 'slot2' });
    expect(controller.state.getLatestValue()).toMatchObject({
      activeView: 'channels',
    });
  });

  it('serializes and restores hidden slots and serializable bindings', () => {
    const sourceController = new LayoutController({
      initialState: {
        availableSlots: ['slot1', 'slot2'],
        hiddenSlots: { slot1: true },
        slotBindings: {
          slot1: makeBinding('channelList', { view: 'threads' }, 'channel-list'),
          slot2: makeBinding('channel', makeChannel('messaging:one'), 'channel-1'),
        },
        slotHistory: {
          slot2: [
            makeBinding('searchResults', { query: 'abc' }, 'search:abc'),
            makeBinding('channel', makeChannel('messaging:fallback'), 'channel-fallback'),
          ],
        },
      },
    });

    const snapshot = serializeLayoutControllerState(sourceController);
    const snapshotView = snapshot.layouts.channels!;
    expect((snapshotView.slotBindings.slot1?.payload as { kind: string }).kind).toBe(
      'channelList',
    );
    expect((snapshotView.slotBindings.slot2?.payload as { kind: string }).kind).toBe(
      'channel',
    );
    expect(
      snapshotView.slotHistory.slot2?.map(
        (entry) => (entry.payload as { kind: string }).kind,
      ),
    ).toEqual(['searchResults', 'channel']);

    const restoreController = new LayoutController({
      initialState: { availableSlots: ['slot1', 'slot2'] },
    });
    restoreLayoutControllerState(restoreController, snapshot);

    expect(viewState(restoreController)).toMatchObject({
      hiddenSlots: { slot1: true },
      slotBindings: {
        slot1: makeBinding('channelList', { view: 'threads' }, 'channel-list'),
        slot2: makeBinding('channel', makeChannel('messaging:one'), 'channel-1'),
      },
      slotHistory: {
        slot2: [
          makeBinding('searchResults', { query: 'abc' }, 'search:abc'),
          makeBinding('channel', makeChannel('messaging:fallback'), 'channel-fallback'),
        ],
      },
    });
  });

  it('goBack and goForward navigate independently per slot', () => {
    const controller = new LayoutController({
      initialState: {
        availableSlots: ['slot1'],
      },
    });
    const first = makeBinding(
      'channel',
      makeChannel('messaging:first'),
      'messaging:first',
    );
    const second = makeBinding(
      'channel',
      makeChannel('messaging:second'),
      'messaging:second',
    );

    controller.openInLayout(first, { targetSlot: 'slot1' });
    controller.openInLayout(second, { targetSlot: 'slot1' });
    controller.goBack('slot1');

    expect(viewState(controller).slotBindings.slot1).toEqual(first);
    expect(viewState(controller).slotForwardHistory?.slot1).toEqual([second]);

    controller.goForward('slot1');
    expect(viewState(controller).slotBindings.slot1).toEqual(second);
  });

  it('does not duplicate history when replacing slot and top history already equals current', () => {
    const currentBinding = makeBinding(
      'channel',
      makeChannel('messaging:current'),
      'messaging:current',
    );

    const controller = new LayoutController({
      initialState: {
        availableSlots: ['slot1'],
        slotBindings: {
          slot1: currentBinding,
        },
        slotHistory: {
          slot1: [currentBinding],
        },
      },
    });

    controller.openInLayout(
      makeBinding('channel', makeChannel('messaging:next'), 'messaging:next'),
      { targetSlot: 'slot1' },
    );

    expect(viewState(controller).slotHistory?.slot1).toEqual([currentBinding]);
  });

  it('clears forward history on write after going back', () => {
    const controller = new LayoutController({
      initialState: {
        availableSlots: ['slot1'],
      },
    });
    const first = makeBinding(
      'channel',
      makeChannel('messaging:first'),
      'messaging:first',
    );
    const second = makeBinding(
      'channel',
      makeChannel('messaging:second'),
      'messaging:second',
    );
    const third = makeBinding(
      'channel',
      makeChannel('messaging:third'),
      'messaging:third',
    );

    controller.openInLayout(first, { targetSlot: 'slot1' });
    controller.openInLayout(second, { targetSlot: 'slot1' });
    controller.goBack('slot1');
    controller.openInLayout(third, { targetSlot: 'slot1' });

    expect(viewState(controller).slotForwardHistory?.slot1).toBeUndefined();
  });
});

describe('layoutController slot history limit', () => {
  const channelBinding = (index: number) =>
    makeBinding('channel', makeChannel(`messaging:${index}`), `messaging:${index}`);
  const channelBindings = (from: number, count: number) =>
    Array.from({ length: count }, (_, offset) => channelBinding(from + offset));
  const channelKeys = (from: number, count: number) =>
    Array.from({ length: count }, (_, offset) => `messaging:${from + offset}`);
  const keysOf = (bindings?: Array<LayoutSlotBinding | SerializedLayoutSlotBinding>) =>
    bindings?.map((binding) => binding.key);

  const savedBinding = (key: string): SerializedLayoutSlotBinding => ({
    key,
    payload: { cid: key },
  });
  const snapshotWithHistory = (
    historyCount: number,
    forwardHistoryCount: number,
  ): ChatViewLayoutSnapshot => ({
    activeView: 'channels',
    layouts: {
      channels: {
        availableSlots: ['slot1'],
        hiddenSlots: {},
        slotBindings: { slot1: savedBinding('messaging:current') },
        slotForwardHistory: {
          slot1: channelKeys(1000, forwardHistoryCount).map(savedBinding),
        },
        slotHistory: { slot1: channelKeys(0, historyCount).map(savedBinding) },
        slotMeta: {},
      },
    },
  });

  const createController = () =>
    new LayoutController({ initialState: { availableSlots: ['slot1'] } });
  const createControllerWithHistory = (
    historyCount: number,
    forwardHistoryCount: number,
  ) =>
    new LayoutController({
      initialState: {
        availableSlots: ['slot1'],
        slotBindings: { slot1: channelBinding(-1) },
        slotForwardHistory: { slot1: channelBindings(1000, forwardHistoryCount) },
        slotHistory: { slot1: channelBindings(0, historyCount) },
      },
    });
  const openChannels = (controller: LayoutController, bindings: LayoutSlotBinding[]) =>
    bindings.forEach((binding) =>
      controller.openInLayout(binding, { targetSlot: 'slot1' }),
    );
  const serializeKeyOnly = (binding: LayoutSlotBinding) => ({
    key: binding.key,
    payload: binding.key,
  });

  it('keeps the newest 50 entries of a slot back history', () => {
    const controller = createController();

    openChannels(controller, channelBindings(0, 120));

    expect(keysOf(viewState(controller).slotHistory.slot1)).toEqual(channelKeys(69, 50));
  });

  it('keeps the history at 50 entries while switching between two channels', () => {
    const controller = createController();
    const alternatingBindings = Array.from({ length: 100 }, (_, index) =>
      channelBinding(index % 2),
    );

    openChannels(controller, alternatingBindings);

    expect(viewState(controller).slotHistory.slot1).toHaveLength(50);
  });

  it('keeps the back history capped when going forward', () => {
    const controller = createControllerWithHistory(60, 0);

    controller.goBack('slot1');
    controller.goForward('slot1');

    expect(keysOf(viewState(controller).slotHistory.slot1)).toEqual(channelKeys(10, 50));
    expect(viewState(controller).slotBindings.slot1).toEqual(channelBinding(-1));
  });

  it('keeps the newest 50 entries of a slot forward history when going back', () => {
    const controller = createControllerWithHistory(1, 60);

    controller.goBack('slot1');

    expect(keysOf(viewState(controller).slotForwardHistory?.slot1)).toEqual([
      ...channelKeys(1011, 49),
      'messaging:-1',
    ]);
  });

  it('serializes only the newest 50 entries of each slot history by default', () => {
    const controller = createControllerWithHistory(120, 80);
    const serializeEntityBinding = vi.fn(serializeKeyOnly);

    const snapshot = serializeLayoutControllerState(controller, {
      serializeEntityBinding,
    });
    const savedView = snapshot.layouts.channels!;

    expect(keysOf(savedView.slotHistory.slot1)).toEqual(channelKeys(70, 50));
    expect(keysOf(savedView.slotForwardHistory.slot1)).toEqual(channelKeys(1030, 50));
    expect(serializeEntityBinding).toHaveBeenCalledTimes(101);
  });

  it('serializes only the newest historyLimit entries of each slot history', () => {
    const controller = createControllerWithHistory(120, 80);

    const snapshot = serializeLayoutControllerState(controller, { historyLimit: 3 });
    const savedView = snapshot.layouts.channels!;

    expect(keysOf(savedView.slotHistory.slot1)).toEqual(channelKeys(117, 3));
    expect(keysOf(savedView.slotForwardHistory.slot1)).toEqual(channelKeys(1077, 3));
  });

  it('leaves history out of the snapshot with historyLimit 0 and keeps the bindings', () => {
    const controller = createControllerWithHistory(120, 80);

    const snapshot = serializeLayoutControllerState(controller, { historyLimit: 0 });
    const savedView = snapshot.layouts.channels!;

    expect(savedView.slotHistory.slot1).toBeUndefined();
    expect(savedView.slotForwardHistory.slot1).toBeUndefined();
    expect(savedView.slotBindings.slot1?.key).toBe('messaging:-1');
  });

  it('restores only the newest 50 entries of each slot history and deserializes no others', () => {
    const controller = createController();
    const deserializeEntityBinding = vi.fn(
      (binding: SerializedLayoutSlotBinding) => binding,
    );

    restoreLayoutControllerState(controller, snapshotWithHistory(200, 80), {
      deserializeEntityBinding,
    });

    expect(keysOf(viewState(controller).slotHistory.slot1)).toEqual(channelKeys(150, 50));
    expect(keysOf(viewState(controller).slotForwardHistory.slot1)).toEqual(
      channelKeys(1030, 50),
    );
    expect(deserializeEntityBinding).toHaveBeenCalledTimes(101);
  });

  it('restores no history with historyLimit 0 and keeps the bindings', () => {
    const controller = createController();
    const deserializeEntityBinding = vi.fn(
      (binding: SerializedLayoutSlotBinding) => binding,
    );

    restoreLayoutControllerState(controller, snapshotWithHistory(200, 80), {
      deserializeEntityBinding,
      historyLimit: 0,
    });

    expect(viewState(controller).slotHistory.slot1).toBeUndefined();
    expect(viewState(controller).slotForwardHistory.slot1).toBeUndefined();
    expect(viewState(controller).slotBindings.slot1?.key).toBe('messaging:current');
    expect(deserializeEntityBinding).toHaveBeenCalledTimes(1);
  });

  it('trims a history restored above 50 entries to the newest 50 on the next open', () => {
    const controller = createController();

    restoreLayoutControllerState(controller, snapshotWithHistory(200, 0), {
      historyLimit: 200,
    });
    const restoredHistoryLength = viewState(controller).slotHistory.slot1?.length;
    openChannels(controller, [channelBinding(500)]);

    expect(restoredHistoryLength).toBe(200);
    expect(keysOf(viewState(controller).slotHistory.slot1)).toEqual([
      ...channelKeys(151, 49),
      'messaging:current',
    ]);
  });

  it('counts an entry the serializer leaves out toward historyLimit', () => {
    const controller = createControllerWithHistory(10, 0);
    const serializeEntityBinding = (binding: LayoutSlotBinding) =>
      binding.key === 'messaging:9' ? undefined : serializeKeyOnly(binding);

    const snapshot = serializeLayoutControllerState(controller, {
      historyLimit: 5,
      serializeEntityBinding,
    });

    expect(keysOf(snapshot.layouts.channels?.slotHistory.slot1)).toEqual(
      channelKeys(5, 4),
    );
  });

  it('counts an entry the deserializer leaves out toward historyLimit', () => {
    const controller = createController();
    const deserializeEntityBinding = (binding: SerializedLayoutSlotBinding) =>
      binding.key === 'messaging:9' ? undefined : binding;

    restoreLayoutControllerState(controller, snapshotWithHistory(10, 0), {
      deserializeEntityBinding,
      historyLimit: 5,
    });

    expect(keysOf(viewState(controller).slotHistory.slot1)).toEqual(channelKeys(5, 4));
  });
});
