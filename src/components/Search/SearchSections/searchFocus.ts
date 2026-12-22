const OPTION_SELECTOR = '[role="option"]';

/** The default `SearchBar`'s field, else the first field of a custom one. */
export const getSearchField = (container: HTMLElement | null | undefined) =>
  container?.querySelector<HTMLInputElement>('.str-chat__search-bar__input') ??
  container?.querySelector<HTMLInputElement>('input') ??
  null;

/** Focuses the search field with the caret at the end of its text. */
export const focusSearchField = (container: HTMLElement | null | undefined) => {
  const field = getSearchField(container);
  if (!field) return false;
  field.focus();
  const end = field.value.length;
  try {
    field.setSelectionRange(end, end);
  } catch {
    // Some input types don't support a selection.
  }
  return true;
};

/** The section of the sections view that shows `type`'s results. */
export const getSectionElement = (
  container: HTMLElement | null | undefined,
  type: string,
) =>
  Array.from(
    container?.querySelectorAll<HTMLElement>('[data-search-section-type]') ?? [],
  ).find((section) => section.dataset.searchSectionType === type) ?? null;

export const getSectionOptions = (section: HTMLElement | null | undefined) =>
  Array.from(section?.querySelectorAll<HTMLElement>(OPTION_SELECTOR) ?? []);

/**
 * Moves focus to the first of the targets that exists: each of `targets` in order, then the
 * section's first option, its heading, and the search field.
 */
export const focusFirstAvailable = ({
  container,
  section,
  targets = [],
}: {
  container: HTMLElement | null | undefined;
  section: HTMLElement | null | undefined;
  targets?: Array<HTMLElement | null | undefined>;
}) => {
  const target =
    targets.find((element) => element?.isConnected) ??
    getSectionOptions(section)[0] ??
    section?.querySelector<HTMLElement>('.str-chat__search-section__title') ??
    null;
  if (target) {
    target.focus();
    return;
  }
  focusSearchField(container);
};

/**
 * Whether focus is still where an action left it: inside `element`, or on the page body, where it
 * lands when the focused button unmounts. A focus move after a retry needs this, so it doesn't take
 * focus from where the user went meanwhile.
 */
export const isFocusInOrLost = (element: HTMLElement | null | undefined) => {
  const active = document.activeElement;
  return !active || active === document.body || !!element?.contains(active);
};
