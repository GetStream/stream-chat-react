import clsx from 'clsx';
import type { ComponentProps } from 'react';
import type React from 'react';
import { forwardRef, useCallback, useMemo } from 'react';
import { GroupedVirtuoso } from 'react-virtuoso';

import { useComponentContext, useTranslationContext } from '../../../../context';
import { getDateString } from '../../../../i18n/utils';
import { FileSizeIndicator as DefaultFileSizeIndicator } from '../../../../components/Attachment/components/FileSizeIndicator';
import { Prompt } from '../../../../components/Dialog';
import { FileIcon } from '../../../../components/FileIcon';
import { ListItemLayout } from '../../../../components/ListItemLayout';
import {
  SectionNavigatorHeader,
  type SectionNavigatorSectionContentProps,
} from '../../SectionNavigator';
import { useChannelDetailContext } from '../../ChannelDetailContext';
import { ChannelFilesEmpty } from './ListStates';
import {
  ChannelDetailListLoadErrorUI,
  ChannelDetailListLoadingNextPageUI,
} from '../../ListStates';
import { useChannelDetailEmptyPlaceholder } from '../../hooks/useChannelDetailEmptyPlaceholder';
import { useChannelDetailFirstPageLoadRetry } from '../../hooks/useChannelDetailFirstPageLoadRetry';
import type { ChannelFileItem } from './ChannelFilesView.utils';
import { useChannelFilesSearch } from './useChannelFilesSearch';

// Wraps each virtualized file row so the horizontal inset lands on a stable class instead of
// padding the full-bleed sticky month headers.
const ChannelFilesItem = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  function ChannelFilesItem({ className, ...props }, ref) {
    return (
      <div
        {...props}
        className={clsx('str-chat__channel-detail__files-view__item', className)}
        ref={ref}
      />
    );
  },
);

// Wraps each sticky month header. react-virtuoso sets `position: sticky` but leaves `top: auto`,
// so headers would not pin and consecutive months would overlap; the class supplies `top: 0`.
const ChannelFilesGroup = forwardRef<HTMLDivElement, ComponentProps<'div'>>(
  function ChannelFilesGroup({ className, ...props }, ref) {
    return (
      <div
        {...props}
        className={clsx('str-chat__channel-detail__files-view__group', className)}
        ref={ref}
      />
    );
  },
);

const ChannelFilesSectionHeader = ({ timestamp }: { timestamp?: string }) => {
  const { t, tDateTimeParser } = useTranslationContext();
  const label = getDateString({
    format: 'MMMM YYYY',
    messageCreatedAt: timestamp,
    t,
    tDateTimeParser,
  });

  if (!label) return null;

  return (
    <div className='str-chat__channel-detail__files-view__section-header'>{label}</div>
  );
};

const getAttachmentFileName = (attachment: ChannelFileItem['attachment']) =>
  attachment.title || attachment.fallback || '';

const ChannelFileListItem = ({ item }: { item: ChannelFileItem }) => {
  const { FileSizeIndicator = DefaultFileSizeIndicator } = useComponentContext();
  const { attachment } = item;
  const fileName = getAttachmentFileName(attachment);
  const assetUrl = attachment.asset_url;
  const { file_size: fileSize, mime_type: mimeType } = attachment.custom ?? {};

  const LeadingSlot = useMemo(
    () =>
      function FileListItemIcon() {
        return (
          <FileIcon
            className='str-chat__channel-detail__files-view__list-item__icon'
            fileName={fileName}
            mimeType={mimeType}
            size='md'
          />
        );
      },
    [mimeType, fileName],
  );

  const sharedProps = useMemo(
    () => ({
      LeadingSlot,
      subtitle: <FileSizeIndicator fileSize={fileSize} />,
      subtitleClassName: 'str-chat__channel-detail__files-view__list-item__size',
      title: fileName,
      titleClassName: 'str-chat__channel-detail__files-view__list-item__name',
    }),
    [FileSizeIndicator, fileSize, fileName, LeadingSlot],
  );

  const linkRootProps = useMemo(
    () => ({
      className: 'str-chat__channel-detail__files-view__list-item',
      download: fileName || undefined,
      href: assetUrl,
      rel: 'noopener noreferrer',
      target: '_blank',
    }),
    [assetUrl, fileName],
  );

  const divRootProps = useMemo(
    () => ({ className: 'str-chat__channel-detail__files-view__list-item' }),
    [],
  );

  if (assetUrl) {
    return <ListItemLayout {...sharedProps} RootElement='a' rootProps={linkRootProps} />;
  }

  return <ListItemLayout {...sharedProps} RootElement='div' rootProps={divRootProps} />;
};

export type ChannelFilesViewProps = SectionNavigatorSectionContentProps;

export const ChannelFilesView: React.ComponentType<ChannelFilesViewProps> = () => {
  const { t } = useTranslationContext();
  const { close } = useChannelDetailContext();
  const { channelFilesSearchSource, fileItems, groupCounts, hasResultsLoaded, sections } =
    useChannelFilesSearch();
  const firstPageLoadRetry = useChannelDetailFirstPageLoadRetry(
    channelFilesSearchSource,
    {
      hasItemsToShow: fileItems.length > 0,
    },
  );

  const groupContent = useCallback(
    (groupIndex: number) => (
      <ChannelFilesSectionHeader timestamp={sections[groupIndex]?.timestamp} />
    ),
    [sections],
  );

  // In grouped mode `index` is the flat item index (0-based, excluding group headers), so it
  // indexes `fileItems` directly. `computeItemKey` is not passed: GroupedVirtuoso calls it with
  // the group+item location index and no item data, so the default position keys are used.
  const itemContent = useCallback(
    (index: number) => <ChannelFileListItem item={fileItems[index]} />,
    [fileItems],
  );

  const atBottomStateChange = useCallback(
    (atBottom: boolean) => {
      if (atBottom) channelFilesSearchSource.search();
    },
    [channelFilesSearchSource],
  );

  // The empty state shows once the first page has loaded, also while a later query runs.
  const EmptyPlaceholder = useChannelDetailEmptyPlaceholder(
    ChannelFilesEmpty,
    hasResultsLoaded,
  );

  const Footer = useMemo(
    () =>
      function ChannelFilesListFooter() {
        return (
          <ChannelDetailListLoadingNextPageUI searchSource={channelFilesSearchSource} />
        );
      },
    [channelFilesSearchSource],
  );

  const components = useMemo(
    () => ({
      EmptyPlaceholder,
      Footer,
      Group: ChannelFilesGroup,
      Item: ChannelFilesItem,
    }),
    [EmptyPlaceholder, Footer],
  );

  return (
    <div className='str-chat__channel-detail__files-view'>
      <SectionNavigatorHeader
        close={close}
        title={t('channelDetail.channelFilesView.files.title', 'Files')}
      />
      <Prompt.Body className='str-chat__channel-detail__files-view__body'>
        {firstPageLoadRetry.error ? (
          <ChannelDetailListLoadErrorUI
            error={firstPageLoadRetry.error}
            isRetrying={firstPageLoadRetry.isRetrying}
            retry={firstPageLoadRetry.retry}
          />
        ) : (
          <GroupedVirtuoso
            atBottomStateChange={atBottomStateChange}
            className='str-chat__virtualized-list str-chat__channel-detail__files-view__list'
            components={components}
            groupContent={groupContent}
            groupCounts={groupCounts}
            itemContent={itemContent}
          />
        )}
      </Prompt.Body>
    </div>
  );
};
