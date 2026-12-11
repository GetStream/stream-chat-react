import React from 'react';

import { cleanup, render, screen } from '@testing-library/react';

import { EmptyStateIndicator } from '../EmptyStateIndicator';
import { axe } from '../../../../axe-helper';

afterEach(cleanup);

describe('EmptyStateIndicator', () => {
  it('should render with default props', () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => null);
    const { container } = render(<EmptyStateIndicator />);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          No items exist
        </p>
      </div>
    `);
  });

  it('should display correct text when listType is message', () => {
    render(<EmptyStateIndicator listType='message' />);
    expect(
      screen.queryByText('Send a message to start the conversation'),
    ).toBeInTheDocument();
  });

  it('should display custom message text when provided', () => {
    render(
      <EmptyStateIndicator
        listType='message'
        messageText='Select a thread to continue the conversation'
      />,
    );
    expect(
      screen.queryByText('Select a thread to continue the conversation'),
    ).toBeInTheDocument();
  });

  it('should display correct text when listType is channel', () => {
    render(<EmptyStateIndicator listType='channel' />);
    expect(screen.queryByText('No conversations yet')).toBeInTheDocument();
  });

  // Neither list renders its empty state inside a list element, so the text carries no list role.
  it.each(['channel', 'message'] as const)(
    'renders the %s empty state without accessibility violations',
    async (listType) => {
      const { container } = render(<EmptyStateIndicator listType={listType} />);
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    },
  );

  it('should return null if listType is thread', () => {
    const { container } = render(<EmptyStateIndicator listType='thread' />);
    expect(container).toBeEmptyDOMElement();
  });

  it('should display correct text when no listType is provided', () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => null);
    render(<EmptyStateIndicator />);
    expect(screen.getByText('No items exist')).toBeInTheDocument();
  });
});
