import clsx from 'clsx';
import React, {
  Children,
  cloneElement,
  forwardRef,
  Fragment,
  isValidElement,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
} from 'react';

import { WorkspacePanelProvider } from '../../../context/WorkspaceNavigationContext';
import { useLayoutViewState } from '../hooks/useLayoutViewState';
import {
  SLOT_LAYER_CLASS_NAME,
  useHideCoveredSlotBase,
} from '../hooks/useHideCoveredSlotBase';
import { getChatViewEntityBinding } from '../slotBinding';
import { hasSlotContent, renderSlotFromRegistry, useSlotRegistry } from '../slotRegistry';
import { SlotBaseReportContext } from './SlotBaseReportContext';

import type { CSSProperties, ReactElement, ReactNode } from 'react';
import type { ChatViewEntityBinding } from '../slotBinding';
import type { LayoutSlotBinding } from '../layoutController/layoutControllerTypes';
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

type SlotBaseProps = {
  /** What the base shows. Without it (`null` or `undefined`), the entity's renderer decides. */
  content?: ReactNode;
  entity?: ChatViewEntityBinding;
  fallback?: ReactNode;
  registry: SlotKindRegistry;
  slot: string;
};

const isText = (node: ReactNode): node is number | string =>
  typeof node === 'string' || typeof node === 'number';

const isFragment = (node: ReactNode): node is ReactElement<{ children?: ReactNode }> =>
  isValidElement(node) && node.type === Fragment;

/**
 * Puts each run of adjacent top-level text in one `<span>`, e.g. all of `Hello {name}`, including
 * text in a top-level fragment. One span per run, not per piece: the slot is a flex container, so
 * each span is a flex item, and separate items would drop the spaces between the pieces.
 */
const wrapTopLevelText = (node: ReactNode): ReactNode => {
  const wrapped: ReactNode[] = [];
  let run: Array<number | string> = [];
  let runStart = 0;
  const endRun = () => {
    // Keys from `Children.toArray` start with `.`, so a run's key never collides with them.
    if (run.length) wrapped.push(<span key={`text:${runStart}`}>{run}</span>);
    run = [];
  };

  Children.toArray(node).forEach((child, index) => {
    if (isText(child)) {
      if (!run.length) runStart = index;
      run.push(child);
      return;
    }
    endRun();
    wrapped.push(
      isFragment(child)
        ? cloneElement(child, undefined, wrapTopLevelText(child.props.children))
        : child,
    );
  });
  endRun();

  return wrapped;
};

/**
 * What a slot shows beneath its layers, rendered as the slot's own children, with no element of
 * the SDK's around it. The entity's renderer runs here, so the hooks it calls belong to the base:
 * layers and other slots opening or closing do not change them.
 *
 * Top-level text gets a `<span>`, because a layer hides a covered base through its elements. Text
 * that a component in the base renders at its own top level is not reached, so it stays visible
 * under a layer: render it inside an element. Whether the base renders anything is reported to the
 * enclosing layout (see `SlotBaseReportContext`).
 */
const SlotBase = ({ content, entity, fallback, registry, slot }: SlotBaseProps) => {
  const rendered = content ?? renderSlotFromRegistry(entity, slot, registry);
  const shown = hasSlotContent(rendered) ? rendered : fallback;
  const rendersSomething = hasSlotContent(shown);

  const reportSlotBase = useContext(SlotBaseReportContext);
  useLayoutEffect(() => {
    reportSlotBase?.(slot, rendersSomething);
  }, [reportSlotBase, rendersSomething, slot]);
  useLayoutEffect(() => () => reportSlotBase?.(slot, undefined), [reportSlotBase, slot]);

  if (!rendersSomething) return null;
  return <>{wrapTopLevelText(shown)}</>;
};

/**
 * React keys of a slot's layers, from each layer's binding key, else its kind. Layers that share
 * one (two layers of a kind without a binding key) are told apart by how many came before them,
 * which pushing and popping the top layer leave unchanged.
 */
const getLayerKeys = (layers: LayoutSlotBinding[]) => {
  const counts = new Map<string, number>();
  return layers.map((layer) => {
    const name = layer.key ?? getChatViewEntityBinding(layer)?.kind ?? 'unknown';
    const count = counts.get(name) ?? 0;
    counts.set(name, count + 1);
    return `layer:${count}:${name}`;
  });
};

type SlotLayerProps = {
  entity?: ChatViewEntityBinding;
  isTop: boolean;
  registry: SlotKindRegistry;
  slot: string;
};

/**
 * One layer over a slot's base, in a wrapper whose `display` is set inline: `contents` while on
 * top, `none` while another layer covers it, so no stylesheet can show a covered layer. Its
 * renderer runs here, so the hooks it calls belong to this layer.
 */
const SlotLayer = ({ entity, isTop, registry, slot }: SlotLayerProps) => (
  <div
    aria-hidden={!isTop || undefined}
    className={SLOT_LAYER_CLASS_NAME}
    hidden={!isTop}
    style={{ display: isTop ? 'contents' : 'none' }}
  >
    {renderSlotFromRegistry(entity, slot, registry)}
  </div>
);

/**
 * Renders what is bound to `slot`, through the renderer registered for the bound kind, with the
 * slot's layers over it. `children` replace the bound content as the slot's base, and `fallback`
 * shows while the base renders nothing.
 *
 * The base renders as the slot's own children, as it would without layers (top-level text in a
 * `<span>`). While a layer covers it, it stays mounted (keeping its state and scroll position) and
 * is hidden: its top-level elements get an inline `display: none`, `aria-hidden` and `inert` until
 * the last layer closes.
 * Each layer renders in a `div.str-chat__chat-view__slot-layer`.
 *
 * The base and every layer are components of their own, so a renderer may call hooks. The base
 * remounts when what it shows changes kind (`children` or another bound kind), not when the slot
 * switches to another binding of the same kind (see `ChatViewSlotRenderers`).
 *
 * The slot is `:empty` while its base and fallback render nothing and it has no layers.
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

  const sectionRef = useRef<HTMLElement | null>(null);
  const setSectionRef = useCallback(
    (element: HTMLElement | null) => {
      sectionRef.current = element;
      if (typeof ref === 'function') ref(element);
      else if (ref) ref.current = element;
    },
    [ref],
  );
  useHideCoveredSlotBase(sectionRef, layers.length > 0);

  const layerKeys = getLayerKeys(layers);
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
      ref={setSectionRef}
      style={style}
    >
      {/* Whatever the slot shows is in this panel, so its controls act on this slot. */}
      <WorkspacePanelProvider panel={slot}>
        {/* The base keeps the same key and position with or without layers, so the first layer
            opening and the last one closing leave it mounted. Layers are keyed by binding key, not
            index (see getLayerKeys), and prefixed so no binding key can collide with the base's. */}
        {[
          <SlotBase
            content={children}
            entity={baseEntity}
            fallback={fallback}
            key={`base:${baseKey}`}
            registry={registry}
            slot={slot}
          />,
          ...layers.map((layer, index) => {
            const entity = getChatViewEntityBinding(layer);
            return (
              <SlotLayer
                entity={entity}
                isTop={index === layers.length - 1}
                key={layerKeys[index]}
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
