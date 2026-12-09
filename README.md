# Official React SDK for [Stream Chat](https://getstream.io/chat/sdk/react/)

<p align="center">
  <a href="https://getstream.io/chat/sdk/react/tutorial/">
    <img src=".readme-assets/stream-chat-react-cover.png" alt="Stream React Chat SDK" />
  </a>
</p>

> The official React components for Stream Chat, a service for
> building chat applications.

[![NPM](https://img.shields.io/npm/v/stream-chat-react.svg)](https://www.npmjs.com/package/stream-chat-react)
[![build](https://github.com/GetStream/stream-chat-react/actions/workflows/ci.yml/badge.svg)](https://github.com/GetStream/stream-chat-react/actions)
[![Component Reference](https://img.shields.io/badge/docs-component%20reference-blue.svg)](https://getstream.io/chat/docs/sdk/react/)
[![codecov](https://codecov.io/gh/GetStream/stream-chat-react/branch/master/graph/badge.svg)](https://codecov.io/gh/GetStream/stream-chat-react)

<img align="right" src="https://getstream.imgix.net/images/chat/chattutorialart@3x.png?auto=format,enhance" width="50%" />

**Quick Links**

- [Register](https://getstream.io/chat/trial/) to get an API key for Stream Chat
- [React Chat Tutorial](https://getstream.io/chat/react-chat/tutorial/)
- [AI Agent Skills](#build-with-ai-agents) for Claude Code, Cursor, and Codex
- [MCP Server](https://mcp.getstream.io/mcp)
- [Demo Apps](https://getstream.io/chat/demos/)
- [Component Docs](https://getstream.io/chat/docs/sdk/react/)
- [Chat UI Kit](https://getstream.io/chat/ui-kit/)
- [Internationalization](#internationalization)

With our component library, you can build a variety of chat use cases, including:

- Livestream like Twitch or YouTube
- In-game chat like Overwatch or Fortnite
- Team-style chat like Slack
- Messaging-style chat like WhatsApp or Facebook's Messenger
- Customer support chat like Drift or Intercom

## Current Version

**v15** is the current major version. Read the [v15 documentation](https://getstream.io/chat/docs/sdk/react/), find the latest release on the [releases page](https://github.com/GetStream/stream-chat-react/releases), and follow the [upgrade guide](https://getstream.io/chat/docs/sdk/react/release-guides/upgrade-to-v15/) to upgrade from v14.

Newer features include:

- **Polls**: create polls, vote and show the results in the message list
- **Pinned messages**: pin messages and list a channel's pinned messages
- **Voice messages**: record, send and play back voice recordings
- **Threads**: reply in threads and browse them in a thread list
- **Drafts**: keep unsent messages and replies as drafts
- **Message reminders**: get reminded about a message, or save it for later
- **Location sharing**: share a static or a live location
- **Delivery and read receipts**: show when a message was delivered and read
- **Message translation**: translate messages automatically into each user's language
- **AI components**: streaming responses, reasoning and tool call steps, and generative UI for AI assistants

## React Chat Tutorial

The best way to get started is to follow the [React Chat Tutorial](https://getstream.io/chat/react-chat/tutorial/). It shows you how to use this SDK to build a fully functional chat application and includes common customizations.

## Build with AI Agents

If you build with an AI coding agent, our [agent skills](https://getstream.io/agent-skills/docs/installation/) teach it how to use this SDK correctly. Install them once:

```bash
curl -fsSL https://getstream.io/cli.sh | bash
getstream init
```

Then reach for the [`/stream-react`](https://getstream.io/agent-skills/docs/skills/stream-react/) skill:

```
/stream-react scaffold a Next.js chat app with a channel list and a message view
/stream-react upgrade stream-chat-react to the latest major version
```

It can scaffold a new Next.js app with the SDK wired up, add Stream to an app you already have, audit an existing integration, or migrate between SDK major versions (including from Sendbird). Works with Claude Code, Cursor, Codex, and any other agent that reads the universal `.agents` location.

## Free for Makers

Stream is free for most side and hobby projects. To qualify, your project/company must have no more than 5 team members and earn less than $10k in monthly revenue.
For complete pricing and details visit our [Chat Pricing Page](https://getstream.io/chat/pricing/).

## Installation

### With NPM

`npm install stream-chat stream-chat-react`

### With Yarn

`yarn add stream-chat stream-chat-react`

## Example Applications

We have built demo applications showcasing a variety of chat use cases, including social messaging, team collaboration, customer support, livestream gaming, and virtual events. You can preview these [demos](https://getstream.io/chat/demos/) on our website.

## Documentation

We use a doc generator to build our [component documentation](https://getstream.io/chat/docs/sdk/react/). We provide a brief description of each chat component and define all of the props it accepts.

The React components are created using the [stream-chat](https://github.com/getstream/stream-chat-js) library. If you're customizing the components, you'll likely need to make additional calls to our Chat API using our JavaScript client, which has [documentation](https://getstream.io/chat/docs/javascript/) on our website.

## Component Reusability

For components that implement significant logic, it's helpful to split the component into two parts: a top-level component that handles functionality and a lower-level component that renders the UI. This way, you can swap UI without altering the logic that gives the component its functionality. We use this provider/consumer pattern frequently in the library, and the below example shows how to swap out the `Message` UI component with `CustomMessageUI` (using `WithComponents`), without affecting any logic in the application.

```jsx
<Channel>
  <Window>
    <ChannelHeader />
    <WithComponents overrides={{ MessageUI: CustomMessageUI }}>
      <MessageList />
    </WithComponents>
    <MessageComposer />
  </Window>
  <Thread />
</Channel>
```

### Customizing Styles

The preferred method for overriding the pre-defined styles in the library is a two-step process. First, import our bundled CSS into your main CSS file (or CSS file loaded with your chat application). Second, locate any Stream styles you want to override using either the browser inspector or by viewing the library code. You can then add selectors to your local CSS file to override our defaults (ideally within the stream-overrides layer). Layers (when ordered correctly, see example) ensure that your overrides take precedence even if your overriding selectors are less specific. For example:

```css title="index.css"
@layer stream, stream-overrides;

@import 'stream-chat-react/css/index.css' layer(stream);

@layer stream-overrides {
  /* your overrides */
}
```

## Internationalization

Our library supports auto-translation for various user languages. Please read our internationalization [documentation](https://getstream.io/chat/docs/sdk/react/features/app-experience/localization/) for further details and setup guidance.

## Contributing

We welcome code changes that improve this library or fix a problem. Please make sure to follow all best practices and add tests, if applicable, before submitting a pull request on GitHub. We are pleased to merge your code into the official repository if it meets a need. Make sure to sign our [Contributor License Agreement (CLA)](https://docs.google.com/forms/d/e/1FAIpQLScFKsKkAJI7mhCr7K9rEIOpqIDThrWxuvxnwUq2XkHyG154vQ/viewform) first. See our license file for more details.

## We are hiring!

We recently closed a [$38 million Series B funding round](https://techcrunch.com/2021/03/04/stream-raises-38m-as-its-chat-and-activity-feed-apis-power-communications-for-1b-users/) and are actively growing.
Our APIs are used by more than a billion end-users, and by working at Stream, you have the chance to make a huge impact on a team of very strong engineers.

Check out our current openings and apply via [Stream's website](https://getstream.io/team/#jobs).

## Acknowledgements

### lamejs

This project uses `lamejs` library under the LGPL license to convert the recorded audio to mp3 format.
The library source code is dynamically imported and used only if audio recording is enabled.

You can obtain the source code for `lamejs` from the [lamejs repository](https://github.com/gideonstele/lamejs) that is a fork of [the original JS library](https://github.com/zhuker/lamejs).
You can find the source code for LAME at https://lame.sourceforge.net and its license at: https://lame.sourceforge.net/license.txt

Using AI assistants (Cursor/Codex/Copilot):
See [AGENTS.md](./AGENTS.md) about repository and project structure, contribution guides.
To have an agent integrate this SDK into your own app, see [Build with AI Agents](#build-with-ai-agents).
