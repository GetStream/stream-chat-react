import clsx from 'clsx';
import React, { forwardRef } from 'react';

import { WorkspacePanelProvider } from '../../../context/WorkspaceNavigationContext';
import { useLayoutViewState } from '../hooks/useLayoutViewState';
import { getChatViewEntityBinding } from '../slotBinding';
import { hasSlotContent, renderSlotFromRegistry, useSlotRegistry } from '../slotRegistry';

import type { CSSProperties, ReactNode } from 'react';
import type { ChatViewEntityBinding } from '../slotBinding';
import type { SlotKindRegistry } from '../slotRegistry';

export type SlotProps = {
  children?: ReactNode;
  className?: string;
  /** Shown while the slot's base (`children`, else its binding's renderer) renders nothing. */
  fallback?: ReactNode;
  slot: string;
  /** Inline style of the slot's `<section>`. */
  style?: CSSProperties;
};

type SlotStackEntryProps = {
  /** What the entry shows. Without it (`null` or `undefined`), the entity's renderer decides. */
  content?: ReactNode;
  entity?: ChatViewEntityBinding;
  fallback?: ReactNode;
  isTop: boolean;
  registry: SlotKindRegistry;
  slot: string;
};

/**
 * One entry of a slot's stack: its base or a layer. Only the topmost entry is shown; the rest stay
 * mounted, so each keeps its state while covered. `display` is set inline so that no stylesheet
 * can show a covered entry or give the shown one a box of its own.
 *
 * The entity's renderer runs here, so the hooks it calls belong to this entry: other entries and
 * other slots opening or closing do not change them. Renders nothing while neither the content
 * nor the fallback does, which leaves an otherwise empty slot `:empty`.
 */
const SlotStackEntry = ({
  content,
  entity,
  fallback,
  isTop,
  registry,
  slot,
}: SlotStackEntryProps) => {
  const rendered = content ?? renderSlotFromRegistry(entity, slot, registry);
  const shown = hasSlotContent(rendered) ? rendered : fallback;
  if (!hasSlotContent(shown)) return null;

  return (
    <div
      aria-hidden={!isTop || undefined}
      className='str-chat__chat-view__slot-layer'
      hidden={!isTop}
      style={{ display: isTop ? 'contents' : 'none' }}
    >
      {shown}
    </div>
  );
};

/**
 * Renders what is bound to `slot`, through the renderer registered for the bound kind, with the
 * slot's layers over it. `children` replace the bound content as the slot's base, and `fallback`
 * shows while the base renders nothing.
 *
 * Each entry of the stack (the base and every layer) is a component of its own, so a renderer may
 * call hooks. The base remounts when what it shows changes kind (`children` or another bound kind).
 *
 * The slot is `:empty` while its base and fallback render nothing and it has no layers. An element
 * passed as `children` keeps it from being `:empty` even if its component renders nothing; the
 * stylesheet hides such a slot all the same.
 *
 * The `ref` is the slot's `<section>`.
 */
export const Slot = forwardRef<HTMLElement, SlotProps>(function Slot(
  { children, className, fallback, slot, style },
  ref,
) {
  const { hiddenSlots, slotBindings, slotLayers } = useLayoutViewState();
  const registry = useSlotRegistry();
  const hidden = !!hiddenSlots?.[slot];
  const layers = slotLayers?.[slot] ?? [];

  const baseEntity = getChatViewEntityBinding(slotBindings[slot]);
  // Explicit children win over the renderer the registry picks for the slot's binding.
  const baseKey = children != null ? 'content' : (baseEntity?.kind ?? 'none');

  return (
    <section
      aria-hidden={hidden || undefined}
      className={clsx(
        'str-chat__chat-view__slot',
        { 'str-chat__chat-view__slot--hidden': hidden },
        className,
      )}
      data-slot={slot}
      ref={ref}
      style={style}
    >
      {/* Whatever the slot shows is in this panel, so its controls act on this slot. */}
      <WorkspacePanelProvider panel={slot}>
        {/* The base keeps the same key with or without layers, so the first layer opening and the
            last one closing leave it mounted. Layers are keyed by binding key, not index, and
            prefixed so no binding key can collide with the base's. */}
        {[
          <SlotStackEntry
            content={children}
            entity={baseEntity}
            fallback={fallback}
            isTop={layers.length === 0}
            key={`base:${baseKey}`}
            registry={registry}
            slot={slot}
          />,
          ...layers.map((layer, index) => {
            const entity = getChatViewEntityBinding(layer);
            return (
              <SlotStackEntry
                entity={entity}
                isTop={index === layers.length - 1}
                key={`layer:${layer.key ?? entity?.kind ?? 'unknown'}`}
                registry={registry}
                slot={slot}
              />
            );
          }),
        ]}
      </WorkspacePanelProvider>
    </section>
  );
});
