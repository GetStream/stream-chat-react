import React from 'react';

import { cleanup, render } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { axe } from '../../../../axe-helper';

import { UserItem } from '../SuggestionList';
import { WithComponents } from '../../../context';

afterEach(cleanup);

describe('UserItem', () => {
  it('should render component with default props', () => {
    const { container } = render(<UserItem entity={fromPartial({})} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('should render username if provided', async () => {
    const { container, getByText } = render(
      <div role='menu'>
        <UserItem
          entity={{
            name: 'Frits Sissing',
            tokenizedDisplayName: { parts: ['Frits Sissin', 'g'], token: 'g' },
          }}
        />
      </div>,
    );
    expect(getByText('Frits Sissin')).toBeInTheDocument();
    expect(getByText('g')).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('hides the decorative avatar from assistive tech (no fallback-initials noise)', () => {
    const { getByTestId } = render(
      <div role='listbox'>
        <UserItem
          entity={{
            name: 'Frits Sissing',
            tokenizedDisplayName: { parts: ['Frits Sissin', 'g'], token: 'g' },
          }}
        />
      </div>,
    );
    // The avatar and its fallback initials must not contribute to the option's name.
    expect(getByTestId('avatar')).toHaveAttribute('aria-hidden', 'true');
  });

  it("does not use the user's id as the avatar's DOM id", () => {
    const { container, getByTestId } = render(
      <div role='listbox'>
        <UserItem
          entity={{
            id: '123',
            name: 'Frits Sissing',
            tokenizedDisplayName: { parts: ['Frits Sissin', 'g'], token: 'g' },
          }}
        />
      </div>,
    );

    expect(getByTestId('avatar')).not.toHaveAttribute('id');
    expect(container.querySelector('[id="123"]')).toBeNull();
  });

  it('passes the extra fields of a custom extractDisplayInfo to the avatar', () => {
    const { getByTestId } = render(
      <WithComponents
        overrides={{
          extractDisplayInfo: ({ user }) => ({
            id: user?.id,
            initials: 'QZ',
            userName: user?.name,
          }),
        }}
      >
        <div role='listbox'>
          <UserItem
            entity={{
              id: '123',
              name: 'Frits Sissing',
              tokenizedDisplayName: { parts: ['Frits Sissin', 'g'], token: 'g' },
            }}
          />
        </div>
      </WithComponents>,
    );

    expect(getByTestId('avatar-fallback')).toHaveTextContent('QZ');
  });

  it('should render profile picture if provided', async () => {
    const { container, getByTestId } = render(
      <div role='menu'>
        <UserItem
          entity={{
            id: '123',
            image: 'frits.jpg',
            name: 'Frits Sissing',
            tokenizedDisplayName: { parts: ['F', 'rits Sissing'], token: 'f' },
          }}
        />
      </div>,
    );
    expect(getByTestId('avatar-img')).toHaveAttribute('src', 'frits.jpg');
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
