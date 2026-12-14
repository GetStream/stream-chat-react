import type React from 'react';
import { useMessageComposerHasSendableData } from './hooks';
import { useComponentContextIcons, useTranslationContext } from '../../context';
import { Button } from '../Button';

export type SendButtonProps = {
  sendMessage: (event: React.BaseSyntheticEvent) => void;
} & React.ComponentProps<'button'>;

export const SendButton = ({ children, sendMessage, ...rest }: SendButtonProps) => {
  const { IconSend } = useComponentContextIcons();
  const { t } = useTranslationContext();
  const hasSendableData = useMessageComposerHasSendableData();
  return (
    <Button
      appearance='solid'
      aria-label={t('messageComposer.sendButton.send.ariaLabel', 'Send')}
      circular
      className='str-chat__send-button'
      data-testid='send-button'
      disabled={!hasSendableData}
      onClick={sendMessage}
      size='sm'
      variant='primary'
      {...rest}
    >
      {children ?? <IconSend />}
    </Button>
  );
};
