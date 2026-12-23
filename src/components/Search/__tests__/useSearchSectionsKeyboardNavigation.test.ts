import { renderHook } from '@testing-library/react';
import type { KeyboardEvent } from 'react';

import { useSearchSectionsKeyboardNavigation } from '../hooks/useSearchSectionsKeyboardNavigation';

const makeEvent = (key: string) =>
  ({
    currentTarget: document.body,
    key,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  }) as unknown as KeyboardEvent<HTMLElement>;

/** A section with a heading control ("See all" or "Try again") and `optionCount` options. */
const addSection = (
  container: HTMLElement,
  type: string,
  optionCount: number,
  controlClass = 'str-chat__search-section__see-all',
) => {
  const section = document.createElement('section');
  section.setAttribute('data-search-section-type', type);
  const control = document.createElement('button');
  control.className = controlClass;
  control.textContent = `control ${type}`;
  section.appendChild(control);
  const options = Array.from({ length: optionCount }, (_, index) => {
    const option = document.createElement('button');
    option.setAttribute('role', 'option');
    option.textContent = `${type} ${index}`;
    section.appendChild(option);
    return option;
  });
  container.appendChild(section);
  return { control, options };
};

describe('useSearchSectionsKeyboardNavigation', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  const render = () =>
    renderHook(() => useSearchSectionsKeyboardNavigation({ current: container })).result
      .current;

  it('roves the options across sections with the arrow keys, Home and End', () => {
    const users = addSection(container, 'users', 2);
    const channels = addSection(container, 'channels', 2);
    const { onKeyDown } = render();

    users.options[1].focus();
    onKeyDown(makeEvent('ArrowDown'));
    expect(document.activeElement).toBe(channels.options[0]);

    onKeyDown(makeEvent('ArrowUp'));
    expect(document.activeElement).toBe(users.options[1]);

    onKeyDown(makeEvent('End'));
    expect(document.activeElement).toBe(channels.options[1]);

    onKeyDown(makeEvent('Home'));
    expect(document.activeElement).toBe(users.options[0]);
  });

  it("moves Down from a section's control to its first option", () => {
    addSection(container, 'users', 2);
    const channels = addSection(container, 'channels', 2);
    const { onKeyDown } = render();

    channels.control.focus();
    const event = makeEvent('ArrowDown');
    onKeyDown(event);

    expect(document.activeElement).toBe(channels.options[0]);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("moves Down from a failed section's Try again to the next section's first option", () => {
    const failed = addSection(
      container,
      'users',
      0,
      'str-chat__search-section__retry-button',
    );
    const channels = addSection(container, 'channels', 2);
    const { onKeyDown } = render();

    failed.control.focus();
    onKeyDown(makeEvent('ArrowDown'));

    expect(document.activeElement).toBe(channels.options[0]);
  });

  it("moves Up from a section's control to the previous section's last option", () => {
    const users = addSection(container, 'users', 3);
    const channels = addSection(container, 'channels', 2);
    const { onKeyDown } = render();

    channels.control.focus();
    onKeyDown(makeEvent('ArrowUp'));

    expect(document.activeElement).toBe(users.options[2]);
  });

  it("leaves Up from the first section's control to the browser", () => {
    const users = addSection(container, 'users', 2);
    const { onKeyDown } = render();

    users.control.focus();
    const event = makeEvent('ArrowUp');
    onKeyDown(event);

    expect(document.activeElement).toBe(users.control);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
