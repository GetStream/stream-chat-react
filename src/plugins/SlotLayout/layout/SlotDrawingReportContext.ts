import { createContext, useContext, useLayoutEffect } from 'react';

import type { SlotName } from '../layoutController/layoutControllerTypes';

/**
 * What a mounted component draws of a slot: its base alone, its top layer alone, or all of it, with
 * the base hidden under the layers.
 */
export type SlotDrawing = 'base' | 'topLayer' | 'all';

/**
 * Tells the workspace navigation what a component draws of a slot. Returns a function that
 * withdraws the report. Without a provider, slots report to no one.
 */
export type ReportSlotDrawing = (slot: SlotName, drawing: SlotDrawing) => () => void;

export const SlotDrawingReportContext = createContext<ReportSlotDrawing | undefined>(
  undefined,
);

/** Reports what the calling component draws of `slot` while it is mounted. */
export const useReportSlotDrawing = (drawing: SlotDrawing, slot?: SlotName) => {
  const reportSlotDrawing = useContext(SlotDrawingReportContext);

  useLayoutEffect(
    () => (slot ? reportSlotDrawing?.(slot, drawing) : undefined),
    [drawing, reportSlotDrawing, slot],
  );
};
