import React from 'react';
import { findAndReplace } from 'hast-util-find-and-replace';
import { u } from 'unist-builder';
import { render, screen } from '@testing-library/react';
import {
  getRenderTextMentionEntities,
  mentionsMarkdownPlugin,
  messageHasMentions,
} from '../rehypePlugins';
import {
  htmlToTextPlugin,
  imageToLink,
  keepLineBreaksPlugin,
  plusPlusToEmphasis,
  remarkIgnoreMarkdown,
} from '../remarkPlugins';
import { defaultAllowedTagNames, renderText } from '../renderText';
import { fromPartial } from '@total-typescript/shoehorn';
import type { UserGroupResponse } from 'stream-chat';
import { generateUser } from '../../../../mock-builders';

const strikeThroughText = '~~xxx~~';

const userMentions = (users) => ({
  messageMentionEntities: getRenderTextMentionEntities({ mentioned_users: users }),
});

describe(`renderText`, () => {
  it('wraps every link entirely even though the link roots are the same', () => {
    const Markdown = renderText('copilot.com\ncopilot.com/guide\ncopilot.com/about?');
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('parses correctly text with markdown links', () => {
    const Markdown = renderText('a [link](https://www.youtube.com/)');
    const { container } = render(Markdown);
    expect(container).toHaveTextContent('a link');
    expect(container).toMatchSnapshot();
  });

  it('linkifies a URL with an uppercase scheme like a lowercase one', () => {
    const Markdown = renderText('see HTTPS://en.wikipedia.org/wiki/Apple');
    render(Markdown);
    const link = screen.getByRole('link', { name: 'en.wikipedia.org/wiki/Apple' });
    expect(link).toHaveClass('str-chat__message-url-link');
    expect(link).toHaveAttribute('href', 'HTTPS://en.wikipedia.org/wiki/Apple');
  });

  it('handles the special case where user name matches to an e-mail pattern - 1', () => {
    const Markdown = renderText(
      'Hello @username@email.com, is username@email.com your @primary e-mail?',
      userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('handles the special case where user name matches to an e-mail pattern - 2', () => {
    const Markdown = renderText(
      'username@email.com @username@email.com is this the right address?',
      userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('handles the special case where user name matches to an e-mail pattern - 3', () => {
    const Markdown = renderText(
      '@username@email.com @username@email.com @username@email.com @username@email.com',
      userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('handles the special case where user name matches to an e-mail pattern - 4', () => {
    const Markdown = renderText(
      '@username@email.com @username@email.com username@email.com @username@email.com',
      userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('handles the special case where role name matches an e-mail pattern', () => {
    const Markdown = renderText('Hello @support@example.com', {
      messageMentionEntities: [
        {
          id: 'support@example.com',
          mentionType: 'role',
          name: 'support@example.com',
        },
      ],
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          Hello 
          <span
            class="str-chat__message-mention"
            data-mention-id="support@example.com"
            data-mention-type="role"
            dir="auto"
          >
            @support@example.com
          </span>
        </p>
      </div>
    `);
  });

  it('handles the special case where user-group name matches an e-mail pattern', () => {
    const Markdown = renderText('Hello @backend@stream.io', {
      messageMentionEntities: [
        {
          id: 'backend-team',
          mentionType: 'user_group',
          name: 'backend@stream.io',
        },
      ],
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          Hello 
          <span
            class="str-chat__message-mention"
            data-mention-id="backend-team"
            data-mention-type="user_group"
            dir="auto"
          >
            @backend@stream.io
          </span>
        </p>
      </div>
    `);
  });

  it('wraps user-group mentions by id even when the entity also has a name', () => {
    const Markdown = renderText('Hello @backend-team', {
      messageMentionEntities: [
        {
          id: 'backend-team',
          mentionType: 'user_group',
          name: 'Backend Team',
        },
      ],
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          Hello 
          <span
            class="str-chat__message-mention"
            data-mention-id="backend-team"
            data-mention-type="user_group"
            dir="auto"
          >
            @backend-team
          </span>
        </p>
      </div>
    `);
  });

  it('wraps multi-word mention names without consuming following text', () => {
    const Markdown = renderText('Hello @React support hey', {
      messageMentionEntities: [
        {
          id: 'react-support',
          mentionType: 'user_group',
          name: 'React support',
        },
      ],
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          Hello 
          <span
            class="str-chat__message-mention"
            data-mention-id="react-support"
            data-mention-type="user_group"
            dir="auto"
          >
            @React support
          </span>
           hey
        </p>
      </div>
    `);
  });

  it('does not match a multi-word mention name as a prefix of a longer token', () => {
    const Markdown = renderText('Hello @React supportive hey', {
      messageMentionEntities: [
        {
          id: 'react-support',
          mentionType: 'user_group',
          name: 'React support',
        },
      ],
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          Hello @React supportive hey
        </p>
      </div>
    `);
  });

  it('renders custom mention', () => {
    const mentionNodes = [];
    const CustomMention = (props) => {
      mentionNodes.push(props.node);
      return (
        <span
          className='my-mention'
          data-node-mentioned-entity-id={props.node.mentionedEntity.id}
        >
          {props.children}
        </span>
      );
    };
    const Markdown = renderText(
      '@username@email.com @username@email.com username@email.com @username@email.com',
      {
        ...userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
        customMarkDownRenderers: {
          mention: CustomMention,
        },
      },
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
    expect(mentionNodes).not.toHaveLength(0);
    mentionNodes.forEach((node) => expect(node).not.toHaveProperty('mentionedUser'));
  });

  it('renders mentions as plain text without messageMentionEntities', () => {
    const { container } = render(renderText('Hello @alice'));
    expect(container.querySelector('.str-chat__message-mention')).toBeNull();
    expect(container).toHaveTextContent('Hello @alice');
  });

  it('highlights the mention entities passed to the exported mentionsMarkdownPlugin', () => {
    const Markdown = renderText('Hello @alice', {
      getRehypePlugins: (defaultPlugins) => [
        mentionsMarkdownPlugin(
          getRenderTextMentionEntities({
            mentioned_users: [generateUser({ id: 'alice-id', name: 'alice' })],
          }),
        ),
        ...defaultPlugins,
      ],
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          Hello 
          <span
            class="str-chat__message-mention"
            data-mention-id="alice-id"
            data-mention-type="user"
            data-user-id="alice-id"
            dir="auto"
          >
            @alice
          </span>
        </p>
      </div>
    `);
  });

  it.each([
    [
      'user',
      'Hello @alice',
      { id: 'alice', mentionType: 'user' as const, name: 'alice' },
    ],
    [
      'channel',
      'Hello @channel',
      { id: 'channel', mentionType: 'channel' as const, name: 'channel' },
    ],
    ['here', 'Hello @here', { id: 'here', mentionType: 'here' as const, name: 'here' }],
    [
      'role',
      'Hello @admin',
      { id: 'admin', mentionType: 'role' as const, name: 'admin' },
    ],
    [
      'user_group',
      'Hello @Backend Team',
      {
        id: 'backend-team',
        mentionType: 'user_group' as const,
        name: 'Backend Team',
      },
    ],
  ])(
    'renders a mention tag for %s mentions regardless of channel capabilities',
    (_, text, mentionEntity) => {
      const Markdown = renderText(text, {
        messageMentionEntities: [mentionEntity],
      });
      const { container } = render(Markdown);

      expect(container.querySelector('.str-chat__message-mention')).not.toBeNull();
      expect(container).toHaveTextContent(text);
    },
  );

  it('renders non-user mentions through the unified mention node contract', () => {
    const CustomMention = (props) => (
      <span
        data-node-mentioned-entity-id={props.node.mentionedEntity.id}
        data-node-mentioned-entity-type={props.node.mentionedEntity.mentionType}
      >
        {props.children}
      </span>
    );
    const Markdown = renderText('Hello @channel and @admin', {
      customMarkDownRenderers: {
        mention: CustomMention,
      },
      messageMentionEntities: [
        { id: 'channel', mentionType: 'channel', name: 'channel' },
        { id: 'admin', mentionType: 'role', name: 'admin' },
      ],
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          Hello 
          <span
            data-node-mentioned-entity-id="channel"
            data-node-mentioned-entity-type="channel"
          >
            @channel
          </span>
           and 
          <span
            data-node-mentioned-entity-id="admin"
            data-node-mentioned-entity-type="role"
          >
            @admin
          </span>
        </p>
      </div>
    `);
  });

  describe('mentions whose display text several entities share', () => {
    const getMentionAttributes = (container: HTMLElement) =>
      Array.from(container.querySelectorAll('.str-chat__message-mention')).map(
        (mention) => ({
          mentionId: mention.getAttribute('data-mention-id'),
          mentionType: mention.getAttribute('data-mention-type'),
          text: mention.textContent,
          userId: mention.getAttribute('data-user-id'),
        }),
      );

    it('highlights @Alice without an ID when two users are named Alice', () => {
      const { container } = render(
        renderText(
          'Hi @Alice and @Alice',
          userMentions([
            { id: 'alice-1', name: 'Alice' },
            { id: 'alice-2', name: 'Alice' },
          ]),
        ),
      );

      expect(getMentionAttributes(container)).toEqual([
        { mentionId: null, mentionType: 'user', text: '@Alice', userId: null },
        { mentionId: null, mentionType: 'user', text: '@Alice', userId: null },
      ]);
    });

    it.each([
      ['a role', '@admin', { mentioned_roles: ['admin'] }, 'admin'],
      ['@channel', '@channel', { mentioned_channel: true }, 'channel'],
      ['@here', '@here', { mentioned_here: true }, 'here'],
      [
        'a user group',
        '@Backend',
        {
          mentioned_groups: [
            fromPartial<UserGroupResponse>({ id: 'g-1', name: 'Backend' }),
          ],
        },
        'Backend',
      ],
    ])(
      'highlights a mention without an ID or type when a user name matches %s',
      (_, text, otherMentions, userName) => {
        const { container } = render(
          renderText(`Hi ${text}`, {
            messageMentionEntities: getRenderTextMentionEntities({
              mentioned_users: [generateUser({ id: 'user-1', name: userName })],
              ...otherMentions,
            }),
          }),
        );

        expect(getMentionAttributes(container)).toEqual([
          { mentionId: null, mentionType: null, text, userId: null },
        ]);
      },
    );

    it('keeps every attribute on an unambiguous mention next to an ambiguous one', () => {
      const { container } = render(
        renderText(
          'Hi @Alice and @Bob',
          userMentions([
            { id: 'alice-1', name: 'Alice' },
            { id: 'bob', name: 'Bob' },
            { id: 'alice-2', name: 'Alice' },
          ]),
        ),
      );

      expect(getMentionAttributes(container)).toEqual([
        { mentionId: null, mentionType: 'user', text: '@Alice', userId: null },
        { mentionId: 'bob', mentionType: 'user', text: '@Bob', userId: 'bob' },
      ]);
    });

    it('renders the same attributes whatever the order of the mentioned users', () => {
      const users = [
        { id: 'alice-1', name: 'Alice' },
        { id: 'bob', name: 'Bob' },
        { id: 'alice-2', name: 'Alice' },
      ];
      const text = 'Hi @Alice and @Bob';
      const { container: inOrder } = render(renderText(text, userMentions(users)));
      const { container: reversed } = render(
        renderText(text, userMentions([...users].reverse())),
      );

      expect(getMentionAttributes(reversed)).toEqual(getMentionAttributes(inOrder));
    });

    it('treats a user group whose ID matches a role as ambiguous only for that text', () => {
      const { container } = render(
        renderText('Hi @admin and @Admins', {
          messageMentionEntities: getRenderTextMentionEntities({
            mentioned_groups: [
              fromPartial<UserGroupResponse>({ id: 'admin', name: 'Admins' }),
            ],
            mentioned_roles: ['admin'],
          }),
        }),
      );

      expect(getMentionAttributes(container)).toEqual([
        { mentionId: null, mentionType: null, text: '@admin', userId: null },
        { mentionId: 'admin', mentionType: 'user_group', text: '@Admins', userId: null },
      ]);
    });

    it('treats the same user listed twice as one entity', () => {
      const { container } = render(
        renderText(
          'Hi @Alice',
          userMentions([
            { id: 'alice-1', name: 'Alice' },
            { id: 'alice-1', name: 'Alice' },
          ]),
        ),
      );

      expect(getMentionAttributes(container)).toEqual([
        { mentionId: 'alice-1', mentionType: 'user', text: '@Alice', userId: 'alice-1' },
      ]);
    });

    it('passes every candidate to a custom mention renderer', () => {
      const mentionNodes = [];
      const CustomMention = (props) => {
        mentionNodes.push(props.node);
        return <span>{props.children}</span>;
      };

      render(
        renderText('Hi @admin', {
          customMarkDownRenderers: { mention: CustomMention },
          messageMentionEntities: getRenderTextMentionEntities({
            mentioned_roles: ['admin'],
            mentioned_users: [generateUser({ id: 'user-1', name: 'admin' })],
          }),
        }),
      );

      expect(mentionNodes).toHaveLength(1);
      expect(mentionNodes[0].mentionedEntity).toBe(mentionNodes[0].mentionedEntities[0]);
      expect(
        mentionNodes[0].mentionedEntities.map(({ id, mentionType }) => ({
          id,
          mentionType,
        })),
      ).toEqual([
        { id: 'user-1', mentionType: 'user' },
        { id: 'admin', mentionType: 'role' },
      ]);
    });
  });

  it('renders standard markdown text', () => {
    const Markdown = renderText('Hi, shall we meet on **Tuesday**?');
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('renders remark-gfm list and strikethrough correctly', () => {
    const Markdown = renderText(
      'Pick a time to meet:\n- Wednesday\n- Thursday\n- ~~Sunday~~\n- ~Monday~\n',
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it("handles the special case where there's at least one mention and @ symbol at the end", () => {
    const Markdown = renderText(
      '@username@email.com @',
      userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('handles the special case where there are pronouns in the name', () => {
    const Markdown = renderText(
      'hey, @John (they/them), how are you?',
      userMentions([{ id: 'john', name: 'John (they/them)' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('handles the special case where there is a forward slash in the name', () => {
    const Markdown = renderText(
      'hey, @John/Cena, how are you?',
      userMentions([{ id: 'john', name: 'John/Cena' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('handles the special case where there is a backslash in the name', () => {
    const Markdown = renderText(
      'hey, @John\\Cena, how are you?',
      userMentions([{ id: 'john', name: 'John\\Cena' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchSnapshot();
  });

  it('parses user mention to default format', () => {
    const Markdown = renderText(
      '@username@email.com',
      userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
    );
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          <span
            class="str-chat__message-mention"
            data-mention-id="id-username@email.com"
            data-mention-type="user"
            data-user-id="id-username@email.com"
            dir="auto"
          >
            @username@email.com
          </span>
        </p>
      </div>
    `);
  });

  it('allows to override rehype plugins', () => {
    const customPlugin = () => (tree) => tree;
    const getRehypePlugins = () => [customPlugin];
    const Markdown = renderText('@username@email.com', {
      ...userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
      getRehypePlugins,
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          @
          <a
            class=""
            href="mailto:username@email.com"
            rel="nofollow noreferrer noopener"
            target="_blank"
          >
            username@email.com
          </a>
        </p>
      </div>
    `);
  });

  it('allows to merge custom rehype plugins followed by default rehype plugins', () => {
    const customPlugin = () => (tree) =>
      findAndReplace(tree, [/.*@.*/, () => u('text', '#')]);
    const getRehypePlugins = (defaultPlugins) => [customPlugin, ...defaultPlugins];
    const Markdown = renderText('@username@email.com', {
      ...userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
      getRehypePlugins,
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          #
          <a
            class=""
            href="mailto:username@email.com"
            rel="nofollow noreferrer noopener"
            target="_blank"
          >
            #
          </a>
        </p>
      </div>
    `);
  });

  it('allows to merge default rehype plugins followed by custom rehype plugins', () => {
    const customPlugin = () => (tree) =>
      findAndReplace(tree, [/.*@.*/, () => u('text', '#')]);
    const getRehypePlugins = (defaultPlugins) => [...defaultPlugins, customPlugin];
    const Markdown = renderText('@username@email.com', {
      ...userMentions([{ id: 'id-username@email.com', name: 'username@email.com' }]),
      getRehypePlugins,
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          <span
            class="str-chat__message-mention"
            data-mention-id="id-username@email.com"
            data-mention-type="user"
            data-user-id="id-username@email.com"
            dir="auto"
          >
            #
          </span>
        </p>
      </div>
    `);
  });

  it('renders strikethrough', () => {
    const Markdown = renderText(strikeThroughText);
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          <del>
            xxx
          </del>
        </p>
      </div>
    `);
  });

  it('allows to override remark plugins', () => {
    const customPlugin = () => (tree) => tree;
    const getRemarkPlugins = () => [customPlugin];
    const Markdown = renderText(strikeThroughText, { getRemarkPlugins });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          ~~xxx~~
        </p>
      </div>
    `);
  });

  it('executes remark-gfm before the custom remark plugins are executed', () => {
    const replace = () => u('text', '#');
    const customPlugin = () => (tree) =>
      findAndReplace(tree, [new RegExp(strikeThroughText), replace]);

    const getRemarkPluginsFirstCustom = (defaultPlugins) => [
      customPlugin,
      ...defaultPlugins,
    ];
    const getRemarkPluginsFirstDefault = (defaultPlugins) => [
      ...defaultPlugins,
      customPlugin,
    ];
    [getRemarkPluginsFirstCustom, getRemarkPluginsFirstDefault].forEach(
      (getRemarkPlugins) => {
        const Markdown = renderText(strikeThroughText, {
          getRemarkPlugins,
        });
        const { container } = render(Markdown);
        expect(container.innerHTML).toBe('<p><del>xxx</del></p>');
      },
    );
  });

  it('allows to render custom elements', () => {
    const customTagName = 'xxx';
    const text = 'a b c';
    const replace = (match) =>
      u('element', { properties: {}, tagName: customTagName }, [u('text', match)]);
    const customPlugin = () => (tree) => findAndReplace(tree, [/b/, replace]);
    const getRehypePlugins = (defaultPlugins) => [customPlugin, ...defaultPlugins];
    const Markdown = renderText(text, {
      allowedTagNames: [...defaultAllowedTagNames, customTagName],
      getRehypePlugins,
    });
    const { container } = render(Markdown);
    expect(container).toMatchInlineSnapshot(`
      <div>
        <p>
          a 
          <xxx>
            b
          </xxx>
           c
        </p>
      </div>
    `);
  });
});

const lineBreaks = '\n\n\n';
const paragraphText = `a${lineBreaks}b${lineBreaks}c`;
const unorderedListText = `* item 1${lineBreaks}* item 2${lineBreaks}* item 3`;
const orderedListText = `1. item 1${lineBreaks}2. item 2${lineBreaks}3. item 3`;
const headingText = `## Heading${lineBreaks}a`;
const codeBlockText = 'a\n\n\n```b```\n\n\nc';
const horizontalRuleText = `a${lineBreaks}---${lineBreaks}b`;
const blockquoteText = `a${lineBreaks}>b${lineBreaks}c`;
const withStrikeThroughText = `a${lineBreaks}${strikeThroughText}${lineBreaks}b`;
const tableText = `a${lineBreaks}| a | b  |  c |  d  |\n| - | :- | -: | :-: |\n| a | b  |  c |  d  |${lineBreaks}c`;
const multilineWithStrongText = 'This is **the first** line\n\nThis is the second line';

describe('messageHasMentions', () => {
  it.each([
    ['a user', { mentioned_users: [generateUser()] }],
    ['@channel', { mentioned_channel: true }],
    ['@here', { mentioned_here: true }],
    ['a role', { mentioned_roles: ['admin'] }],
    ['a user group', { mentioned_groups: [fromPartial<UserGroupResponse>({ id: 'g' })] }],
  ])('is true for a message that mentions %s', (_, metadata) => {
    expect(messageHasMentions(metadata)).toBe(true);
  });

  it('is false for a message without mentions', () => {
    expect(messageHasMentions(undefined)).toBe(false);
    expect(
      messageHasMentions({
        mentioned_channel: false,
        mentioned_groups: [],
        mentioned_here: false,
        mentioned_roles: [],
        mentioned_users: [],
      }),
    ).toBe(false);
  });
});

describe('keepLineBreaksPlugin', () => {
  const doRenderText = (text, present) => {
    const Markdown = renderText(text, {
      getRemarkPlugins: () => (present ? [keepLineBreaksPlugin] : []),
    });
    return render(Markdown).container;
  };

  describe('absent', () => {
    const present = false;
    it(`does not keep line breaks between paragraphs`, () => {
      const container = doRenderText(paragraphText, present);
      expect(container).toMatchSnapshot();
    });
    it(`does not keep line breaks between the items in an unordered list`, () => {
      const container = doRenderText(unorderedListText, present);
      expect(container).toMatchSnapshot();
    });
    it(`does not keep line breaks between the items in an ordered list`, () => {
      const container = doRenderText(orderedListText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line breaks natively under a heading`, () => {
      const container = doRenderText(headingText, present);
      expect(container).toMatchSnapshot();
    });
    it(`does not keep line breaks around a horizontal rule`, () => {
      const container = doRenderText(horizontalRuleText, present);
      expect(container).toMatchSnapshot();
    });
    it(`does not keep line breaks around a code block`, () => {
      const container = doRenderText(codeBlockText, present);
      expect(container).toMatchSnapshot();
    });
    it(`does not keep line breaks around a blockquote`, () => {
      const container = doRenderText(blockquoteText, present);
      expect(container).toMatchSnapshot();
    });
    it(`does not keep line breaks around a strikethrough`, () => {
      const container = doRenderText(withStrikeThroughText, present);
      expect(container).toMatchSnapshot();
    });
    it(`does not keep line breaks around a table`, () => {
      const container = doRenderText(tableText, present);
      expect(container).toMatchSnapshot();
    });
  });
  describe('present', () => {
    const present = true;
    it(`keeps line breaks between paragraphs`, () => {
      const container = doRenderText(paragraphText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line breaks between the items in an unordered list`, () => {
      const container = doRenderText(unorderedListText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line breaks between the items in an ordered list`, () => {
      const container = doRenderText(orderedListText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line breaks under a heading`, () => {
      const container = doRenderText(headingText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line breaks around a horizontal rule`, () => {
      const container = doRenderText(horizontalRuleText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line breaks around a code block`, () => {
      const container = doRenderText(codeBlockText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line breaks around a blockquote`, () => {
      const container = doRenderText(blockquoteText, present);
      expect(container).toMatchSnapshot();
    });

    it(`keeps line breaks around a strikethrough`, () => {
      const container = doRenderText(withStrikeThroughText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line breaks around a table`, () => {
      const container = doRenderText(tableText, present);
      expect(container).toMatchSnapshot();
    });
    it(`keeps line between lines with strong text`, () => {
      const container = doRenderText(multilineWithStrongText, present);
      expect(container).toMatchSnapshot();
    });
  });

  describe('with the default plugins (remark-gfm tables)', () => {
    const gfmTableText = '| h1 | h2 |\n| --- | --- |\n| a1 | a2 |\n| b1 | b2 |';

    const renderDefault = (text: string) => render(renderText(text)).container;

    it.each([
      ['a basic table', gfmTableText],
      [
        'a table with an alignment row',
        '| a | b |\n| :- | -: |\n| a1 | b1 |\n| a2 | b2 |',
      ],
      ['a table without outer pipes', 'h1 | h2\n-- | --\na1 | a2\nb1 | b2'],
      ['a table in a blockquote', '> | h |\n> | - |\n> | a |\n> | b |'],
    ])(
      'does not insert a break between the header row and the first data row in %s',
      (_, text) => {
        const container = renderDefault(text);
        const table = container.querySelector('table');

        expect(table).toBeInTheDocument();
        expect(table?.querySelector('br')).toBeNull();
        expect(table?.querySelector('tbody')?.firstElementChild?.tagName).toBe('TR');
        expect(table?.querySelectorAll('tbody > tr')).toHaveLength(2);
      },
    );

    it('keeps the breaks between paragraphs around a table', () => {
      const container = renderDefault(`a${lineBreaks}${gfmTableText}${lineBreaks}c`);
      const table = container.querySelector('table');

      expect(table?.querySelector('br')).toBeNull();
      expect(table?.querySelectorAll('tbody > tr')).toHaveLength(2);
      expect(
        Array.from(container.children).map((element) => element.tagName.toLowerCase()),
      ).toEqual(['p', 'br', 'br', 'table', 'br', 'br', 'p']);
    });
  });
});

describe('htmlToTextPlugin', () => {
  const renderTextWithHtml = (withPlugin) => {
    const textWithHtml = `
<div>
  <script>console.error('This error should not be logged from renderText.test.js!')</script>
</div>
`;
    const Markdown = renderText(textWithHtml, {
      getRemarkPlugins: () => (withPlugin ? [htmlToTextPlugin] : []),
    });
    return render(Markdown).container;
  };

  it(`absent does not keep HTML in text`, () => {
    const container = renderTextWithHtml(false);
    expect(container).toMatchSnapshot();
  });

  it(`present keeps HTML in text`, () => {
    const container = renderTextWithHtml(true);
    expect(container).toMatchSnapshot();
  });
});

describe('plusPlusToEmphasis', () => {
  const renderTextPlusPlus = (text, withPlugin = true) => {
    const Markdown = renderText(text, {
      getRemarkPlugins: () => (withPlugin ? [plusPlusToEmphasis] : []),
    });
    return render(Markdown).container;
  };

  it('++…++ renders as <ins> and ignores code/links', () => {
    renderTextPlusPlus(
      'This is ++inserted++ and `++not++` and [x](https://octodex.github.com/images/minion.png) ++also++',
    );
    expect(screen.getByText('inserted', { selector: 'ins' })).toBeInTheDocument();
    expect(screen.getByText('++not++', { selector: 'code' })).toBeInTheDocument();
    // The link text is left untransformed.
    expect(screen.getByRole('link', { name: 'x' })).toBeInTheDocument();
  });

  it('does not render ++…++  as <ins> if not present', () => {
    renderTextPlusPlus(
      'This is ++inserted++ and `++not++` and [x](https://octodex.github.com/images/minion.png) ++also++',
      false,
    );
    expect(screen.queryByText('inserted', { selector: 'ins' })).not.toBeInTheDocument();
    expect(screen.getByText('++not++', { selector: 'code' })).toBeInTheDocument();
    // The link text is left untransformed.
    expect(screen.getByRole('link', { name: 'x' })).toBeInTheDocument();
  });
});

describe('imageToLink', () => {
  const renderImageToLink = (text, withPlugin = true) => {
    const Markdown = renderText(text, {
      getRemarkPlugins: () => (withPlugin ? [imageToLink] : []),
    });
    return render(Markdown).container;
  };

  it('converts image link to anchor link', () => {
    renderImageToLink('Before ![x](https://octodex.github.com/images/minion.png) After');
    expect(
      screen.getByRole('link', { name: 'https://octodex.github.com/images/minion.png' }),
    ).toBeInTheDocument();
  });

  it('does not convert image link to anchor link if plugin is missing', () => {
    renderImageToLink(
      'Before ![x](https://octodex.github.com/images/minion.png) After',
      false,
    );
    expect(
      screen.queryByRole('link', {
        name: 'https://octodex.github.com/images/minion.png',
      }),
    ).not.toBeInTheDocument();
  });
});

describe('remarkIgnoreMarkdown', () => {
  const text = [
    headingText,
    paragraphText,
    unorderedListText,
    orderedListText,
    codeBlockText,
    horizontalRuleText,
    blockquoteText,
    withStrikeThroughText,
    tableText,
    multilineWithStrongText,
  ].join('\n');

  const renderWithPlugin = (plugins = []) => {
    const Markdown = renderText(text, {
      getRemarkPlugins: () => [...plugins, remarkIgnoreMarkdown],
    });
    return render(Markdown).container;
  };

  it('skips the markdown transformation and keeps the original escaped text and lines', () => {
    expect(renderWithPlugin().innerHTML).toBe(`<p>${text.replace(/>/g, '&gt;')}</p>`);
  });

  it('keeps line without keepLineBreaksPlugin', () => {
    expect(renderWithPlugin([keepLineBreaksPlugin]).innerHTML).toBe(
      renderWithPlugin().innerHTML,
    );
  });
});
