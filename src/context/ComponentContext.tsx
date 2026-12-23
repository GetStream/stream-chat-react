import type { ComponentProps, ComponentType, PropsWithChildren } from 'react';
import React, { useContext } from 'react';
import type { UserResponse } from 'stream-chat';

import {
  type AttachmentProps,
  type AvatarStackProps,
  type BaseImageProps,
  type CalloutDialogProps,
  type ChannelAvatarProps,
  type ChannelListItemUIProps,
  type ChannelListProps,
  type ContextMenuContentProps,
  type ContextMenuProps,
  type DateSeparatorProps,
  type EmptyStateIndicatorProps,
  type EventComponentProps,
  type FileDragAndDropContentProps,
  type GalleryProps,
  type GiphyPreviewMessageProps,
  type ImagePlaceholderProps,
  type ListEndReachedUIProps,
  type ListLoadErrorUIProps,
  type ListLoadingNextPageUIProps,
  type LoadingIndicatorProps,
  type MessageBouncePromptProps,
  type MessageDeletedProps,
  type MessageListItemProps,
  type MessageListWrapperProps,
  type MessageProps,
  type MessageReactionsDetailProps,
  type MessageReactionsProps,
  type MessageRepliesCountButtonProps,
  type MessageTextProps,
  type MessageTimestampProps,
  type MessageUIComponentProps,
  type ModalGalleryProps,
  type ModalProps,
  type NewMessageNotificationProps,
  type NotificationListProps,
  type NotificationProps,
  type PinIndicatorProps,
  type PollCreationDialogControlsProps,
  type PollCreationDialogProps,
  type PollOptionSelectorProps,
  type ReactionOptions,
  type ReactionSelector,
  type ReactionSelectorProps,
  type RecordingPermissionDeniedNotificationProps,
  type ReminderNotificationProps,
  type ScrollToLatestMessageButtonProps,
  type SearchResultsPresearchProps,
  type SearchSectionProps,
  type SearchSourceResultsProps,
  type SearchStatusMessageProps,
  type SendButtonProps,
  type ShareLocationDialogProps,
  type StartRecordingAudioButtonProps,
  type StreamedMessageTextProps,
  type ThreadListItemProps,
  type ThreadListItemUIProps,
  type TimestampProps,
  type TranslationIndicatorProps,
  type UnreadMessagesNotificationProps,
  type UnreadMessagesSeparatorProps,
} from '../components';

import type {
  SuggestionItemProps,
  SuggestionListProps,
} from '../components/TextareaComposer';

import type { PropsWithChildrenOnly } from '../types/types';
import type { StopAIGenerationButtonProps } from '../components/MessageComposer/StopAIGenerationButton';
import type { VideoPlayerProps } from '../components/VideoPlayer';
import type { EditedMessagePreviewProps } from '../components/MessageComposer/EditedMessagePreview';
import type { FileIconProps } from '../components/FileIcon/FileIcon';
import type { FileSizeIndicatorProps } from '../components/Attachment/components/FileSizeIndicator';
import type { CommandChipProps } from '../components/MessageComposer/CommandChip';
import type { ProgressIndicatorProps } from '../components/Loading/progress-indicators';
import type { UploadedSizeIndicatorProps } from '../components/Loading/UploadedSizeIndicator';
import type { SummarizedMessagePreviewProps } from '../components/SummarizedMessagePreview';
import type { TypingIndicatorProps } from '../components/TypingIndicator';
import type { AttachmentUploadProgressIndicatorProps } from '../components/Attachment/components/AttachmentUploadProgressIndicator';
import type { IconSlots } from '../components/Icons/slots';
import type {
  ScheduleDateInputProps,
  ScheduledMessageDeleteAlertProps,
  ScheduledMessageItemProps,
  ScheduledMessageListDialogProps,
  ScheduledMessageListProps,
  ScheduledMessagePreviewProps,
  ScheduleTimeDialogProps,
  ScheduleTimeInputProps,
} from '../components/ScheduledMessages';
import type { VoiceRecordingTranscriptProps } from '../components/Attachment/VoiceRecordingTranscript';

export type ComponentContextValue = {
  /** Progress of an attachment whose upload is still in flight. */
  AttachmentUploadProgressIndicator?: React.ComponentType<AttachmentUploadProgressIndicatorProps>;
  /**
   * One channel list, rendered by `ChannelLists` once per paginator. To give one list its own
   * list-state keys, wrap the SDK's `ChannelList` (imported, not read from here) in
   * `WithComponents`, picking the keys by `paginator.id`.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ChannelList?: React.ComponentType<ChannelListProps>;
  /**
   * @deprecated Use `ListEmptyUI`. Only the channel list reads it, and there it wins while
   * set. Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  EmptyListIndicator?: React.ComponentType;
  /**
   * @deprecated Use `ListEndReachedUI`. Only the channel list reads it, and there it wins
   * while set. Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  EndReachedIndicator?: React.ComponentType<ListEndReachedUIProps>;
  /**
   * @deprecated Use `ListFirstPageLoadingUI`. Only the channel and thread lists read it, and
   * there it wins while set. Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  FirstPageLoadingIndicator?: React.ComponentType;
  /**
   * Shown in place of a paged list that loaded no items.
   * Reaches the lists below its `WithComponents` that have this state; each has its own default.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ListEmptyUI?: React.ComponentType;
  /**
   * Rendered at an edge of a paged list, with `hasEnded` once no further page exists there.
   * Reaches the lists below its `WithComponents` that have this state; each has its own default.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ListEndReachedUI?: React.ComponentType<ListEndReachedUIProps>;
  /**
   * Shown while a paged list loads its first page.
   * Reaches the lists below its `WithComponents` that have this state; each has its own default.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ListFirstPageLoadingUI?: React.ComponentType;
  /** Custom UI component rendered per item of a paginated list. */
  ListItem?: ComponentType<{ item: unknown }>;
  /**
   * Shown in place of a list whose first page failed to load, with a retry: the channel list, the
   * thread list, each search source's results, the poll comment and vote lists and the channel
   * detail views. Reaches the lists below its `WithComponents`; the channel and thread lists have
   * their own default.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ListLoadErrorUI?: React.ComponentType<ListLoadErrorUIProps>;
  /**
   * @deprecated Use `ListLoadErrorUI`. The channel list and the thread list read it, and there it
   * wins while set. Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ListLoadErrorIndicator?: React.ComponentType<ListLoadErrorUIProps> | null;
  /**
   * Rendered at the edge of a paged list where further pages load, with `isLoading` while one does.
   * Reaches the lists below its `WithComponents` that have this state; each has its own default.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ListLoadingNextPageUI?: React.ComponentType<ListLoadingNextPageUIProps>;
  /**
   * @deprecated Use `ListLoadingNextPageUI`. Only the channel list reads it, and there it
   * wins while set. Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  LoadingNextPageIndicator?: React.ComponentType<ListLoadingNextPageUIProps>;
  /** Actions between the textarea and the send actions. The default renders the `EmojiPicker`. */
  AdditionalMessageComposerActions?: React.ComponentType;
  /** Renders a message attachment. */
  Attachment?: React.ComponentType<AttachmentProps>;
  /**
   * File type icon on file attachments (e.g. PDF, doc). Override it to change the dimensions or
   * the icon.
   */
  AttachmentFileIcon?: React.ComponentType<FileIconProps>;
  /**
   * Attachment previews in the `MessageComposer`, rendered without props. To change its parts,
   * render `AttachmentPreviewList` with your own `AttachmentPreviewListProps`.
   */
  AttachmentPreviewList?: React.ComponentType;
  /** Control for adding attachments to the `MessageComposer`. */
  AttachmentSelector?: React.ComponentType;
  /**
   * Voice recording preview above the composer attachments, rendered without props. To change the
   * preview, render `VoiceRecordingPreviewSlot` with your own `VoiceRecordingPreview`.
   */
  VoiceRecordingPreviewSlot?: React.ComponentType;
  /** Contents of the attachment selector's initiation button. */
  AttachmentSelectorInitiationButtonContents?: React.ComponentType;
  /** Audio recorder in the `MessageComposer`. */
  AudioRecorder?: React.ComponentType;
  /** Item in the composer's suggestion list. */
  AutocompleteSuggestionItem?: React.ComponentType<SuggestionItemProps>;
  /** List that displays the composer's suggestions. */
  AutocompleteSuggestionList?: React.ComponentType<SuggestionListProps>;
  /**
   * Maps a user to the display info of the user avatars in messages, poll votes, reactions,
   * mentions, search results, the channel detail members, pinned and media lists, and the avatar
   * stacks; group channel avatars always use the default mapping. Where the SDK renders the
   * `Avatar` slot from it directly, every field except `id` reaches the slot; `AvatarStack`
   * passes only `imageUrl` and `userName` and uses `id` as the React key.
   */
  extractDisplayInfo?: (_: {
    user?: Partial<UserResponse>;
  }) => NonNullable<AvatarStackProps['displayInfo']>[number];
  /** A user's avatar. */
  Avatar?: React.ComponentType<ChannelAvatarProps>;
  /** Avatars stacked in a row. */
  AvatarStack?: React.ComponentType<AvatarStackProps>;
  /** An `<img/>` element that renders a fallback when the image fails to load. */
  BaseImage?: React.ComponentType<BaseImageProps>;
  /** Contents of the callout dialog. */
  CalloutDialog?: React.ComponentType<CalloutDialogProps>;
  /** Shown instead of an image that fails to load. */
  ImagePlaceholder?: React.ComponentType<ImagePlaceholderProps>;
  /**
   * Header of the `ChannelList`, rendered without props. To add start or end content, register a
   * component that renders `ChannelListHeader` with `StartContent` / `EndContent`.
   */
  ChannelListHeader?: React.ComponentType;
  /** Action buttons within `ChannelListItemUI`. */
  ChannelListItemActionButtons?: React.ComponentType;
  /** Channel preview in the list. */
  ChannelListItemUI?: React.ComponentType<ChannelListItemUIProps>;
  /** A channel list item's previewed message. */
  SummarizedMessagePreview?: React.ComponentType<SummarizedMessagePreviewProps>;
  /** Chip showing the active command, with a button to exit it. */
  CommandChip?: React.ComponentType<CommandChipProps>;
  /**
   * Context menu. The default also handles anchoring and placement against the reference element,
   * submenu navigation, dismissal (Escape, overlay click, controlled close), focus management for
   * anchored menus and transition reset between openings.
   */
  ContextMenu?: React.ComponentType<ContextMenuProps>;
  /** Content of the `ContextMenu`. */
  ContextMenuContent?: React.ComponentType<ContextMenuContentProps>;
  /** Slow mode cooldown timer. */
  CooldownTimer?: React.ComponentType;
  DateSeparator?: React.ComponentType<DateSeparatorProps>;
  /** Contents of the file drag-and-drop overlay. */
  FileDragAndDropContent?: React.ComponentType<FileDragAndDropContentProps>;
  /** Formatted file size, in message attachments and upload previews. */
  FileSizeIndicator?: React.ComponentType<FileSizeIndicatorProps>;
  /** Preview of the message being edited, shown in the composer. */
  EditedMessagePreview?: React.ComponentType<EditedMessagePreviewProps>;
  /** Emoji picker button in the composer. No default; `stream-chat-react/emojis` exports one. */
  EmojiPicker?: React.ComponentType;
  /**
   * Shown when a message list renders no messages.
   * @deprecated Use `ListEmptyUI`. The message lists read it, and there it wins while set.
   * Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  EmptyStateIndicator?: React.ComponentType<EmptyStateIndicatorProps>;
  /**
   * Provides gallery state (current index, navigation) through `GalleryContext` and renders
   * `GalleryUI`. Override it to change the data and navigation logic.
   */
  Gallery?: React.ComponentType<GalleryProps>;
  /**
   * The gallery's visual interface (slides, navigation buttons, header). Override it to change the
   * appearance without changing the navigation logic.
   */
  GalleryUI?: React.ComponentType;
  /** Giphy preview in the `VirtualizedMessageList`. */
  GiphyPreviewMessage?: React.ComponentType<GiphyPreviewMessageProps>;
  /** Rendered in the `MessageList` at its `headerPosition`, by default at the top. */
  HeaderComponent?: React.ComponentType;
  /**
   * Overrides for the SDK's icons, keyed by icon name. Merged per slot with the defaults, so
   * overriding one icon leaves the rest intact. Read with `useComponentContextIcons`.
   */
  icons?: IconSlots;
  /**
   * Previews above the composer's textarea. The default renders `defaultMessageComposerPreviewSet`;
   * render `MessageComposerPreviews` with your own `messageComposerPreviewSet` to change it.
   */
  MessageComposerPreviews?: React.ComponentType;
  /**
   * How the message composer renders, without props. `MessageComposer` passes its own props
   * through `MessageComposerContext`.
   */
  MessageComposerUI?: React.ComponentType;
  /** Link previews in the message composer. */
  LinkPreviewList?: React.ComponentType;
  /**
   * Spinner, e.g. on a button that waits, and in the paged lists' default loading states: the
   * default `ListLoadingNextPageUI` renders it, so a set `ListLoadingNextPageUI`
   * replaces it at the edges of those lists.
   */
  LoadingIndicator?: React.ComponentType<LoadingIndicatorProps>;
  /** Determinate progress from 0 to 100. */
  ProgressIndicator?: React.ComponentType<ProgressIndicatorProps>;
  /**
   * What a message bubble holds. The default renders `defaultMessageBubbleContentSet`; render
   * `MessageBubbleContent` with your own `messageBubbleContentSet` to change it.
   */
  MessageBubbleContent?: React.ComponentType;
  /** Renders a message in the standard `MessageList`. */
  MessageUI?: React.ComponentType<MessageUIComponentProps>;
  /** Message actions popup, rendered without props. */
  MessageActions?: React.ComponentType;
  /**
   * Contents of the bounced message modal, which usually lets the user retry, edit or delete the
   * message.
   */
  MessageBouncePrompt?: React.ComponentType<MessageBouncePromptProps>;
  /** A message blocked by moderation. */
  MessageBlocked?: React.ComponentType;
  /** A deleted message. No default component. */
  MessageDeleted?: React.ComponentType<MessageDeletedProps>;
  /** Bubble of a deleted message. */
  MessageDeletedBubble?: React.ComponentType;
  MessageListMainPanel?: React.ComponentType<PropsWithChildrenOnly>;
  /** A single notification in `NotificationList`. */
  Notification?: React.ForwardRefExoticComponent<
    NotificationProps & React.RefAttributes<HTMLDivElement>
  >;
  /**
   * Screen-reader announcements of notifications, rendered without props. To filter or reword the
   * announcements, render `NotificationAnnouncer` with your own `NotificationAnnouncerProps`.
   */
  NotificationAnnouncer?: React.ComponentType;
  /** Displays notifications. */
  NotificationList?: React.ComponentType<NotificationListProps>;
  /** Shown when new messages arrive while the list is scrolled up. */
  NewMessageNotification?: React.ComponentType<NewMessageNotificationProps>;
  /** Scroll-to-latest-message button in a `MessageList`. */
  ScrollToLatestMessageButton?: React.ComponentType<ScrollToLatestMessageButtonProps>;
  /**
   * "Played" or "Played by n" on the current user's message once others played its audio, before
   * the delivery status. Rendered without props: to make it clickable, render `MessageMark` with
   * your own `onClick`. Pass `NullComponent` to hide it.
   */
  MessageMark?: React.ComponentType;
  /** Button that opens a message's thread, showing its reply count and participants. */
  MessageRepliesCountButton?: React.ComponentType<MessageRepliesCountButtonProps>;
  /**
   * Message delivery status, rendered without props. To change its parts, render `MessageStatus`
   * with your own `MessageStatusProps`.
   */
  MessageStatus?: React.ComponentType;
  /** System messages. */
  MessageSystem?: React.ComponentType<EventComponentProps>;
  /** Text of a message, also of an AI-generated one while `StreamedMessageText` streams it. */
  MessageText?: React.ComponentType<MessageTextProps>;
  /** Timestamp on a message. */
  MessageTimestamp?: React.ComponentType<MessageTimestampProps>;
  /** Modal for viewing content. */
  Modal?: React.ComponentType<ModalProps>;
  /** A message's image attachments, which expand into the `Gallery` in a `Modal`. */
  ModalGallery?: React.ComponentType<ModalGalleryProps>;
  /**
   * Indicator for a message with `show_in_channel`: "Also sent in channel" in a thread, "Replied
   * to a thread" in the channel.
   */
  MessageAlsoSentInChannelIndicator?: React.ComponentType;
  PinIndicator?: React.ComponentType<PinIndicatorProps>;
  /** Poll actions in a message. */
  PollActions?: React.ComponentType;
  /** Poll rendering in a message. */
  PollContent?: React.ComponentType;
  /** Contents of the poll creation dialog. */
  PollCreationDialog?: React.ComponentType<PollCreationDialogProps>;
  /**
   * Footer of the poll creation dialog. The default cancels, or creates the poll and sends it at
   * once. Calling `messageComposer.createPoll()` without `send()` instead leaves the poll in the
   * composer (`state.pollId`) to go out with the next message.
   */
  PollCreationDialogControls?: React.ComponentType<PollCreationDialogControlsProps>;
  /** Poll header in a message. */
  PollHeader?: React.ComponentType;
  /** Poll option selector. */
  PollOptionSelector?: React.ComponentType<PollOptionSelectorProps>;
  /** Quoted message UI on a sent message. */
  QuotedMessage?: React.ComponentType;
  /**
   * Quoted message preview in the message composer, rendered without props. To change it, render
   * `QuotedMessagePreview` with your own `QuotedMessagePreviewProps`.
   */
  QuotedMessagePreview?: React.ComponentType;
  /**
   * Reaction options read by `ReactionSelector`, `MessageReactions`, `MessageReactionsDetail` and
   * the reaction handler. Defaults to `defaultReactionOptions`.
   */
  reactionOptions?: ReactionOptions;
  /** Quick reaction picker of a message. */
  ReactionSelector?: React.ComponentType<ReactionSelectorProps>;
  ReactionSelectorExtendedList?: React.ComponentType<
    ComponentProps<(typeof ReactionSelector)['ExtendedList']>
  >;
  /** List of reactions on a message. */
  MessageReactions?: React.ComponentType<MessageReactionsProps>;
  /** Dialog with the details of a message's reactions, anchored to `MessageReactions`. */
  MessageReactionsDetail?: React.ComponentType<MessageReactionsDetailProps>;
  RecordingPermissionDeniedNotification?: React.ComponentType<RecordingPermissionDeniedNotificationProps>;
  /** Message reminder information in the message UI. */
  ReminderNotification?: React.ComponentType<ReminderNotificationProps>;
  /** Asks before a scheduled message is deleted, from its list item. */
  ScheduledMessageDeleteAlert?: React.ComponentType<ScheduledMessageDeleteAlertProps>;
  /** One item of `ScheduledMessageList`. */
  ScheduledMessageItem?: React.ComponentType<ScheduledMessageItemProps>;
  /** Scheduled messages in the banner's dialog and the Channel Detail section. */
  ScheduledMessageList?: React.ComponentType<ScheduledMessageListProps>;
  /**
   * What the banner's "View all" opens: a modal with the channel's (or thread's) scheduled messages
   * by default. Receives `open` and `close`, so an override can show the list elsewhere.
   */
  ScheduledMessageListDialog?: React.ComponentType<ScheduledMessageListDialogProps>;
  /** Above the composer while a scheduled message is edited or a failed one scheduled again. */
  ScheduledMessagePreview?: React.ComponentType<ScheduledMessagePreviewProps>;
  /** Scheduled messages banner attached to the top of the composer input; `null` hides it. */
  ScheduledMessagesBanner?: React.ComponentType | null;
  /** Schedule button next to the send button; `null` hides it. */
  ScheduleMessageButton?: React.ComponentType | null;
  /** The date field of `ScheduleTimeDialog`; the browser's date picker by default. */
  ScheduleDateInput?: React.ComponentType<ScheduleDateInputProps>;
  /**
   * The dialog for picking a custom time, opened by the schedule button and by rescheduling. Its
   * date and time fields are the `ScheduleDateInput` and `ScheduleTimeInput` slots.
   */
  ScheduleTimeDialog?: React.ComponentType<ScheduleTimeDialogProps>;
  /** The time field of `ScheduleTimeDialog`; the browser's time picker by default. */
  ScheduleTimeInput?: React.ComponentType<ScheduleTimeInputProps>;
  /** Translation indicator, shown when the message has `i18n`. */
  MessageTranslationIndicator?: React.ComponentType<TranslationIndicatorProps>;
  /**
   * Edited indicator and tooltip for an edited message, rendered without props. To change it,
   * render `MessageEditedIndicator` with your own `MessageEditedIndicatorProps`.
   */
  MessageEditedIndicator?: React.ComponentType;
  Search?: React.ComponentType;
  /** The UI where the search string is entered. */
  SearchBar?: React.ComponentType;
  /**
   * The results area of the search UI. Today's per-source lists by default; `SearchSections` draws
   * the results as sections, each with its first rows and "See all".
   */
  SearchResults?: React.ComponentType;
  /**
   * One section of the sections view (`SearchSections`), collapsed or open in "See all". A
   * replacement keeps the section's rows in a `listbox` of `option`s.
   */
  SearchSection?: React.ComponentType<SearchSectionProps>;
  /**
   * The message of the whole search in the sections view: the "Start typing to search" hint, no
   * results, and a failed search. A replacement puts `useSearchContext().hintId` on its hint text.
   */
  SearchStatusMessage?: React.ComponentType<SearchStatusMessageProps>;
  /** Header of the search results pane. */
  SearchResultsHeader?: React.ComponentType;
  /** Search results pane shown before the first search query for a source. */
  SearchResultsPresearch?: React.ComponentType<SearchResultsPresearchProps>;
  /**
   * The items found for a search source, rendered without props. To change its paging or items,
   * render `SearchSourceResultList` with your own `SearchSourceResultListProps`.
   */
  SearchSourceResultList?: React.ComponentType;
  /**
   * @deprecated Use `ListFirstPageLoadingUI`, `ListLoadingNextPageUI` and
   * `ListEndReachedUI`. While set, it replaces all three in today's search results; the sections
   * view (`SearchSections`) doesn't read it. Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  SearchSourceResultListFooter?: React.ComponentType | null;
  /** Result items of a search source pane. */
  SearchSourceResults?: React.ComponentType<SearchSourceResultsProps>;
  /**
   * @deprecated Use `ListEmptyUI`. While set, it wins in today's search results; the sections
   * view (`SearchSections`) doesn't read it. Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  SearchSourceResultsEmpty?: React.ComponentType;
  /** Header content of a search source's results. The default renders nothing. */
  SearchSourceResultsHeader?: React.ComponentType;
  /**
   * @deprecated Use `ListFirstPageLoadingUI` and `ListLoadingNextPageUI`. While set,
   * it wins over both in today's search results; the sections view (`SearchSections`) doesn't
   * read it. Removed in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  SearchSourceResultsLoadingIndicator?: React.ComponentType;
  SendButton?: React.ComponentType<SendButtonProps>;
  /** Checkbox that sends a thread reply to the main channel too. */
  SendToChannelCheckbox?: React.ComponentType;
  /** Location sharing dialog. */
  ShareLocationDialog?: React.ComponentType<ShareLocationDialogProps>;
  /** Button that starts audio recording. */
  StartRecordingAudioButton?: React.ComponentType<StartRecordingAudioButtonProps>;
  StopAIGenerationButton?: React.ComponentType<StopAIGenerationButtonProps> | null;
  StreamedMessageText?: React.ComponentType<StreamedMessageTextProps>;
  /**
   * Message text input, rendered without props. `MessageComposer` passes its textarea props
   * through `MessageComposerContext`.
   */
  TextareaComposer?: React.ComponentType;
  /** The thread's parent message, rendered above the replies in a thread's message list. */
  ThreadHead?: React.ComponentType<MessageProps>;
  /**
   * @deprecated Use `ListEmptyUI`. While set, it wins in the thread list. Removed in the next
   * major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ThreadListEmptyPlaceholder?: React.ComponentType;
  /**
   * Header of the `ThreadList`, rendered without props. To add start or end content, register a
   * component that renders `ThreadListHeader` with `StartContent` / `EndContent`.
   */
  ThreadListHeader?: React.ComponentType;
  ThreadListItem?: React.ComponentType<ThreadListItemProps>;
  ThreadListItemUI?: React.ComponentType<ThreadListItemUIProps>;
  /**
   * @deprecated Use `ListLoadingNextPageUI`. While set, it wins in the thread list. Removed
   * in the next major.
   * See [the list slots](https://github.com/GetStream/stream-chat-react/blob/master/ai-docs/ai-migration-v14-v15.md#channellistui-is-removed-use-the-list-slots).
   */
  ThreadListLoadingIndicator?: React.ComponentType;
  ThreadListUnseenThreadsBanner?: React.ComponentType;
  /** Reply count below the parent message in the default `ThreadHead`. */
  ThreadStart?: React.ComponentType;
  /**
   * Date shown in timestamps. Used by the default `MessageTimestamp` and for the timestamp of
   * edited messages.
   */
  Timestamp?: React.ComponentType<TimestampProps>;
  TypingIndicator?: React.ComponentType<TypingIndicatorProps>;
  /**
   * Indicates the user is viewing unread messages. Disappears once the user scrolls to
   * `UnreadMessagesSeparator`.
   */
  UnreadMessagesNotification?: React.ComponentType<UnreadMessagesNotificationProps>;
  /** Separates read messages from unread ones. */
  UnreadMessagesSeparator?: React.ComponentType<UnreadMessagesSeparatorProps>;
  /** Uploaded vs total byte size during an attachment upload, in the composer previews. */
  UploadedSizeIndicator?: React.ComponentType<UploadedSizeIndicatorProps>;
  /** Plays video. Defaults to a `react-player` based player. */
  VideoPlayer?: React.ComponentType<VideoPlayerProps>;
  /** Replaces `MessageUI` inside the `VirtualizedMessageList`. No default. */
  VirtualMessage?: React.ComponentType<MessageUIComponentProps>;
  /** Transcript under a voice recording's player. Defaults to `VoiceRecordingTranscript`; pass `NullComponent` to hide it. */
  VoiceRecordingTranscript?: React.ComponentType<VoiceRecordingTranscriptProps>;
  /** Wraps the `MessageList` children. Defaults to `ul`. */
  MessageListWrapper?: React.ComponentType<MessageListWrapperProps>;
  /** Wraps each element of the `MessageList`. Defaults to `li`. */
  MessageListItem?: React.ComponentType<MessageListItemProps>;
};

export const ComponentContext = React.createContext<ComponentContextValue>({});

export const ComponentProvider = ({
  children,
  value,
}: PropsWithChildren<{
  value: Partial<ComponentContextValue>;
}>) => <ComponentContext.Provider value={value}>{children}</ComponentContext.Provider>;

export const useComponentContext = () => useContext(ComponentContext);
