import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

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

  it('should mark the button busy and show the loading indicator while loading', () => {
    const { getByTestId } = render(
      <LoadMoreButton isLoading={true} onClick={() => null} />,
    );
    const button = getByTestId('load-more-button');

    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button.querySelector('.str-chat__loading-indicator')).toBeInTheDocument();
  });

  it('should not call onClick while loading', () => {
    const onClickMock = vi.fn();
    const { getByTestId } = render(
      <LoadMoreButton isLoading={true} onClick={onClickMock} />,
    );

    fireEvent.click(getByTestId('load-more-button'));

    expect(onClickMock).not.toHaveBeenCalled();
  });

  it('should keep focus on the button when loading starts', () => {
    const { rerender } = render(
      <LoadMoreButton isLoading={false} onClick={() => null} />,
    );
    const button = screen.getByRole('button', { name: 'Load more' });
    button.focus();

    rerender(<LoadMoreButton isLoading={true} onClick={() => null} />);

    expect(button).toHaveFocus();
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
  });

  it('should not mark the button busy or disabled while idle', () => {
    render(<LoadMoreButton isLoading={false} onClick={() => null} />);
    const button = screen.getByRole('button', { name: 'Load more' });

    expect(button).not.toHaveAttribute('aria-busy');
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('should name the button after custom children', () => {
    render(
      <LoadMoreButton isLoading={false} onClick={() => null}>
        {CUSTOM_LABEL}
      </LoadMoreButton>,
    );
    const button = screen.getByRole('button', { name: CUSTOM_LABEL });

    expect(button).not.toHaveAttribute('aria-label');
  });

  it('should keep the default accessible name while loading', () => {
    render(<LoadMoreButton isLoading={true} onClick={() => null} />);

    expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();
    expect(
      within(screen.getByTestId('load-more-button')).getByText('Load more'),
    ).toHaveStyle({ clip: 'rect(0, 0, 0, 0)', position: 'absolute' });
  });

  it('should keep the custom children as the accessible name while loading', () => {
    render(
      <LoadMoreButton isLoading={true} onClick={() => null}>
        {CUSTOM_LABEL}
      </LoadMoreButton>,
    );

    expect(screen.getByRole('button', { name: CUSTOM_LABEL })).toBeInTheDocument();
  });

  describe.each([
    ['idle', false],
    ['loading', true],
  ])('accessible name while %s', (_, isLoading) => {
    const renderButton = (props: Partial<LoadMoreButtonProps>) =>
      render(<LoadMoreButton isLoading={isLoading} onClick={() => null} {...props} />);

    const FormattedLabel = () => <strong>{CUSTOM_LABEL}</strong>;

    it.each<[string, React.ReactNode]>([
      ['an unnamed icon', <svg key='icon' />],
      [
        'a hidden icon font',
        <span aria-hidden='true' key='icon-font'>
          expand_more
        </span>,
      ],
      ['a decorative image', <img alt='' key='image' src='/arrow.svg' />],
    ])('should be "Load more" for %s', async (__, children) => {
      const { container } = renderButton({ children });

      expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it.each<[string, React.ReactNode]>([
      ['a component that renders text', <FormattedLabel key='component' />],
      ['an image with alt text', <img alt={CUSTOM_LABEL} key='image' src='/a.svg' />],
      ['a labelled icon', <svg aria-label={CUSTOM_LABEL} key='icon' role='img' />],
    ])('should come from %s', (__, children) => {
      renderButton({ children });
      const button = screen.getByRole('button', { name: CUSTOM_LABEL });

      expect(button).not.toHaveAttribute('aria-label');
    });

    it('should be the aria-label when one is given', () => {
      renderButton({ 'aria-label': CUSTOM_LABEL, children: <svg /> });

      expect(screen.getByRole('button', { name: CUSTOM_LABEL })).toBeInTheDocument();
    });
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

  it('should have no axe violations while idle', async () => {
    const { container } = render(
      <LoadMoreButton isLoading={false} onClick={() => null} />,
    );

    expect(await axe(container)).toHaveNoViolations();
  });

  it('should have no axe violations while loading', async () => {
    const { container } = render(
      <LoadMoreButton isLoading={true} onClick={() => null} />,
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});
