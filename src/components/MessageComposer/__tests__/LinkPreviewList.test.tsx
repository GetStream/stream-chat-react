import {
  generateChannel,
  generateMember,
  generateMessage,
  generateScrapedImageAttachment,
  generateUser,
  initClientWithChannels,
} from '../../../mock-builders';
import {
  act,
  cleanup,
  fireEvent,
  render,
  type RenderResult,
  screen,
} from '@testing-library/react';
import type React from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import { Chat } from '../../Chat';
import { Channel } from '../../Channel';
import { WithComponents } from '../../../context';
import type { ChannelProps } from '../../Channel';

import type {
  Attachment,
  LinkPreview,
  Channel as StreamChannel,
  StreamChat,
} from 'stream-chat';
import { LinkPreviewStatus } from 'stream-chat';
import type { GenerateChannelOptions } from '../../../mock-builders/generator/channel';
import { LinkPreviewCard, LinkPreviewList } from '../LinkPreviewList';
import type { LinkPreviewListProps } from '../LinkPreviewList';

const LINK_PREVIEW_TEST_ID = 'link-preview-card';
const userId = 'userId';
const username = 'username';
const mentionId = 'mention-id';
const mentionName = 'mention-name';
const user1 = generateUser({ id: userId, name: username });
const mentionUser = generateUser({
  id: mentionId,
  name: mentionName,
});
const mainListMessage = generateMessage({ user: user1 });
const threadMessage = generateMessage({
  parent_id: mainListMessage.id,
  type: 'reply',
  user: user1,
});
const mockedChannelData = generateChannel(
  fromPartial<GenerateChannelOptions>({
    members: [generateMember({ user: user1 }), generateMember({ user: mentionUser })],
    messages: [mainListMessage],
    threads: [threadMessage],
  }),
);

const renderComponent = async ({
  channelProps = {},
  client,
  linkPreviewListProps = {},
}: {
  channelProps?: Partial<ChannelProps>;
  client?: StreamChat;
  linkPreviewListProps?: Partial<LinkPreviewListProps>;
} = {}) => {
  let renderResult: RenderResult;
  await act(() => {
    renderResult = render(
      <Chat client={client}>
        <Channel {...channelProps}>
          <LinkPreviewList {...linkPreviewListProps} />
        </Channel>
      </Chat>,
    );
  });

  return { ...renderResult };
};

const setup = async () => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [mockedChannelData],
  });
  return { channel, client };
};

describe('LinkPreviewList', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const previews = Array.from({ length: 4 })
    .map(() =>
      generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({ status: LinkPreviewStatus.LOADED }),
      ),
    )
    .reduce((acc, p) => {
      acc.set(p.og_scrape_url, p);
      return acc;
    }, new Map());

  it('renders previews for each link', async () => {
    const { channel, client } = await setup();
    await renderComponent({
      channelProps: { channel },
      client,
      linkPreviewListProps: { displayLinkCount: previews.size },
    });
    await act(() => {
      channel.messageComposer.linkPreviewsManager.state.next({ previews });
    });
    const linkPreviewCards = screen.getAllByTestId(LINK_PREVIEW_TEST_ID);
    expect(linkPreviewCards).toHaveLength(previews.size);
    Array.from(previews.values()).forEach((p, i) => {
      expect(linkPreviewCards[i]).toHaveTextContent(p.title);
    });
  });
  it('does not render if no previews are available', async () => {
    const previews = new Map();
    const { channel, client } = await setup();
    await renderComponent({
      channelProps: { channel },
      client,
    });
    await act(() => {
      channel.messageComposer.linkPreviewsManager.state.next({ previews });
    });
    const linkPreviewCards = screen.queryAllByTestId(LINK_PREVIEW_TEST_ID);
    expect(linkPreviewCards).toHaveLength(0);
  });

  it('still renders link previews when quoting a message', async () => {
    const { channel, client } = await setup();
    await renderComponent({
      channelProps: { channel },
      client,
    });
    await act(() => {
      channel.messageComposer.linkPreviewsManager.state.next({ previews });
      channel.messageComposer.state.partialNext({ quotedMessage: generateMessage() });
    });
    const linkPreviewCards = screen.queryAllByTestId(LINK_PREVIEW_TEST_ID);
    expect(linkPreviewCards).toHaveLength(1);
  });
});

const renderLinkPreviewCard = async ({
  channel,
  client,
  components,
  linkPreview,
}: {
  channel: StreamChannel;
  client: StreamChat;
  components?: React.ComponentProps<typeof WithComponents>['overrides'];
  linkPreview: Attachment | LinkPreview;
}) => {
  let result: RenderResult;
  const card = <LinkPreviewCard linkPreview={linkPreview as LinkPreview} />;
  await act(() => {
    result = render(
      <Chat client={client}>
        <Channel channel={channel}>
          {components ? (
            <WithComponents overrides={components}>{card}</WithComponents>
          ) : (
            card
          )}
        </Channel>
      </Chat>,
    );
  });
  return result;
};
describe('LinPreviewCard', () => {
  it('renders for loaded preview', async () => {
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          og_scrape_url: 'og_scrape_url',
          status: LinkPreviewStatus.LOADED,
          text: 'text',
          title: 'title',
        }),
      ),
    });
    expect(screen.getByTestId(LINK_PREVIEW_TEST_ID)).toBeInTheDocument();
    expect(screen.getByText('title')).toBeInTheDocument();
    expect(screen.getByText('text')).toBeInTheDocument();
    expect(screen.getByTestId('link-preview-card-dismiss-btn')).toBeInTheDocument();
  });
  it('renders for loading preview', async () => {
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          og_scrape_url: 'og_scrape_url',
          status: LinkPreviewStatus.LOADING,
          text: 'text',
          title: 'title',
        }),
      ),
    });
    const card = screen.getByTestId(LINK_PREVIEW_TEST_ID);
    expect(card).toBeInTheDocument();
    expect(card).toHaveClass('str-chat__link-preview-card--loading');
  });
  it('does not render dismissed preview', async () => {
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          og_scrape_url: 'og_scrape_url',
          status: LinkPreviewStatus.DISMISSED,
          text: 'text',
          title: 'title',
        }),
      ),
    });
    expect(screen.queryByTestId(LINK_PREVIEW_TEST_ID)).not.toBeInTheDocument();
  });
  it('does not render failed preview', async () => {
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          og_scrape_url: 'og_scrape_url',
          status: LinkPreviewStatus.FAILED,
          text: 'text',
          title: 'title',
        }),
      ),
    });
    expect(screen.queryByTestId(LINK_PREVIEW_TEST_ID)).not.toBeInTheDocument();
  });
  it('does not render pending preview', async () => {
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          og_scrape_url: 'og_scrape_url',
          status: LinkPreviewStatus.PENDING,
          text: 'text',
          title: 'title',
        }),
      ),
    });
    expect(screen.queryByTestId(LINK_PREVIEW_TEST_ID)).not.toBeInTheDocument();
  });
  it('uses image_url as the thumbnail source, never title_link', async () => {
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          image_url: 'https://example.com/image.png',
          status: LinkPreviewStatus.LOADED,
          thumb_url: 'https://example.com/thumb.png',
          title_link: 'https://example.com/page',
        }),
      ),
    });
    expect(screen.getByTestId('str-chat__base-image')).toHaveAttribute(
      'src',
      'https://example.com/image.png',
    );
  });
  it('falls back to thumb_url when the preview has no image_url', async () => {
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          image_url: undefined,
          status: LinkPreviewStatus.LOADED,
          thumb_url: 'https://example.com/thumb.png',
          title_link: 'https://example.com/page',
        }),
      ),
    });
    expect(screen.getByTestId('str-chat__base-image')).toHaveAttribute(
      'src',
      'https://example.com/thumb.png',
    );
  });
  it('renders the BaseImage from ComponentContext as the thumbnail', async () => {
    const CustomBaseImage = ({ src, title }: { src?: string; title?: string }) => (
      <div data-src={src} data-testid='custom-base-image' title={title} />
    );
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      components: { BaseImage: CustomBaseImage },
      linkPreview: fromPartial<LinkPreview>({
        image_url: 'https://example.com/image.png',
        og_scrape_url: 'https://example.com',
        status: LinkPreviewStatus.LOADED,
        title: 'title',
      }),
    });
    const image = screen.getByTestId('custom-base-image');
    expect(image).toHaveAttribute('data-src', 'https://example.com/image.png');
    expect(image).toHaveAttribute('title', 'title');
    expect(screen.queryByTestId('str-chat__base-image')).not.toBeInTheDocument();
  });
  it('renders no thumbnail when the preview has only a title_link', async () => {
    const { channel, client } = await setup();
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          image_url: undefined,
          status: LinkPreviewStatus.LOADED,
          thumb_url: undefined,
          title_link: 'https://example.com/page',
        }),
      ),
    });
    expect(screen.queryByTestId('str-chat__base-image')).not.toBeInTheDocument();
  });
  it('allows to dismiss a preview', async () => {
    const { channel, client } = await setup();
    const dismissPreviewMock = vi.spyOn(
      channel.messageComposer.linkPreviewsManager,
      'dismissPreview',
    );
    await renderLinkPreviewCard({
      channel,
      client,
      linkPreview: generateScrapedImageAttachment(
        fromPartial<Partial<Attachment>>({
          status: LinkPreviewStatus.LOADED,
        }),
      ),
    });

    fireEvent.click(screen.getByTestId('link-preview-card-dismiss-btn'));
    expect(dismissPreviewMock).toHaveBeenCalled();
  });
});
