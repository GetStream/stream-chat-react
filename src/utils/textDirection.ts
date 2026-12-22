/**
 * Whether the element lays out right to left. Reads the computed `direction`, so it follows a
 * `dir` attribute on the element or any ancestor, as well as the CSS `direction` property.
 */
export const isRightToLeft = (element: Element) =>
  window.getComputedStyle(element).direction === 'rtl';

/**
 * Value of the `dir` attribute for an element that shows user-written text. With `auto` the browser
 * takes the direction from the first letter of the text, not from the app: Arabic text reads right
 * to left even in a left-to-right app. Without any letter `auto` would fall back to left to right,
 * so such text (`123`, an emoji) gets no `dir` and follows the app.
 */
export const getTextDirAttribute = (text: string) =>
  /\p{L}/u.test(text) ? 'auto' : undefined;
