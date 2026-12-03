import type { SearchSourceState, TextComposerState } from 'stream-chat';
import { useStateStore } from '../../../store';
import { useMessageComposerCommands } from '../../MessageComposer/hooks/useMessageComposerCommands';
import { useMessageComposerController } from '../../MessageComposer/hooks/useMessageComposerController';
import { hasEnabledCommandSuggestions } from '../SuggestionList/SuggestionList';

const textComposerStateSelector = ({ suggestions }: TextComposerState) => ({
  suggestions,
});

const searchSourceStateSelector = ({ items }: SearchSourceState) => ({
  hasItems: !!items?.length,
});

export const useSuggestionsOpen = () => {
  const { textComposer } = useMessageComposerController();
  const commands = useMessageComposerCommands();
  const { suggestions } = useStateStore(textComposer.state, textComposerStateSelector);
  const { hasItems = false } =
    useStateStore(suggestions?.searchSource.state, searchSourceStateSelector) ?? {};

  const suggestionsOpen =
    !!suggestions &&
    hasItems &&
    hasEnabledCommandSuggestions({ commands, type: suggestions.searchSource.type });

  return suggestionsOpen;
};
