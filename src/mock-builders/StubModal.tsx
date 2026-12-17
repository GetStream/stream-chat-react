import React from 'react';
import type { PropsWithChildren } from 'react';

import type { ModalProps } from '../components/Modal';

export const STUB_MODAL_TEST_ID = 'stub-modal';

export const StubModal = ({ children, open }: PropsWithChildren<ModalProps>) =>
  open ? <div data-testid={STUB_MODAL_TEST_ID}>{children}</div> : null;
