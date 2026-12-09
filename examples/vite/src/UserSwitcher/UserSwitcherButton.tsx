import { useEffect, useState } from 'react';
import type { UserResponse } from 'stream-chat';
import {
  Avatar,
  Button,
  DialogAnchor,
  IconUsers,
  Tooltip,
  useChatContext,
  useDialogIsOpen,
  useDialogOnNearestManager,
} from 'stream-chat-react';

import { switchUser } from './switchUser';

const userSwitcherDialogId = 'app-user-switcher';
const SEARCH_DEBOUNCE_MS = 250;
const USERS_LIMIT = 20;

/** Users matching `query` by id or name; with no query, the most recently active ones. */
const useUsers = (query: string) => {
  const { client } = useChatContext();
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const text = query.trim();
    let cancelled = false;
    const timeout = setTimeout(
      async () => {
        try {
          const response = await client.queryUsers({
            payload: {
              filter_conditions: text
                ? {
                    $or: [
                      { id: { $autocomplete: text } },
                      { name: { $autocomplete: text } },
                    ],
                  }
                : // Users who never connected (seeded test users) would otherwise come first.
                  { last_active: { $exists: true } },
              limit: USERS_LIMIT,
              sort: [{ direction: -1, field: 'last_active' }],
            },
          });
          if (!cancelled) {
            setUsers(response.users);
            setFailed(false);
          }
        } catch {
          if (!cancelled) {
            setUsers([]);
            setFailed(true);
          }
        }
      },
      text ? SEARCH_DEBOUNCE_MS : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [client, query]);

  return { failed, users };
};

const UserSwitcherList = () => {
  const { client } = useChatContext();
  const [query, setQuery] = useState('');
  const { failed, users } = useUsers(query);
  const [switchingTo, setSwitchingTo] = useState<string>();
  const [switchError, setSwitchError] = useState<string>();

  const selectUser = async (userId: string) => {
    setSwitchingTo(userId);
    setSwitchError(undefined);
    try {
      await switchUser({ apiKey: client.key, baseURL: client.baseURL, userId });
    } catch {
      setSwitchingTo(undefined);
      setSwitchError(
        `Could not get a token for ${userId}. Set STREAM_SECRET in examples/vite/.env for this app.`,
      );
    }
  };

  return (
    <>
      <div className='app__searchable-select__dropdown-search'>
        <input
          aria-label='Search users'
          autoFocus
          className='app__searchable-select__dropdown-search-input'
          onChange={(event) => setQuery(event.target.value)}
          placeholder='Search users by id or name'
          type='text'
          value={query}
        />
      </div>
      {switchError && (
        <div className='app__user-switcher__error' role='alert'>
          {switchError}
        </div>
      )}
      <div aria-busy={!!switchingTo} className='app__user-switcher__list'>
        {users.map((user) => {
          const isCurrent = user.id === client.userId;
          return (
            <button
              aria-current={isCurrent || undefined}
              className='app__searchable-select__dropdown-item app__user-switcher__item'
              disabled={isCurrent || !!switchingTo}
              key={user.id}
              onClick={() => selectUser(user.id)}
              type='button'
            >
              <Avatar imageUrl={user.image} size='sm' userName={user.name || user.id} />
              <span className='app__user-switcher__item-text'>
                <span className='app__searchable-select__dropdown-item-label'>
                  {user.name || user.id}
                </span>
                {user.name && user.name !== user.id && (
                  <span className='app__user-switcher__item-id'>{user.id}</span>
                )}
              </span>
              {(isCurrent || switchingTo === user.id) && (
                <span className='app__searchable-select__dropdown-item-badge'>
                  {isCurrent ? 'Current' : 'Switching…'}
                </span>
              )}
            </button>
          );
        })}
        {!users.length && (
          <div className='app__searchable-select__dropdown-empty'>
            {failed ? 'Could not load users' : 'No matching users'}
          </div>
        )}
      </div>
    </>
  );
};

/** Sidebar button that opens a user search next to it; picking a user reloads the app as them. */
export const UserSwitcherButton = ({ iconOnly = true }: { iconOnly?: boolean }) => {
  const [buttonElement, setButtonElement] = useState<HTMLButtonElement | null>(null);
  const { dialog, dialogManager } = useDialogOnNearestManager({
    id: userSwitcherDialogId,
  });
  const isOpen = useDialogIsOpen(userSwitcherDialogId, dialogManager?.id);

  return (
    <div className='app__user-switcher-anchor'>
      <div className='str-chat__chat-view__selector-button-container'>
        <Button
          appearance='ghost'
          aria-expanded={isOpen}
          aria-haspopup='dialog'
          aria-label='Switch user'
          className='str-chat__chat-view__selector-button'
          onClick={() => dialog.toggle()}
          ref={setButtonElement}
          variant='secondary'
        >
          <IconUsers />
          {!iconOnly && (
            <div className='str-chat__chat-view__selector-button-text'>Switch user</div>
          )}
        </Button>
        {iconOnly && (
          <Tooltip
            aria-hidden='true'
            className='str-chat__chat-view__selector-button-tooltip'
          >
            Switch user
          </Tooltip>
        )}
      </div>
      <DialogAnchor
        aria-label='Switch user'
        className='app__searchable-select__dropdown app__user-switcher-dialog'
        dialogManagerId={dialogManager?.id}
        id={userSwitcherDialogId}
        offset={8}
        placement='right-end'
        referenceElement={buttonElement}
        role='dialog'
        tabIndex={-1}
        trapFocus
        updatePositionOnContentResize
      >
        <UserSwitcherList />
      </DialogAnchor>
    </div>
  );
};
