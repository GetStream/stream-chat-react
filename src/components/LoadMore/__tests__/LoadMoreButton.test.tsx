import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { LoadMoreButton } from '../LoadMoreButton';
import type { LoadMoreButtonProps } from '../LoadMoreButton';
import { TranslationProvider, WithComponents } from '../../../context';
import { mockTranslationContextValue } from '../../../mock-builders';
import { axe } from '../../../../axe-helper';

const CUSTOM_LABEL = 'Show older drafts';

describe('LoadMoreButton', () => {
  afterEach(cleanup);

  it('should render component with default props', () => {
    const { container, getByTestId } = render(
      <TranslationProvider value={mockTranslationContextValue()}>
        <LoadMoreButton isLoading={false} onClick={() => null} />
      </TranslationProvider>,
    );
    const wrapper = container.querySelector('.str-chat__load-more-button');
    expect(wrapper).toBeInTheDocument();

    const button = getByTestId('load-more-button');
    expect(button).toBeInTheDocument();
    expect(button).toHaveClass('str-chat__button');
    expect(screen.getByRole('button', { name: 'Load more' })).toBe(button);
    expect(button).not.toHaveAttribute('aria-label');
    expect(button.textContent).toContain('Load more');
  });

  it('should trigger onClick function when clicked', () => {
    const onClickMock = vi.fn();
    const { getByTestId } = render(
      <LoadMoreButton isLoading={false} onClick={onClickMock} />,
    );

    fireEvent.click(getByTestId('load-more-button'));

    expect(onClickMock).toHaveBeenCalledTimes(1);
  });

  it('should stay focused, busy and inactive while loading', () => {
    const onClick = vi.fn();
    const { rerender } = render(<LoadMoreButton isLoading={false} onClick={onClick} />);
    const button = screen.getByTestId('load-more-button');
    expect(button).not.toHaveAttribute('aria-busy');
    expect(button).not.toHaveAttribute('aria-disabled');
    button.focus();

    rerender(<LoadMoreButton isLoading={true} onClick={onClick} />);
    fireEvent.click(button);

    expect(button).toHaveFocus();
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button.querySelector('.str-chat__loading-indicator')).toBeInTheDocument();
    expect(onClick).not.toHaveBeenCalled();
  });

  it.each<[string, string, Partial<LoadMoreButtonProps>]>([
    ['Load more', 'no children', {}],
    ['Load more', 'an unnamed icon', { children: <svg /> }],
    [
      'Load more',
      'a hidden icon font',
      { children: <span aria-hidden='true'>expand_more</span> },
    ],
    ['Load more', 'a decorative image', { children: <img alt='' src='/arrow.svg' /> }],
    [CUSTOM_LABEL, 'text', { children: CUSTOM_LABEL }],
    [
      CUSTOM_LABEL,
      'an image with alt text',
      { children: <img alt={CUSTOM_LABEL} src='/a.svg' /> },
    ],
    [
      CUSTOM_LABEL,
      'a labelled icon',
      { children: <svg aria-label={CUSTOM_LABEL} role='img' /> },
    ],
    [CUSTOM_LABEL, 'an aria-label', { 'aria-label': CUSTOM_LABEL, children: <svg /> }],
  ])('should be named "%s" by %s, also while loading', (name, _, props) => {
    const { rerender } = render(<LoadMoreButton onClick={() => null} {...props} />);
    expect(screen.getByRole('button', { name })).toBeInTheDocument();

    rerender(<LoadMoreButton isLoading onClick={() => null} {...props} />);
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('should follow children that change between text and an icon', () => {
    const { rerender } = render(
      <LoadMoreButton onClick={() => null}>{CUSTOM_LABEL}</LoadMoreButton>,
    );
    rerender(
      <LoadMoreButton onClick={() => null}>
        <svg />
      </LoadMoreButton>,
    );
    expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();

    rerender(<LoadMoreButton onClick={() => null}>{CUSTOM_LABEL}</LoadMoreButton>);
    expect(screen.getByRole('button', { name: CUSTOM_LABEL })).toBeInTheDocument();
  });

  it('should render the LoadingIndicator from ComponentContext while loading', () => {
    const CustomLoadingIndicator = () => <div data-testid='custom-loading-indicator' />;
    const { container, getByTestId } = render(
      <WithComponents overrides={{ LoadingIndicator: CustomLoadingIndicator }}>
        <LoadMoreButton isLoading={true} onClick={() => null} />
      </WithComponents>,
    );
    expect(getByTestId('custom-loading-indicator')).toBeInTheDocument();
    expect(
      container.querySelector('.str-chat__loading-indicator'),
    ).not.toBeInTheDocument();
  });

  it('should display children', () => {
    const { getByText } = render(
      <LoadMoreButton isLoading={false} onClick={() => null}>
        Test Button
      </LoadMoreButton>,
    );

    expect(getByText('Test Button')).toBeInTheDocument();
  });

  it('should have no axe violations while idle and while loading', async () => {
    const { container, rerender } = render(<LoadMoreButton onClick={() => null} />);
    expect(await axe(container)).toHaveNoViolations();

    rerender(<LoadMoreButton isLoading onClick={() => null} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
