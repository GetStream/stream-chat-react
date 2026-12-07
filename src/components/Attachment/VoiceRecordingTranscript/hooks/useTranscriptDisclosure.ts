import { useCallback, useState } from 'react';

import { getTranscriptOverflow } from '../utils';

export const useTranscriptDisclosure = (
  text: string,
  collapsedCharacterLimit: number,
  expandedCharacterLimit: number,
) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isFullTranscriptOpen, setIsFullTranscriptOpen] = useState(false);

  const { exceedsExpandedLimit, isCollapsible } = getTranscriptOverflow(
    text,
    collapsedCharacterLimit,
    expandedCharacterLimit,
  );
  const isClamped = isCollapsible && !isExpanded;
  const isCapped = isExpanded && exceedsExpandedLimit;

  const toggleExpanded = useCallback(() => setIsExpanded((expanded) => !expanded), []);
  const openFullTranscript = useCallback(() => setIsFullTranscriptOpen(true), []);
  const closeFullTranscript = useCallback(() => setIsFullTranscriptOpen(false), []);

  const disclosure = {
    closeFullTranscript,
    exceedsExpandedLimit,
    isCapped,
    isClamped,
    isCollapsible,
    isExpanded,
    isFullTranscriptOpen,
    openFullTranscript,
    toggleExpanded,
  };

  return disclosure;
};
