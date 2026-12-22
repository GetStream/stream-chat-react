import clsx from 'clsx';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { StreamChat } from 'stream-chat';
import { Prompt, useChatContext } from 'stream-chat-react';

import { SearchableSelect, type SearchableSelectOption } from '../../SearchableSelect';
import {
  type ChannelTypeConfig,
  getChannelTypeConfig,
  listChannelTypeNames,
  READ_ONLY_CHANNEL_TYPE_KEYS,
  updateChannelTypeConfig,
} from './channelTypes';

export type ServerSideOutcome = {
  entity: string;
  error?: unknown;
  operation: string;
};

type FieldKind = 'boolean' | 'json' | 'number' | 'text';

type DraftValue = boolean | string;

type ParsedDraft = { error: string } | { unchanged: true } | { value: unknown };

/**
 * Listed first, and shown even when the API leaves them out, so the windows can always be set.
 * The hints are the only per-field copy; every other field is rendered from its value alone.
 */
const PINNED_FIELDS: Record<string, { hint: string; kind: FieldKind }> = {
  message_delete_window: {
    hint: 'Seconds the author has to delete their own message. 0 = no limit.',
    kind: 'number',
  },
  message_edit_window: {
    hint: 'Seconds the author has to edit their own message. 0 = no limit.',
    kind: 'number',
  },
};

const FIELD_HINTS: Record<string, string> = {
  commands: 'Command names.',
};

const toMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const kindOf = (key: string, value: unknown): FieldKind => {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return 'text';
  if (value === undefined && PINNED_FIELDS[key]) return PINNED_FIELDS[key].kind;
  return 'json';
};

const toDraft = (kind: FieldKind, value: unknown): DraftValue => {
  if (kind === 'boolean') return value === true;
  if (value === undefined) return '';
  if (kind === 'number' || kind === 'text') return String(value);
  return JSON.stringify(value, null, 2);
};

const toDrafts = (config: ChannelTypeConfig) =>
  Object.fromEntries(
    [...new Set([...Object.keys(PINNED_FIELDS), ...Object.keys(config)])].map((key) => [
      key,
      toDraft(kindOf(key, config[key]), config[key]),
    ]),
  );

const isSameValue = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

const parseDraft = (
  kind: FieldKind,
  draft: DraftValue,
  original: unknown,
): ParsedDraft => {
  if (typeof draft === 'boolean') {
    return draft === original ? { unchanged: true } : { value: draft };
  }

  // A field the API left out stays out until something is typed into it.
  if (original === undefined && !draft.trim()) return { unchanged: true };

  let value: unknown = draft;

  if (kind === 'number') {
    value = Number(draft);
    if (!draft.trim() || !Number.isFinite(value)) return { error: 'Enter a number.' };
  } else if (kind === 'json') {
    try {
      value = JSON.parse(draft);
    } catch (error) {
      return { error: `Not valid JSON: ${toMessage(error)}` };
    }
  }

  return isSameValue(value, original) ? { unchanged: true } : { value };
};

/** Pinned fields first, then the editable fields, then the read-only ones, each alphabetical. */
const sortKeys = (keys: string[]) => {
  const rank = (key: string) =>
    PINNED_FIELDS[key] ? 0 : READ_ONLY_CHANNEL_TYPE_KEYS.has(key) ? 2 : 1;

  return [...keys].sort(
    (left, right) => rank(left) - rank(right) || left.localeCompare(right),
  );
};

const FieldControl = ({
  disabled,
  draft,
  id,
  kind,
  onChange,
}: {
  disabled: boolean;
  draft: DraftValue;
  id: string;
  kind: FieldKind;
  onChange: (value: DraftValue) => void;
}) => {
  if (typeof draft === 'boolean') {
    return (
      <input
        checked={draft}
        className='app__server-client-dialog__config-checkbox'
        disabled={disabled}
        id={id}
        onChange={(event) => onChange(event.target.checked)}
        type='checkbox'
      />
    );
  }

  if (kind === 'json') {
    return (
      <textarea
        className='app__server-client-dialog__textarea app__server-client-dialog__textarea--compact'
        disabled={disabled}
        id={id}
        onChange={(event) => onChange(event.target.value)}
        rows={Math.min(8, draft.split('\n').length)}
        spellCheck={false}
        value={draft}
      />
    );
  }

  return (
    <input
      className='app__server-client-dialog__text-input'
      disabled={disabled}
      id={id}
      inputMode={kind === 'number' ? 'numeric' : undefined}
      onChange={(event) => onChange(event.target.value)}
      placeholder={kind === 'number' && !draft ? 'Not returned by the API' : undefined}
      spellCheck={false}
      type={kind === 'number' ? 'number' : 'text'}
      value={draft}
    />
  );
};

export const ChannelTypeConfigPanel = ({
  getServerClient,
  hasSecret,
  onOutcome,
}: {
  getServerClient: () => Promise<StreamChat>;
  hasSecret: boolean;
  onOutcome: (outcome: ServerSideOutcome) => void;
}) => {
  const { client: appClient } = useChatContext();
  const [typeNames, setTypeNames] = useState<string[]>([]);
  const [selectedType, setSelectedType] = useState('');
  const [config, setConfig] = useState<ChannelTypeConfig | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DraftValue>>({});
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState<'config' | 'save' | 'types' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The channel type whose configuration the latest load asked for. A slower response for a type
  // picked earlier must not replace the one on screen.
  const latestTypeRef = useRef('');

  // The types of the channels the app has loaded need no request and no secret, so the picker
  // lists them from the start. Read once per mount, like the channel list of the Requests tab.
  const loadedTypeNames = useMemo(
    () => appClient.channelManager.values().map((channel) => channel.type),
    [appClient],
  );

  const typeOptions = useMemo<SearchableSelectOption<string>[]>(
    () =>
      [...new Set([...loadedTypeNames, ...typeNames])]
        .filter(Boolean)
        .sort((left, right) => left.localeCompare(right))
        .map((name) => ({ label: name, value: name })),
    [loadedTypeNames, typeNames],
  );

  const showConfig = useCallback((nextConfig: ChannelTypeConfig | null) => {
    setConfig(nextConfig);
    setDrafts(nextConfig ? toDrafts(nextConfig) : {});
  }, []);

  const loadTypes = useCallback(async () => {
    setBusy('types');
    setError(null);
    try {
      const names = await listChannelTypeNames(await getServerClient());
      setTypeNames(names);
      if (!names.length) setError('The app reported no channel types.');
    } catch (loadError) {
      setError(toMessage(loadError));
      onOutcome({
        entity: 'channelType',
        error: loadError,
        operation: 'listChannelTypes',
      });
    } finally {
      // A configuration can be loaded or saved while the list loads. Only that request may end
      // its own busy state: the picker relies on it to stay disabled for the whole save.
      setBusy((current) => (current === 'types' ? null : current));
    }
  }, [getServerClient, onOutcome]);

  const loadConfig = useCallback(
    async (name: string) => {
      latestTypeRef.current = name;
      setSelectedType(name);
      setError(null);
      showConfig(null);
      if (!name) return;

      setBusy('config');
      try {
        const nextConfig = await getChannelTypeConfig(await getServerClient(), name);
        if (latestTypeRef.current === name) showConfig(nextConfig);
      } catch (loadError) {
        if (latestTypeRef.current !== name) return;
        setError(toMessage(loadError));
        onOutcome({
          entity: 'channelType',
          error: loadError,
          operation: 'getChannelType',
        });
      } finally {
        if (latestTypeRef.current === name) setBusy(null);
      }
    },
    [getServerClient, onOutcome, showConfig],
  );

  const keys = useMemo(() => sortKeys(Object.keys(drafts)), [drafts]);

  const fieldStates = useMemo(
    () =>
      Object.fromEntries(
        keys.map((key): [string, ParsedDraft] => {
          const original = config?.[key];
          return [key, parseDraft(kindOf(key, original), drafts[key] ?? '', original)];
        }),
      ),
    [config, drafts, keys],
  );

  const changes = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(fieldStates).flatMap(([key, state]) =>
          'value' in state ? [[key, state.value]] : [],
        ),
      ),
    [fieldStates],
  );
  const changeCount = Object.keys(changes).length;
  const hasErrors = Object.values(fieldStates).some((state) => 'error' in state);

  const save = useCallback(async () => {
    if (!config || !selectedType) return;

    setBusy('save');
    setError(null);
    try {
      const nextConfig = await updateChannelTypeConfig({
        changes,
        client: await getServerClient(),
        current: config,
        name: selectedType,
      });
      showConfig(nextConfig);
      onOutcome({ entity: 'channelType', operation: 'updateChannelType' });
    } catch (saveError) {
      setError(toMessage(saveError));
      onOutcome({
        entity: 'channelType',
        error: saveError,
        operation: 'updateChannelType',
      });
    } finally {
      setBusy(null);
    }
  }, [changes, config, getServerClient, onOutcome, selectedType, showConfig]);

  const normalizedFilter = filter.trim().toLowerCase();
  const visibleKeys = normalizedFilter
    ? keys.filter((key) => key.toLowerCase().includes(normalizedFilter))
    : keys;

  return (
    <>
      <section className='app__server-client-dialog__step'>
        <div className='app__server-client-dialog__step-heading'>Channel type</div>
        <div className='app__server-client-dialog__inline-actions'>
          <Prompt.FooterControlsButtonSecondary
            disabled={!hasSecret || busy !== null}
            onClick={loadTypes}
          >
            {busy === 'types' ? 'Loading…' : 'Load channel types'}
          </Prompt.FooterControlsButtonSecondary>
          <span className='app__server-client-dialog__note'>
            {!hasSecret
              ? 'Enter the API secret above first.'
              : typeNames.length
                ? `The app has ${typeNames.length} channel type${typeNames.length === 1 ? '' : 's'}.`
                : 'The list below has the types of the loaded channels.'}
          </span>
        </div>
        <SearchableSelect
          allowCustomValue
          // A finished save replaces the configuration on screen, so the type must not change
          // before that, or the result would be shown and edited under another type.
          disabled={busy === 'save'}
          emptyLabel='Select a channel type…'
          emptyOptionsLabel='No channel types yet. Load them, or type a name.'
          onChange={loadConfig}
          options={typeOptions}
          searchPlaceholder='Search channel types or type a name'
          value={selectedType}
        />
        {busy === 'config' && (
          <p className='app__server-client-dialog__note'>Loading the configuration…</p>
        )}
        {error && <p className='app__server-client-dialog__error'>{error}</p>}
      </section>

      {config && (
        <section className='app__server-client-dialog__step'>
          <div className='app__server-client-dialog__step-heading'>
            Configuration of {selectedType}
          </div>
          <p className='app__server-client-dialog__note'>
            Saving sends only the fields you changed. Channels the app has already loaded
            keep the old configuration until they are queried again, so reload the page to
            try a change.
          </p>
          <div className='app__server-client-dialog__inline-actions'>
            <Prompt.FooterControlsButtonPrimary
              disabled={!changeCount || hasErrors || busy !== null}
              onClick={save}
            >
              {busy === 'save'
                ? 'Saving…'
                : changeCount
                  ? `Save ${changeCount} change${changeCount === 1 ? '' : 's'}`
                  : 'Save changes'}
            </Prompt.FooterControlsButtonPrimary>
            <Prompt.FooterControlsButtonSecondary
              disabled={!changeCount || busy !== null}
              onClick={() => showConfig(config)}
            >
              Discard changes
            </Prompt.FooterControlsButtonSecondary>
            <Prompt.FooterControlsButtonSecondary
              disabled={busy !== null}
              onClick={() => loadConfig(selectedType)}
            >
              Reload
            </Prompt.FooterControlsButtonSecondary>
          </div>
          <input
            aria-label='Filter fields'
            className='app__server-client-dialog__text-input'
            onChange={(event) => setFilter(event.target.value)}
            placeholder={`Filter ${keys.length} fields`}
            spellCheck={false}
            type='search'
            value={filter}
          />
          <div className='app__server-client-dialog__config-list'>
            {visibleKeys.map((key) => {
              const id = `app-channel-type-field-${key}`;
              const state = fieldStates[key];
              const readOnly = READ_ONLY_CHANNEL_TYPE_KEYS.has(key);
              const hint = PINNED_FIELDS[key]?.hint ?? FIELD_HINTS[key];

              return (
                <div
                  className={clsx('app__server-client-dialog__config-row', {
                    'app__server-client-dialog__config-row--changed': 'value' in state,
                  })}
                  key={key}
                >
                  <label className='app__server-client-dialog__config-key' htmlFor={id}>
                    {key}
                  </label>
                  <div className='app__server-client-dialog__config-control'>
                    <FieldControl
                      disabled={readOnly || busy === 'save'}
                      draft={drafts[key] ?? ''}
                      id={id}
                      kind={kindOf(key, config[key])}
                      onChange={(value) =>
                        setDrafts((current) => ({ ...current, [key]: value }))
                      }
                    />
                    {hint && <p className='app__server-client-dialog__note'>{hint}</p>}
                    {'error' in state && (
                      <p className='app__server-client-dialog__error'>{state.error}</p>
                    )}
                  </div>
                </div>
              );
            })}
            {!visibleKeys.length && (
              <p className='app__server-client-dialog__note'>
                No field matches the filter.
              </p>
            )}
          </div>
        </section>
      )}
    </>
  );
};
