import type React from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ChannelMemberResponse } from 'stream-chat';

import { useTranslationContext } from '../../../../context';
import { useChannelDetailContext } from '../../ChannelDetailContext';
import { ChannelMemberDetail } from '../ChannelMemberDetailView';
import {
  type ChannelMembersHeaderActionItem,
  defaultChannelMembersHeaderActionSet,
  DefaultHeaderActions,
} from './ChannelMembersHeaderActions.defaults';
import { ChannelMembersAddView } from './ChannelMembersAddView';
import { ChannelMembersBrowseView } from './ChannelMembersBrowseView';
import { useChannelMemberCount } from './useChannelMemberCount';
import {
  SectionNavigatorHeader,
  type SectionNavigatorSectionContentProps,
} from '../../SectionNavigator';

export type ChannelMembersHeaderActionsProps = {
  modeController: ChannelMembersModeController;
  headerActionSet: ChannelMembersHeaderActionItem[];
};

/**
 * `browse` and `memberDetail` are rendered by `ChannelMembersView` itself. Any other string,
 * including the built-in `add`, is rendered from the `modeViews` registry.
 */
export type ChannelMembersViewMode = 'add' | 'browse' | 'memberDetail' | (string & {});

export type ChannelMembersModeController = {
  mode: ChannelMembersViewMode;
  setMode: (mode: ChannelMembersViewMode) => void;
};

export type ChannelMembersModeViewProps = {
  /** Switches modes, e.g. `modeController.setMode('browse')` returns to the list. */
  modeController: ChannelMembersModeController;
};

export type ChannelMembersViewModeDescriptor = {
  /** Body rendered below the section header for this mode. */
  Body: React.ComponentType<ChannelMembersModeViewProps>;
  /** Header title for this mode. A component so it can use context and hooks. */
  Title: React.ComponentType;
};

/** Registry of modes, keyed by the mode string passed to `setMode`. */
export type ChannelMembersViewModes = Record<string, ChannelMembersViewModeDescriptor>;

// `browse` (the default list) and `memberDetail` (selection-driven, renders its own header) are
// handled by ChannelMembersView directly; every other mode is resolved from the mode-view registry.
const RESERVED_MODES: ChannelMembersViewMode[] = ['browse', 'memberDetail'];

const isReservedMode = (mode: ChannelMembersViewMode) => RESERVED_MODES.includes(mode);

type ChannelMembersHeaderActionsContextValue = ChannelMembersHeaderActionsProps & {
  HeaderActions: React.ComponentType<ChannelMembersHeaderActionsProps>;
};

// Carries the header actions past `SectionNavigatorHeader`, whose `TrailingContent` takes no props,
// so the trailing component keeps one identity and a new `headerActionSet` or mode re-renders the
// mounted header actions (keeping their state, e.g. an open menu) instead of mounting new ones.
const ChannelMembersHeaderActionsContext = createContext<
  ChannelMembersHeaderActionsContextValue | undefined
>(undefined);

const HeaderTrailingActions = () => {
  const context = useContext(ChannelMembersHeaderActionsContext);
  if (!context || context.modeController.mode !== 'browse') return null;
  const { HeaderActions, ...props } = context;
  return <HeaderActions {...props} />;
};

const AddMembersModeTitle = () => {
  const { t } = useTranslationContext();
  return <>{t('channelDetail.channelMembersView.addMembers.label', 'Add members')}</>;
};

/** Built-in mode descriptors. Merged with (and overridable by) the `modeViews` prop. */
export const defaultChannelMembersModeViews: ChannelMembersViewModes = {
  add: {
    Body: ChannelMembersAddView,
    Title: AddMembersModeTitle,
  },
};

export type ChannelMembersViewProps = SectionNavigatorSectionContentProps & {
  HeaderActions?: React.ComponentType<ChannelMembersHeaderActionsProps>;
  /**
   * Header actions: `quick` items render inline, `dropdown` items in a menu opened by the
   * `quick-dropdown-toggle` item. Defaults to `defaultChannelMembersHeaderActionSet`.
   */
  headerActionSet?: ChannelMembersHeaderActionItem[];
  /** App-provided modes (e.g. bulk removal) rendered alongside the built-in ones. */
  modeViews?: ChannelMembersViewModes;
};

export const ChannelMembersView = ({
  HeaderActions = DefaultHeaderActions,
  headerActionSet = defaultChannelMembersHeaderActionSet,
  layout,
  modeViews: customModeViews,
}: ChannelMembersViewProps) => {
  const { t } = useTranslationContext();
  const { channel, close } = useChannelDetailContext();
  const [mode, setMode] = useState<ChannelMembersViewMode>('browse');
  const [selectedMember, setSelectedMember] = useState<ChannelMemberResponse>();
  const memberCount = useChannelMemberCount(channel);

  const modeViews = useMemo(
    () => ({ ...defaultChannelMembersModeViews, ...customModeViews }),
    [customModeViews],
  );

  const activeModeDescriptor = isReservedMode(mode) ? undefined : modeViews[mode];
  const isViewingMemberDetail = mode === 'memberDetail';

  const setViewMode = useCallback((nextMode: ChannelMembersViewMode) => {
    setMode(nextMode);
    if (nextMode !== 'memberDetail') {
      setSelectedMember(undefined);
    }
  }, []);

  // Fall back to the browse list if an unknown mode becomes active, e.g. the app stops providing
  // the descriptor of the selected mode.
  useEffect(() => {
    if (!isReservedMode(mode) && !modeViews[mode]) {
      setViewMode('browse');
    }
  }, [mode, modeViews, setViewMode]);

  const goBack = useCallback(() => setViewMode('browse'), [setViewMode]);

  const modeController = useMemo<ChannelMembersModeController>(
    () => ({
      mode,
      setMode: setViewMode,
    }),
    [mode, setViewMode],
  );

  const headerActionsContextValue = useMemo<ChannelMembersHeaderActionsContextValue>(
    () => ({ HeaderActions, headerActionSet, modeController }),
    [HeaderActions, headerActionSet, modeController],
  );

  if (isViewingMemberDetail && selectedMember) {
    return (
      <ChannelMemberDetail layout={layout} member={selectedMember} onBack={goBack} />
    );
  }

  const ActiveModeTitle = activeModeDescriptor?.Title;
  const ActiveModeBody = activeModeDescriptor?.Body;

  return (
    <div className='str-chat__channel-detail__channel-members-view'>
      <ChannelMembersHeaderActionsContext.Provider value={headerActionsContextValue}>
        <SectionNavigatorHeader
          close={close}
          description={
            activeModeDescriptor
              ? undefined
              : t(
                  'channelDetail.channelMembersView.browseChannelMembers.description',
                  'Browse channel members',
                )
          }
          goBack={activeModeDescriptor ? goBack : undefined}
          title={
            ActiveModeTitle ? (
              <ActiveModeTitle />
            ) : (
              t('channelDetail.channelMembersView.members.title', {
                count: memberCount,
                defaultValue_one: '{{ count }} member',
                defaultValue_other: '{{ count }} members',
              })
            )
          }
          TrailingContent={HeaderTrailingActions}
        />
      </ChannelMembersHeaderActionsContext.Provider>
      {ActiveModeBody ? (
        <ActiveModeBody modeController={modeController} />
      ) : (
        <ChannelMembersBrowseView
          onMemberSelect={(member) => {
            setSelectedMember(member);
            setViewMode('memberDetail');
          }}
        />
      )}
    </div>
  );
};
