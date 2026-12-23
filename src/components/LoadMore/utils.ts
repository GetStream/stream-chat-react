const NAMED_DESCENDANT_SELECTOR =
  '[alt]:not([alt=""]), [aria-label]:not([aria-label=""]), [aria-labelledby], [title]:not([title=""])';

export const hasAccessibleText = (element: Element) => {
  const exposedContent = element.cloneNode(true) as Element;
  exposedContent
    .querySelectorAll('[aria-hidden="true"], [hidden]')
    .forEach((hiddenElement) => hiddenElement.remove());

  return (
    !!exposedContent.textContent?.trim() ||
    !!exposedContent.querySelector(NAMED_DESCENDANT_SELECTOR)
  );
};
