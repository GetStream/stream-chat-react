import React, { forwardRef, Fragment, useCallback, useState } from 'react';
import clsx from 'clsx';
import { Slot } from './Slot';
import { SlotBaseReportContext } from './SlotBaseReportContext';
import { ChatViewEmptyPlaceholder } from '../ChatViewEmptyPlaceholder';
import { useLayoutViewState } from '../hooks/useLayoutViewState';
import { getChatViewEntityBinding } from '../slotBinding';
import { hasSlotContent, hasSlotRenderer, useSlotRegistry } from '../slotRegistry';

import type { CSSProperties, ReactNode, Ref } from 'react';
import type { ChatViewLayoutViewState } from '../layoutController/layoutControllerTypes';
import type { SlotKindRegistry } from '../slotRegistry';
import type { ReportSlotBase } from './SlotBaseReportContext';

export type WorkspaceLayoutSlot = {
  /** Added to the slot's `<section>`, e.g. to size its column. */
  className?: string;
  /**
   * What the slot shows. Without it (`null` or `undefined`), the slot shows its binding through
   * the renderer registered for the bound kind, as {@link Slot} does. `false` shows nothing and
   * hides the binding.
   */
  content?: ReactNode;
  /** A ref to the slot's `<section>`, e.g. to measure it. */
  elementRef?: Ref<HTMLElement>;
  /** Shown while the slot's content (`content`, else its binding's renderer) renders nothing. */
  fallback?: ReactNode;
  slot: string;
  /** Inline style of the slot's `<section>`, e.g. a column width. */
  style?: CSSProperties;
};

export type WorkspaceLayoutProps = {
  /** Added to the layout's root element. */
  className?: string;
  /** The first column, e.g. a view selector. */
  navRail?: ReactNode;
  /**
   * Rendered between each two neighbouring slots, e.g. a resize handle. It is called for every
   * pair, and not while the placeholder replaces the slots. `occupancy` says whether each of the
   * two takes up room: it shows anything (as `slots` describes) and is not hidden. Use it e.g. to
   * hide a resize handle next to an empty slot.
   */
  renderBetweenSlots?: (
    previousSlot: string,
    nextSlot: string,
    occupancy: WorkspaceSlotOccupancy,
  ) => ReactNode;
  /**
   * Rendered as given between the nav rail and the slots, e.g. a channel list. It stays while the
   * placeholder replaces the slots.
   */
  sidebar?: ReactNode;
  /**
   * The slots to render. {@link ChatViewEmptyPlaceholder} replaces them while none of them shows
   * anything. A slot shows something while it has `content` (`null`, `undefined` and booleans count
   * as nothing), a binding whose renderer renders something, a `fallback` or a layer. Hidden slots
   * count too, so the placeholder never unmounts what a hidden slot holds. A bound slot whose
   * renderer renders nothing stays mounted under the placeholder, with the modifier class
   * `str-chat__chat-view__slot--empty`, which the SDK stylesheet hides.
   */
  slots: WorkspaceLayoutSlot[];
};

export type WorkspaceSlotOccupancy = {
  isNextSlotOccupied: boolean;
  isPreviousSlotOccupied: boolean;
};

type SlotLayoutState = Pick<
  ChatViewLayoutViewState,
  'hiddenSlots' | 'slotBindings' | 'slotLayers'
>;

/** Slots whose mounted base reported that it renders nothing. */
type SlotsRenderingNothing = Record<string, true | undefined>;

/**
 * Whether a slot's base is its binding: it has no `content`, and its bound kind has a renderer.
 * The renderer may still render nothing, which only the mounted slot can report.
 */
const hasRenderableBinding = (
  { content, slot }: WorkspaceLayoutSlot,
  { slotBindings }: SlotLayoutState,
  registry: SlotKindRegistry,
) =>
  content == null &&
  hasSlotRenderer(getChatViewEntityBinding(slotBindings[slot]), registry);

/**
 * Whether a slot shows anything, as {@link WorkspaceLayoutProps.slots} describes: its base
 * (`content`, else its binding, else its `fallback`) or a layer.
 */
const isWorkspaceSlotShowingAnything = (
  workspaceSlot: WorkspaceLayoutSlot,
  layoutState: SlotLayoutState,
  registry: SlotKindRegistry,
  slotsRenderingNothing: SlotsRenderingNothing,
) => {
  const { content, fallback, slot } = workspaceSlot;
  // Until the slot reports that its renderer rendered nothing, a binding with a renderer counts.
  const bindingShows =
    hasRenderableBinding(workspaceSlot, layoutState, registry) &&
    !slotsRenderingNothing[slot];
  const baseShows = hasSlotContent(content) || bindingShows || hasSlotContent(fallback);
  const hasLayers = !!layoutState.slotLayers?.[slot]?.length;
  return baseShows || hasLayers;
};

/** Whether a slot shows anything and is not hidden, i.e. takes up room in the layout. */
const isWorkspaceSlotOccupied = (
  slot: WorkspaceLayoutSlot,
  layoutState: SlotLayoutState,
  registry: SlotKindRegistry,
  slotsRenderingNothing: SlotsRenderingNothing,
) =>
  !layoutState.hiddenSlots?.[slot.slot] &&
  isWorkspaceSlotShowingAnything(slot, layoutState, registry, slotsRenderingNothing);

/**
 * Lays out a nav rail, a sidebar and a row of slots, each showing what is bound to it with its
 * layers over it. The `ref` is the root element's. Renders inside `ChatView`, whose layout state it
 * reads.
 */
export const WorkspaceLayout = forwardRef<HTMLDivElement, WorkspaceLayoutProps>(
  function WorkspaceLayout(
    { className, navRail, renderBetweenSlots, sidebar, slots },
    ref,
  ) {
    const layoutState = useLayoutViewState();
    const registry = useSlotRegistry();

    // Each slot's base reports whether its renderer rendered anything, which the binding alone
    // cannot tell. A report lands in a layout effect, so the placeholder follows before paint.
    const [slotsRenderingNothing, setSlotsRenderingNothing] =
      useState<SlotsRenderingNothing>({});
    const reportSlotBase = useCallback<ReportSlotBase>((slot, rendersSomething) => {
      const rendersNothing = rendersSomething === false;
      setSlotsRenderingNothing((current) => {
        if (!!current[slot] === rendersNothing) return current;
        const next = { ...current };
        if (rendersNothing) next[slot] = true;
        else delete next[slot];
        return next;
      });
    }, []);

    const isEmpty = !slots.some((slot) =>
      isWorkspaceSlotShowingAnything(slot, layoutState, registry, slotsRenderingNothing),
    );
    const isOccupied = (slot: WorkspaceLayoutSlot) =>
      isWorkspaceSlotOccupied(slot, layoutState, registry, slotsRenderingNothing);

    return (
      <div className={clsx('str-chat__chat-view__workspace-layout', className)} ref={ref}>
        {navRail ? (
          <div className='str-chat__chat-view__workspace-layout-nav-rail'>{navRail}</div>
        ) : null}
        {sidebar}
        <div
          className={clsx('str-chat__chat-view__workspace-layout-slots', {
            'str-chat__chat-view__workspace-layout-slots--empty': isEmpty,
          })}
        >
          <SlotBaseReportContext.Provider value={reportSlotBase}>
            {isEmpty ? <ChatViewEmptyPlaceholder key='placeholder' /> : null}
            {slots.flatMap((workspaceSlot, index) => {
              // A bound slot whose renderer renders nothing stays mounted under the placeholder, to
              // report when it starts rendering something, marked `--empty` so styles hide it.
              // `isEmpty` comes from the slots' reports, so the class does not wait for the DOM.
              if (
                isEmpty &&
                !hasRenderableBinding(workspaceSlot, layoutState, registry)
              ) {
                return [];
              }
              const { className, content, elementRef, fallback, slot, style } =
                workspaceSlot;
              const previous = slots[index - 1];
              return [
                previous && renderBetweenSlots && !isEmpty ? (
                  <Fragment key={`between:${previous.slot}:${slot}`}>
                    {renderBetweenSlots(previous.slot, slot, {
                      isNextSlotOccupied: isOccupied(workspaceSlot),
                      isPreviousSlotOccupied: isOccupied(previous),
                    })}
                  </Fragment>
                ) : null,
                <Slot
                  className={clsx(
                    'str-chat__chat-view__workspace-layout-slot',
                    { 'str-chat__chat-view__slot--empty': isEmpty },
                    className,
                  )}
                  fallback={fallback}
                  key={`slot:${slot}`}
                  ref={elementRef}
                  slot={slot}
                  style={style}
                >
                  {content}
                </Slot>,
              ];
            })}
          </SlotBaseReportContext.Provider>
        </div>
      </div>
    );
  },
);
