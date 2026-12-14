import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as sass from 'sass';

const compile = (relativePath: string) =>
  sass.compile(path.resolve(__dirname, relativePath)).css;

// The stylesheet is compiled so that the assertions run against the CSS consumers receive.
describe('RTL-aware styling', () => {
  const sectionNavigatorCss = compile('../styling/SectionNavigator.scss');

  it('draws the navigation divider on the inline end so it stays next to the content in RTL', () => {
    expect(sectionNavigatorCss).toContain('border-inline-end: 1px solid');
    expect(sectionNavigatorCss).not.toMatch(/border-right/);
  });

  it('slides the navigation drawer out towards the inline start edge in RTL', () => {
    expect(sectionNavigatorCss).toMatch(
      /\[dir=rtl\] \.str-chat__section-navigator__navigation-drawer \{\s*transform: translateX\(100%\);/,
    );
    // the open state must still win over the RTL closed state
    expect(
      sectionNavigatorCss.indexOf(
        '[dir=rtl] .str-chat__section-navigator__navigation-drawer',
      ),
    ).toBeLessThan(
      sectionNavigatorCss.indexOf(
        '.str-chat__section-navigator__navigation-overlay--open .str-chat__section-navigator__navigation-drawer',
      ),
    );
  });

  it('aligns command details and poll vote counts logically', () => {
    const commandsMenuCss = compile(
      '../../../../components/MessageComposer/styling/CommandsMenu.scss',
    );
    const pollOptionListCss = compile(
      '../../../../components/Poll/styling/PollOptionList.scss',
    );

    expect(commandsMenuCss).not.toMatch(/text-align: (left|right)/);
    expect(pollOptionListCss).not.toMatch(/text-align: (left|right)/);
  });
});
