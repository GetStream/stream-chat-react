import React from 'react';
import { render, screen } from '@testing-library/react';

import { ColumnPortal } from '../ColumnPortal';

const DIALOG_TEST_ID = 'dialog';

const renderIn = (markup: (portal: React.ReactElement) => React.ReactElement) =>
  render(
    markup(
      <ColumnPortal isOpen>
        <div data-testid={DIALOG_TEST_ID} />
      </ColumnPortal>,
    ),
  );

const expectDialogIn = (columnTestId: string) =>
  expect(screen.getByTestId(DIALOG_TEST_ID).parentElement).toBe(
    screen.getByTestId(columnTestId),
  );

describe('ColumnPortal', () => {
  it('renders into the channel column it is opened from', () => {
    renderIn((portal) => (
      <>
        <div className='str-chat str-chat__channel' data-testid='first' />
        <div className='str-chat str-chat__channel' data-testid='second'>
          <footer>{portal}</footer>
        </div>
      </>
    ));

    expectDialogIn('second');
  });

  it('renders into the thread column inside a channel column', () => {
    renderIn((portal) => (
      <div className='str-chat str-chat__channel'>
        <div className='str-chat__thread' data-testid='thread'>
          <footer>{portal}</footer>
        </div>
      </div>
    ));

    expectDialogIn('thread');
  });

  it('renders into the closest theme root when custom classes replace the column class', () => {
    renderIn((portal) => (
      <div className='str-chat'>
        <div className='str-chat my-channel' data-testid='custom'>
          <footer>{portal}</footer>
        </div>
      </div>
    ));

    expectDialogIn('custom');
  });

  it('renders into the body outside the SDK elements', () => {
    renderIn((portal) => <footer>{portal}</footer>);

    expect(screen.getByTestId(DIALOG_TEST_ID).parentElement).toBe(document.body);
  });

  it('renders into the destination it is given', () => {
    render(
      <>
        <div data-testid='destination' />
        <div className='str-chat__channel'>
          <ColumnPortal
            getPortalDestination={() => screen.getByTestId('destination')}
            isOpen
          >
            <div data-testid={DIALOG_TEST_ID} />
          </ColumnPortal>
        </div>
      </>,
    );

    expectDialogIn('destination');
  });

  it('keeps its children mounted after it closes', () => {
    const dialog = <div data-testid={DIALOG_TEST_ID} />;
    const { rerender } = render(<ColumnPortal isOpen={false}>{dialog}</ColumnPortal>);
    expect(screen.queryByTestId(DIALOG_TEST_ID)).not.toBeInTheDocument();

    rerender(<ColumnPortal isOpen>{dialog}</ColumnPortal>);
    rerender(<ColumnPortal isOpen={false}>{dialog}</ColumnPortal>);

    expect(screen.getByTestId(DIALOG_TEST_ID)).toBeInTheDocument();
  });
});
