import type { TranscriptOverflow, TranscriptOverflowParams } from '../types';

export const getTranscriptOverflow = ({
  collapsedCharacterLimit,
  expandedCharacterLimit,
  text,
}: TranscriptOverflowParams): TranscriptOverflow => {
  const { length } = text.trim();

  const overflow = {
    exceedsExpandedLimit: length > expandedCharacterLimit,
    isCollapsible: length > collapsedCharacterLimit,
  };

  return overflow;
};
