import type { StateStore } from '@stream-io/state-store';

import type { ChatView } from '../ChatView';

export type SlotName = string;
export type LayoutView = ChatView;

/** What a slot shows: `payload` is rendered in it and the optional `key` identifies duplicates. */
export type LayoutSlotBinding = {
  key?: string;
  payload: unknown;
};

export type LayoutSlotMeta = {
  occupiedAt?: number;
};

export type ChatViewLayoutViewState = {
  availableSlots: SlotName[];
  hiddenSlots: Record<SlotName, boolean | undefined>;
  slotBindings: Record<SlotName, LayoutSlotBinding | undefined>;
  /**
   * Per-slot back history, oldest first: an open that replaces a slot's binding adds the replaced
   * one. When the built-in layout controller adds an entry, it keeps the newest 50.
   */
  slotHistory: Record<SlotName, LayoutSlotBinding[] | undefined>;
  /**
   * Per-slot forward history, filled by `goBack` with the next binding last. When the built-in
   * layout controller adds an entry, it keeps the newest 50.
   */
  slotForwardHistory: Record<SlotName, LayoutSlotBinding[] | undefined>;
  /**
   * Per-slot layers stacked above the base `slotBindings[slot]`, bottom layer first. While a slot
   * has layers, its base and every layer stay mounted and only the topmost is visible, so revealing
   * a lower layer restores its state (e.g. a thread's scroll position). The base remounts when the
   * first layer is pushed and when the last is popped. Left out of serialization: a reload
   * restores only the base bindings.
   */
  slotLayers?: Record<SlotName, LayoutSlotBinding[] | undefined>;
  slotMeta: Record<SlotName, LayoutSlotMeta | undefined>;
  slotNames?: SlotName[];
};

/** Slot state of one view's layout; each view keeps its own. */
export type LayoutRuntimeState = ChatViewLayoutViewState;

export type ChatViewLayoutState = {
  activeView: ChatView;
  layouts?: Partial<Record<ChatView, LayoutRuntimeState>>;
};

export type ResolveTargetSlotArgs = {
  activeViewState: ChatViewLayoutViewState;
  binding: LayoutSlotBinding;
  requestedSlot?: SlotName;
  state: ChatViewLayoutState;
};

/**
 * What happens when an open would make an entity the base of a slot while another available slot of
 * the view has it as its base: `allow` shows it in both, `move` empties the other slot, layers
 * included, `reject` leaves the layout as it is. Opening it as a layer, or into the slot whose base
 * it already is, is not a duplicate.
 */
export type DuplicateEntityPolicy = 'allow' | 'move' | 'reject';

/**
 * The layout before the open changes it. `activeViewState` and `state.activeView` are those of the
 * view the entity would open in, which may not be on screen yet.
 */
export type ResolveDuplicateEntityArgs = {
  activeViewState: ChatViewLayoutViewState;
  binding: LayoutSlotBinding;
  existingSlot: SlotName;
  requestedSlot?: SlotName;
  state: ChatViewLayoutState;
};

export type ResolveDuplicateEntity = (
  args: ResolveDuplicateEntityArgs,
) => DuplicateEntityPolicy;

export type ResolveTargetSlot = (args: ResolveTargetSlotArgs) => SlotName | null;

export type OpenResult =
  | { slot: SlotName; status: 'opened' }
  | { replaced: LayoutSlotBinding; slot: SlotName; status: 'replaced' }
  | { slot: SlotName; status: 'layered' }
  | { reason: 'duplicate-binding' | 'no-available-slot'; status: 'rejected' };

export type OpenOptions = {
  /**
   * The policy already resolved for this open, e.g. with `getDuplicatePolicy`, applied if the
   * binding is a duplicate. Left out, the controller resolves it.
   */
  duplicateEntityPolicy?: DuplicateEntityPolicy;
  targetSlot?: SlotName;
};

export type GetDuplicatePolicyOptions = {
  /** The slot the entity would open into. */
  targetSlot: SlotName;
  /** The view it would open in, which may not be the active one. */
  view: LayoutView;
};

export type OpenViewOptions = {
  slot?: SlotName;
};

export type SerializedLayoutSlotBinding = {
  key?: string;
  payload: unknown;
};

export type SerializedLayoutRuntimeState = {
  availableSlots: SlotName[];
  hiddenSlots: Record<SlotName, boolean | undefined>;
  slotBindings: Record<SlotName, SerializedLayoutSlotBinding | undefined>;
  slotForwardHistory: Record<SlotName, SerializedLayoutSlotBinding[] | undefined>;
  slotHistory: Record<SlotName, SerializedLayoutSlotBinding[] | undefined>;
  slotMeta: Record<SlotName, LayoutSlotMeta | undefined>;
  slotNames?: SlotName[];
};

export type ChatViewLayoutSnapshot = {
  activeView: LayoutView;
  layouts: Partial<Record<ChatView, SerializedLayoutRuntimeState>>;
};

export type SerializeLayoutEntityBinding = (
  binding: LayoutSlotBinding,
) => SerializedLayoutSlotBinding | undefined;

export type DeserializeLayoutEntityBinding = (
  binding: SerializedLayoutSlotBinding,
) => LayoutSlotBinding | undefined;

export type SerializeLayoutStateOptions = {
  /**
   * The most entries saved for each slot's back and forward history, the newest kept, before
   * `serializeEntityBinding` runs; an entry it leaves out still counts, and `0` saves none.
   * Defaults to 50, which a negative or invalid value also gets; a fraction is rounded down.
   */
  historyLimit?: number;
  serializeEntityBinding?: SerializeLayoutEntityBinding;
};

export type RestoreLayoutStateOptions = {
  deserializeEntityBinding?: DeserializeLayoutEntityBinding;
  /**
   * The most entries restored for each slot's back and forward history, the newest kept, before
   * `deserializeEntityBinding` runs; an entry it leaves out still counts, and `0` restores none.
   * Defaults to 50, which a negative or invalid value also gets; above 50, the built-in layout
   * controller cuts a list to the newest 50 when it next adds an entry to that list.
   */
  historyLimit?: number;
};

/**
 * Initial layout state. Per-view runtime fields (e.g. `availableSlots`, `slotBindings`) may also
 * sit at the top level; they seed the active view's layout unless `layouts[activeView]` is given.
 */
export type CreateLayoutControllerInitialState = Partial<ChatViewLayoutState> &
  Partial<LayoutRuntimeState>;

export type CreateLayoutControllerOptions = {
  duplicateEntityPolicy?: DuplicateEntityPolicy;
  initialState?: CreateLayoutControllerInitialState;
  resolveDuplicateEntity?: ResolveDuplicateEntity;
  state?: StateStore<ChatViewLayoutState>;
};

/**
 * Holds a `ChatView`'s layout state (views, slot bindings, layers, history) and changes it on
 * request. Slot methods such as `bind` and `pushLayer` act on the slot they are given;
 * `openInLayout` also applies the duplicate-entity policy, which can clear another slot
 * holding the entity. Choosing the slot for an entity, and what to close around it, is up to the
 * navigation layer (`useChatViewNavigation()`).
 */
export type LayoutController = {
  bind: (slot: SlotName, binding: LayoutSlotBinding) => void;
  /**
   * The policy for opening `binding` into `targetSlot`, or `undefined` when it would not be a
   * duplicate. Must not change the layout: navigation asks before it changes anything, so a rejected
   * open leaves the layout as it is. Without this method, a rejection in `openInLayout` comes after
   * the view has switched and threads have closed.
   */
  getDuplicatePolicy?: (
    binding: LayoutSlotBinding,
    options: GetDuplicatePolicyOptions,
  ) => DuplicateEntityPolicy | undefined;
  /** Pushes a binding onto the top of `slot`'s layer stack. */
  pushLayer: (slot: SlotName, binding: LayoutSlotBinding) => void;
  /** Pops the top layer of `slot`. Does nothing when it has none. */
  popLayer: (slot: SlotName) => void;
  release: (slot: SlotName) => void;
  setAvailableSlots: (slots: SlotName[]) => void;
  setSlotNames: (slots?: SlotName[]) => void;
  goBack: (slot: SlotName) => void;
  goForward: (slot: SlotName) => void;
  hide: (slot: SlotName) => void;
  openInLayout: (binding: LayoutSlotBinding, options?: OpenOptions) => OpenResult;
  openView: (view: LayoutView, options?: OpenViewOptions) => void;
  setActiveView: (next: ChatView) => void;
  state: StateStore<ChatViewLayoutState>;
  unhide: (slot: SlotName) => void;
};
