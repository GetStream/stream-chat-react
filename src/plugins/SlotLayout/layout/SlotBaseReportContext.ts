import { createContext } from 'react';

/**
 * Tells a layout whether a slot's base renders anything: `true` or `false` while the base is
 * mounted, `undefined` once it unmounts. A slot's binding alone cannot say, because its renderer
 * runs inside the slot and may return nothing. Without a provider, slots report to no one.
 */
export type ReportSlotBase = (
  slot: string,
  rendersSomething: boolean | undefined,
) => void;

export const SlotBaseReportContext = createContext<ReportSlotBase | undefined>(undefined);
