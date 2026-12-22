import { useEffect, useState } from 'react';
import { MessageMarkPaginator, nsToDate } from 'stream-chat';
import type { MessageMarkWithUserResponse, PaginatorState } from 'stream-chat';
import {
  asDynamicKey,
  Avatar,
  DialogAnchor,
  InfiniteScrollPaginator,
  MessageMark,
  useChatContext,
  useDialogIsOpen,
  useMessageContext,
  useNearestDialogManagerContext,
  useStateStore,
  useTranslationContext,
} from 'stream-chat-react';

const PLAYED_MARK_TYPE = 'played';
const PLAYED_BY_PAGE_SIZE = 100;

const playedByListSelector = ({
  hasMoreTail,
  isLoading,
  items,
}: PaginatorState<MessageMarkWithUserResponse>) => ({ hasMoreTail, isLoading, items });

const usePlayedByPaginator = (messageId: string) => {
  const { client } = useChatContext();
  const [paginator, setPaginator] = useState<MessageMarkPaginator>();

  useEffect(() => {
    const registered = client.messageMarks.registerPaginator({
      paginator: new MessageMarkPaginator(client, {
        filter: { type: PLAYED_MARK_TYPE },
        messageId,
        paginatorOptions: { pageSize: PLAYED_BY_PAGE_SIZE },
      }),
    });
    const release = registered.activate();
    setPaginator(registered);
    void registered.toTail();

    return () => {
      release();
      client.messageMarks.removePaginator(registered);
    };
  }, [client, messageId]);

  return paginator;
};

const PlayedByItem = ({ mark }: { mark: MessageMarkWithUserResponse }) => {
  const { t } = useTranslationContext();

  const { created_at, user } = mark;
  const userName = user.name || user.id;
  const playedAt = nsToDate(created_at);

  return (
    <li className='app__played-by__item'>
      <Avatar imageUrl={user.image} size='md' userName={userName} />
      <span className='app__played-by__name'>{userName}</span>
      <time className='app__played-by__time' dateTime={playedAt.toISOString()}>
        {t('timestamp.MessageTimestamp', { timestamp: playedAt })}
      </time>
    </li>
  );
};

const PlayedByList = ({ paginator }: { paginator: MessageMarkPaginator }) => {
  const { t } = useTranslationContext();

  const {
    hasMoreTail,
    isLoading,
    items = [],
  } = useStateStore(paginator.state, playedByListSelector);

  return (
    <InfiniteScrollPaginator
      className='app__played-by__list'
      loadNextOnScrollToBottom={paginator.toTailDebounced}
    >
      <ul>
        {items.map((mark) => (
          <PlayedByItem key={mark.user.id} mark={mark} />
        ))}
      </ul>
      {isLoading && (
        <div className='app__played-by__status'>
          {t(asDynamicKey('viteExample.playedBy.loading.text'), 'Loading…')}
        </div>
      )}
      {!isLoading && !hasMoreTail && !items.length && (
        <div className='app__played-by__status'>
          {t(asDynamicKey('viteExample.playedBy.empty.text'), 'No one played it yet')}
        </div>
      )}
    </InfiniteScrollPaginator>
  );
};

const PlayedByContent = ({
  messageId,
  titleId,
}: {
  messageId: string;
  titleId: string;
}) => {
  const { t } = useTranslationContext();

  const paginator = usePlayedByPaginator(messageId);

  return (
    <>
      <h2 className='app__played-by__title' id={titleId}>
        {t(asDynamicKey('viteExample.playedBy.title'), 'Played by')}
      </h2>
      {paginator && <PlayedByList paginator={paginator} />}
    </>
  );
};

/**
 * The SDK's `MessageMark`, made clickable: it opens the list of members who played the message,
 * newest first. The list is a `MessageMarkPaginator` registered with `client.messageMarks`, so it
 * follows new plays while open. The popup is a child of the mark, so it closes with the mark when
 * the message is deleted, and the list exists only while the popup is open. Only the
 * `DialogAnchor` holds the dialog: this component reads whether it is open and toggles it, so the
 * dialog is not re-created while the mark goes away.
 */
export const PlayedByMark = () => {
  const { message } = useMessageContext();
  const [button, setButton] = useState<HTMLButtonElement | null>(null);

  const dialogId = `app-played-by-${message.id}`;
  const titleId = `${dialogId}-title`;
  const { dialogManager } = useNearestDialogManagerContext() ?? {};
  const isOpen = useDialogIsOpen(dialogId, dialogManager?.id);

  return (
    <MessageMark
      aria-expanded={isOpen}
      aria-haspopup='dialog'
      onClick={() => dialogManager?.toggle({ id: dialogId })}
      ref={setButton}
    >
      <DialogAnchor
        aria-labelledby={titleId}
        className='app__played-by'
        dialogManagerId={dialogManager?.id}
        id={dialogId}
        offset={8}
        placement='top-end'
        referenceElement={button}
        role='dialog'
        tabIndex={-1}
        trapFocus
        updatePositionOnContentResize
      >
        <PlayedByContent messageId={message.id} titleId={titleId} />
      </DialogAnchor>
    </MessageMark>
  );
};
