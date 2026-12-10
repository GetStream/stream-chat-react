import { useMessageComposerController } from './useMessageComposerController';
import { useStateStore } from '../../../store';

export const useMessageContentIsEmpty = () => {
  const messageComposer = useMessageComposerController();
  useStateStore(messageComposer.editingAuditState);
  return messageComposer.contentIsEmpty;
};
