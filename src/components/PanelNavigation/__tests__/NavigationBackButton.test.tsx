import type React from 'react';
import { useMemo } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { NavigationBackButton } from '../NavigationBackButton';
import {
  PanelNavigationProvider,
  usePanelNavigationEntry,
} from '../../../context/PanelNavigationContext';
import { TranslationProvider } from '../../../context/TranslationContext';
import { mockTranslationContextValue } from '../../../mock-builders';
import { axe } from '../../../../axe-helper';

const Entry = ({ backLabel, onBack }: { backLabel?: string; onBack?: () => void }) => {
  const entry = useMemo(
    () => ({ backLabel, onBack, title: 'People' }),
    [backLabel, onBack],
  );
  usePanelNavigationEntry(entry);
  return null;
};

const renderButton = (children?: React.ReactNode) =>
  render(
    <TranslationProvider value={mockTranslationContextValue()}>
      <PanelNavigationProvider>
        <NavigationBackButton />
        {children}
      </PanelNavigationProvider>
    </TranslationProvider>,
  );

describe('NavigationBackButton', () => {
  afterEach(cleanup);

  it('renders nothing outside a provider', () => {
    const { container } = render(
      <TranslationProvider value={mockTranslationContextValue()}>
        <NavigationBackButton />
      </TranslationProvider>,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing with no entry, or an entry without onBack', () => {
    renderButton();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    cleanup();
    renderButton(<Entry />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it("calls the last entry's onBack, and takes focus when it appears", async () => {
    const onBack = vi.fn();
    const { container } = renderButton(<Entry onBack={onBack} />);

    const button = screen.getByRole('button', { name: 'Back' });
    expect(button).toHaveFocus();

    fireEvent.click(button);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("takes the entry's backLabel as its name", () => {
    renderButton(<Entry backLabel='Back to all results' onBack={vi.fn()} />);

    expect(
      screen.getByRole('button', { name: 'Back to all results' }),
    ).toBeInTheDocument();
  });
});
