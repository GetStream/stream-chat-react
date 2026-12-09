import { useMessageComposerController } from './useMessageComposerController';
import { useStateStore } from '../../../store';

export const useMessageComposerHasSendableData = () => {
  const messageComposer = useMessageComposerController();
  useStateStore(messageComposer.editingAuditState);
  return messageComposer.hasSendableData;
};
