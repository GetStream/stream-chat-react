import { useCallback, useMemo, useState } from 'react';
import { StateStore } from '@stream-io/state-store';

import { useChatContext } from '../../context';
import { useStateStore } from '../../store';
import { WorkspaceNavigationProvider } from '../../context/WorkspaceNavigationContext';
import {
  createThreadEntityBinding,
  useChatViewNavigation,
} from './ChatViewNavigationContext';
import { getChatViewEntityBinding, useChatViewContext } from './ChatView';
import { getLayoutViewState, useLayoutViewState } from './hooks/useLayoutViewState';
import { SlotDrawingReportContext } from './layout/SlotDrawingReportContext';
import { isPersistentSlotKind, useSlotRegistry } from './slotRegistry';

import type { PropsWithChildren } from 'react';
import type { Channel as StreamChannel, Thread as StreamThread } from 'stream-chat';
import { Thread as StreamThreadClass } from 'stream-chat';
import type {
  WorkspaceNavigation,
  WorkspaceNavigationOptions,
} from '../../context/WorkspaceNavigationContext';
import type { ChatViewEntityBinding } from './ChatView';
import type { ReportSlotDrawing, SlotDrawing } from './layout/SlotDrawingReportContext';
import type { ChatViewLayoutViewState } from './layoutController/layoutControllerTypes';
import type { SlotKindRegistry } from './slotRegistry';

type SlotDrawingReportsState = { reports: { drawing: SlotDrawing; slot: string }[] };

const DRAWING_RANK: Record<SlotDrawing, number> = { all: 2, base: 0, topLayer: 1 };

/**
 * The most that a mounted component draws of each slot. A slot without an entry is drawn by the
 * app, in a way the navigation does not know.
 */
const slotDrawingsSelector = ({ reports }: SlotDrawingReportsState) =>
  reports.reduce<Record<string, SlotDrawing | undefined>>(
    (drawings, { drawing, slot }) => {
      const current = drawings[slot];
      return current && DRAWING_RANK[current] > DRAWING_RANK[drawing]
        ? drawings
        : { ...drawings, [slot]: drawing };
    },
    {},
  );

const isThreadWithId = (binding: ChatViewEntityBinding | undefined, threadId: string) =>
  binding?.kind === 'thread' &&
  (binding.key === threadId || binding.source.id === threadId);

type WorkspacePanelsSource = Pick<
  ChatViewLayoutViewState,
  'availableSlots' | 'slotBindings' | 'slotLayers'
> & {
  registry: SlotKindRegistry;
  slotDrawings: ReturnType<typeof slotDrawingsSelector>;
};

const resolveWorkspacePanels = ({
  availableSlots,
  registry,
  slotBindings,
  slotDrawings,
  slotLayers,
}: WorkspacePanelsSource) => {
  const bindingOf = (slot: string) => getChatViewEntityBinding(slotBindings[slot]);
  // The slot whose base binding has entity `key`, found as `useSlotForKey` does.
  const slotOfKey = (key?: string) =>
    key === undefined
      ? undefined
      : availableSlots.find((slot) => bindingOf(slot)?.key === key);
  // The first slot holding a thread, found as `useSlotForKind('thread')` does.
  const activeThreadSlot = availableSlots.find(
    (slot) => bindingOf(slot)?.kind === 'thread',
  );
  const shownLayersOf = (slot: string) =>
    slotDrawings[slot] === 'base' ? [] : (slotLayers?.[slot] ?? []);
  // What a slot shows: its top layer when something is stacked over the base, else the base. A
  // slot drawn without its layers shows its base, whatever is stacked over it.
  const visibleBindingOf = (slot: string) => {
    const topLayer = shownLayersOf(slot).at(-1);
    return topLayer ? getChatViewEntityBinding(topLayer) : bindingOf(slot);
  };
  // An entity opened into an occupied slot is stacked as a layer, so look at each slot's top
  // layer, not only its base binding.
  const slotShowingKey = (key: string) =>
    availableSlots.find((slot) => visibleBindingOf(slot)?.key === key);
  const slotShowingThread = availableSlots.find(
    (slot) => visibleBindingOf(slot)?.kind === 'thread',
  );
  // Slots showing a channel, in layout order: the first is the primary channel panel, any later
  // one is a channel opened beside it.
  const slotsShowingChannel = availableSlots.filter(
    (slot) => visibleBindingOf(slot)?.kind === 'channel',
  );
  // The first slot not holding a nav-rail list: the workspace's main panel.
  const primarySlot = availableSlots.find(
    (slot) => !isPersistentSlotKind(registry, bindingOf(slot)?.kind),
  );
  const hasContentBeneath = (slot?: string) => !!slot && shownLayersOf(slot).length > 0;
  // The slot an entity is shown in. The same channel or thread can be open in several; the
  // caller's own panel (a slot, see `WorkspacePanelProvider`) settles which one is meant.
  const slotShowing = (key?: string, panel?: string) => {
    if (key === undefined) return undefined;
    if (panel && availableSlots.includes(panel) && visibleBindingOf(panel)?.key === key) {
      return panel;
    }
    return slotShowingKey(key);
  };
  const slotShowingThreadId = (threadId: string, panel?: string) => {
    // Only a `Slot` hides the base under its layers. Without one, the app may still show the base
    // itself, e.g. with `useSlotThread`.
    const isBaseCovered = (slot: string) =>
      slotDrawings[slot] === 'all' && hasContentBeneath(slot);
    const showsThreadAsBase = (slot: string) =>
      !isBaseCovered(slot) && isThreadWithId(bindingOf(slot), threadId);
    const showsThread = (slot: string) =>
      showsThreadAsBase(slot) || isThreadWithId(visibleBindingOf(slot), threadId);
    if (panel && availableSlots.includes(panel) && showsThread(panel)) return panel;
    // A base goes first: an app that draws the thread itself may not declare its panel.
    return availableSlots.find(showsThreadAsBase) ?? availableSlots.find(showsThread);
  };

  return {
    activeThreadSlot,
    bindingOf,
    hasContentBeneath,
    primarySlot,
    slotOfKey,
    slotShowing,
    slotShowingKey,
    slotShowingThread,
    slotShowingThreadId,
    slotsShowingChannel,
    visibleBindingOf,
  };
};

type WorkspacePanels = ReturnType<typeof resolveWorkspacePanels>;

/**
 * Overrides members of the {@link WorkspaceNavigation} that ChatView derives, e.g. to open channels
 * beside the current content on cmd/ctrl-click. Receives the derived navigation as `base`, to
 * delegate to, and returns the members to replace; members left out or `undefined` keep the
 * default. Must be referentially stable (wrap in `useCallback`): it is a dependency of the
 * adapter's `useMemo`.
 */
export type DeriveWorkspaceNavigation = (
  base: WorkspaceNavigation,
) => Partial<WorkspaceNavigation>;

export type WorkspaceNavigationAdapterProps = {
  deriveWorkspaceNavigation?: DeriveWorkspaceNavigation;
};

/**
 * Implements {@link WorkspaceNavigation} over the ChatView slot state and provides it to the
 * subtree. Must render inside `ChatViewNavigationProvider` (it drives `open`, `close` and
 * `release`) and the ChatView context. `deriveWorkspaceNavigation` overrides members; the rest
 * stay as derived here.
 */
export const WorkspaceNavigationAdapter = ({
  children,
  deriveWorkspaceNavigation,
}: PropsWithChildren<WorkspaceNavigationAdapterProps>) => {
  const { close, open, release } = useChatViewNavigation();
  const registry = useSlotRegistry();
  const { activeView, layoutController } = useChatViewContext();
  const { client } = useChatContext();
  const { availableSlots, slotBindings, slotLayers } = useLayoutViewState();
  const [reportsStore] = useState(
    () => new StateStore<SlotDrawingReportsState>({ reports: [] }),
  );
  const slotDrawings = useStateStore(reportsStore, slotDrawingsSelector);

  const reportSlotDrawing = useCallback<ReportSlotDrawing>(
    (slot, drawing) => {
      const report = { drawing, slot };
      reportsStore.next(({ reports }) => ({ reports: [...reports, report] }));
      return () =>
        reportsStore.next(({ reports }) => ({
          reports: reports.filter((current) => current !== report),
        }));
    },
    [reportsStore],
  );

  const value = useMemo<WorkspaceNavigation>(() => {
    const renderedPanels = resolveWorkspacePanels({
      availableSlots,
      registry,
      slotBindings,
      slotDrawings,
      slotLayers,
    });
    const {
      activeThreadSlot,
      bindingOf,
      hasContentBeneath,
      slotOfKey,
      slotShowing,
      slotShowingKey,
      slotsShowingChannel,
      visibleBindingOf,
    } = renderedPanels;

    const readLatestPanels = () =>
      resolveWorkspacePanels({
        ...getLayoutViewState(layoutController.state.getLatestValue()),
        registry,
        slotDrawings: slotDrawingsSelector(reportsStore.getLatestValue()),
      });

    // Closing a panel beside the main one dismisses it whole, with whatever is stacked in it. The
    // main panel steps back one layer, or is emptied when it shows no layers.
    const dismissSlotFoundBy = (
      findSlot: (panels: WorkspacePanels, panel?: string) => string | undefined,
      options?: WorkspaceNavigationOptions,
    ) => {
      const panels = readLatestPanels();
      const renderedSlot = findSlot(renderedPanels, options?.panel);
      const slot = findSlot(panels, renderedSlot ?? options?.panel);
      // A late call must not close what it names in another panel than the one it was made for.
      if (!slot || (renderedSlot && slot !== renderedSlot)) return;
      if (slot === panels.primarySlot && panels.hasContentBeneath(slot)) close(slot);
      else release(slot);
    };

    const openChannels = availableSlots.reduce<StreamChannel[]>((acc, slot) => {
      const binding = bindingOf(slot);
      if (binding?.kind === 'channel') acc.push(binding.source);
      return acc;
    }, []);
    const openThreads = availableSlots.reduce<StreamThread[]>((acc, slot) => {
      const binding = bindingOf(slot);
      if (binding?.kind === 'thread') acc.push(binding.source);
      return acc;
    }, []);

    const isThreadsView = activeView === 'threads';

    // Only a list or search selection carries `event`. Unless it opens beside the current content
    // or over it as a layer, it shows the selected item alone; other opens leave the other panels
    // as they are.
    const withExclusiveDefault = (options?: WorkspaceNavigationOptions) => ({
      ...options,
      exclusive:
        options?.exclusive ?? (!!options?.event && !options.additive && !options.layer),
    });

    return {
      canGoBack: (key, panel) => hasContentBeneath(slotShowing(key, panel)),
      closeChannel: (cid, options) => {
        dismissSlotFoundBy((panels, panel) => panels.slotShowing(cid, panel), options);
      },
      closeThread: (threadId, options) => {
        dismissSlotFoundBy(
          (panels, panel) =>
            threadId === undefined
              ? (panels.activeThreadSlot ?? panels.slotShowingThread)
              : panels.slotShowingThreadId(threadId, panel),
          options,
        );
      },
      goBack: (key, options) => {
        const slot = slotShowing(key, options?.panel);
        if (!slot) return;
        // `close` acts on the layout as it is now, so `key` must still be the slot's top layer, or
        // going back from something no longer shown would close what replaced it.
        const panels = readLatestPanels();
        const isShownTopLayer =
          panels.hasContentBeneath(slot) && panels.visibleBindingOf(slot)?.key === key;
        if (isShownTopLayer) close(slot);
      },
      // Active = shown: a channel covered by another panel stacked in its slot is not.
      isChannelActive: (cid) => cid !== undefined && !!slotShowingKey(cid),
      isChannelDismissable: (cid, panel) => {
        const slot = slotShowing(cid, panel);
        return !!slot && slotsShowingChannel.indexOf(slot) > 0;
      },
      isThreadActive: (threadId) =>
        threadId !== undefined &&
        availableSlots.some((slot) => {
          const binding = visibleBindingOf(slot);
          return binding?.kind === 'thread' && binding.source.id === threadId;
        }),
      isThreadDismissable: (threadId, panel) => {
        // Reply threads in any non-threads view are closable; in the threads view only a secondary
        // thread (one not occupying the view's primary thread slot) is closable.
        if (!isThreadsView) return true;
        const slot = panel
          ? slotShowing(threadId, panel)
          : threadId === undefined
            ? undefined
            : slotOfKey(threadId);
        return !!slot && !!activeThreadSlot && slot !== activeThreadSlot;
      },
      isThreadsView,
      openChannel: (channel, options) => {
        void open(
          { key: channel.cid ?? undefined, kind: 'channel', source: channel },
          withExclusiveDefault(options),
        );
      },
      openChannels,
      openThread: (target, options) => {
        const binding: ChatViewEntityBinding =
          target instanceof StreamThreadClass
            ? { key: target.id ?? undefined, kind: 'thread', source: target }
            : createThreadEntityBinding(client, target);
        void open(binding, withExclusiveDefault(options));
      },
      openThreads,
    };
  }, [
    activeView,
    availableSlots,
    client,
    close,
    layoutController,
    open,
    registry,
    release,
    reportsStore,
    slotBindings,
    slotDrawings,
    slotLayers,
  ]);

  const derived = useMemo<WorkspaceNavigation>(() => {
    if (!deriveWorkspaceNavigation) return value;
    // A member set to `undefined` keeps the default rather than removing it.
    const overrides = Object.fromEntries(
      Object.entries(deriveWorkspaceNavigation(value)).filter(
        ([, member]) => member !== undefined,
      ),
    );
    return { ...value, ...overrides };
  }, [deriveWorkspaceNavigation, value]);

  return (
    <SlotDrawingReportContext.Provider value={reportSlotDrawing}>
      <WorkspaceNavigationProvider value={derived}>
        {children}
      </WorkspaceNavigationProvider>
    </SlotDrawingReportContext.Provider>
  );
};
