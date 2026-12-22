/**
 * Whether the element lays out right to left. Reads the computed `direction`, so it follows a
 * `dir` attribute on the element or any ancestor, as well as the CSS `direction` property.
 */
export const isRightToLeft = (element: Element) =>
  window.getComputedStyle(element).direction === 'rtl';
