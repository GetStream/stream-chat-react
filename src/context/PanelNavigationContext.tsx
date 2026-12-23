import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type { PropsWithChildren, RefObject } from 'react';
import { StateStore } from '@stream-io/state-store';

import { useStateStore } from '../store';

/**
 * A view nested in a panel, such as search or one of its sections open in "See all". The panel's
 * header shows the last entry's title, and a back button when it has `onBack`.
 */
export type PanelNavigationEntry = {
  /** The title the panel's header shows while the entry is the last one. */
  title: string;
  /** The back button's accessible name. Defaults to the translated "Back". */
  backLabel?: string;
  /** Leaves the view. Without it, the header shows no back button for the entry. */
  onBack?: () => void;
};

export type PanelNavigationState = {
  /** The views nested in the panel, outermost first. */
  entries: PanelNavigationEntry[];
};

type PanelNavigationContextValue = {
  /**
   * The elements of the controls registered with `usePanelNavigationControl`. Kept beside the
   * store, as they're read only when focus moves: registering one renders nothing again.
   */
  controls: Set<HTMLElement>;
  store: StateStore<PanelNavigationState>;
};

const PanelNavigationContext = createContext<PanelNavigationContextValue | undefined>(
  undefined,
);

/**
 * Holds the views nested in a panel, so the panel can show the last one's title and back button in
 * its header. `ChannelNavigation` provides one; an app's own channel navigation can too.
 */
export const PanelNavigationProvider = ({ children }: PropsWithChildren) => {
  const [value] = useState<PanelNavigationContextValue>(() => ({
    controls: new Set(),
    store: new StateStore<PanelNavigationState>({ entries: [] }),
  }));
  return (
    <PanelNavigationContext.Provider value={value}>
      {children}
    </PanelNavigationContext.Provider>
  );
};

/** The store of the enclosing `PanelNavigationProvider`, or `undefined` outside one. Internal. */
export const usePanelNavigationStore = () => useContext(PanelNavigationContext)?.store;

/**
 * Registers the element in `ref` as a control of the panel's current view, such as a back button in
 * the panel's header, while the caller is mounted. A view that lives elsewhere in the panel, like
 * the search, treats focus moving to it as staying in the view. The element is read after each
 * render of the caller, so one that renders only sometimes, such as a back button shown only while
 * a view has `onBack`, is registered while it is there. Does nothing outside a
 * `PanelNavigationProvider`.
 */
export const usePanelNavigationControl = (ref: RefObject<HTMLElement | null>) => {
  const controls = useContext(PanelNavigationContext)?.controls;
  // The element this caller has in `controls`.
  const [registered] = useState<{ current?: HTMLElement }>(() => ({}));

  // After every render: the element under `ref` may have appeared, gone or changed.
  useEffect(() => {
    const element = ref.current ?? undefined;
    if (!controls || element === registered.current) return;
    if (registered.current) controls.delete(registered.current);
    registered.current = element;
    if (element) controls.add(element);
  });

  useEffect(
    () => () => {
      if (controls && registered.current) controls.delete(registered.current);
      registered.current = undefined;
    },
    [controls, registered],
  );
};

/**
 * Whether `node` is inside a control registered with the enclosing `PanelNavigationProvider`.
 * Always `false` outside one. Internal.
 */
export const useIsInPanelNavigationControl = () => {
  const controls = useContext(PanelNavigationContext)?.controls;
  return useCallback(
    (node: EventTarget | null) => {
      // Not `instanceof Node`: an event target from another window, such as a pop-out, fails it.
      if (!controls || typeof (node as Node | null)?.nodeType !== 'number') return false;
      return Array.from(controls).some((control) => control.contains(node as Node));
    },
    [controls],
  );
};

// Callers number themselves when they first render. A view renders before the views nested in it,
// so the numbers order the entries outermost first, whatever order their effects add them in (a
// child's effect runs before its parent's).
let callerCount = 0;
const entryOrder = new WeakMap<PanelNavigationEntry, number>();
const getOrder = (entry: PanelNavigationEntry) => entryOrder.get(entry) ?? 0;

const replaceEntry = (
  entries: PanelNavigationEntry[],
  previous: PanelNavigationEntry | undefined,
  next: PanelNavigationEntry | undefined,
) => {
  const index = previous ? entries.indexOf(previous) : -1;
  if (index >= 0) {
    return next
      ? entries.map((entry, entryIndex) => (entryIndex === index ? next : entry))
      : entries.filter((_, entryIndex) => entryIndex !== index);
  }
  if (!next) return entries;
  const insertAt = entries.findIndex((entry) => getOrder(entry) > getOrder(next));
  return insertAt < 0
    ? [...entries, next]
    : [...entries.slice(0, insertAt), next, ...entries.slice(insertAt)];
};

/**
 * Adds `entry` to the panel's views while the caller is mounted and `entry` is defined, and removes
 * it on unmount or when it turns undefined. A changed entry keeps its place, and an entry added by a
 * component nested in another's comes after it, whichever is added first. Pass a memoized entry:
 * a new object on every render updates the store on every render. Does nothing outside a
 * `PanelNavigationProvider`.
 */
export const usePanelNavigationEntry = (entry: PanelNavigationEntry | undefined) => {
  const store = useContext(PanelNavigationContext)?.store;
  // The entry this caller has in the store, so a change replaces it in place.
  const [added] = useState<{ current?: PanelNavigationEntry }>(() => ({}));
  const [order] = useState(() => ++callerCount);

  useEffect(() => {
    if (!store) return;
    const previous = added.current;
    added.current = entry;
    if (previous === entry) return;
    if (entry) entryOrder.set(entry, order);
    store.next(({ entries }) => ({ entries: replaceEntry(entries, previous, entry) }));
  }, [added, entry, order, store]);

  useEffect(
    () => () => {
      if (!store || !added.current) return;
      const previous = added.current;
      added.current = undefined;
      store.next(({ entries }) => ({
        entries: replaceEntry(entries, previous, undefined),
      }));
    },
    [added, store],
  );
};

const activeEntrySelector = ({ entries }: PanelNavigationState) => ({
  activeEntry: entries[entries.length - 1],
});

/** The panel's last view, which its header shows, or `undefined` outside a provider or with none. */
export const useActivePanelNavigationEntry = (): PanelNavigationEntry | undefined => {
  const store = useContext(PanelNavigationContext)?.store;
  return useStateStore(store, activeEntrySelector)?.activeEntry;
};
