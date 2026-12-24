import type { MessageComposer } from 'stream-chat';

import { restorePreEditSnapshot, savePreEditSnapshot } from '../preEditSnapshot';
import {
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../mock-builders';

const user = generateUser();

const setup = async () => {
  const {
    channels: [channel],
  } = await initClientWithChannels({ customUser: user });
  return channel.messageComposer;
};

describe('preEditSnapshot', () => {
  it('restores composer text after cancelling edit', async () => {
    const composer = await setup();
    composer.textComposer.setText('draft in progress');

    const message = generateMessage({ text: 'original message text', user });
    savePreEditSnapshot(composer);
    composer.initState({ composition: message });

    expect(composer.textComposer.text).toBe('original message text');

    restorePreEditSnapshot(composer);

    expect(composer.textComposer.text).toBe('draft in progress');
    expect(composer.editedMessage).toBeFalsy();
  });

  it('restores empty text if composer was empty before edit', async () => {
    const composer = await setup();
    expect(composer.textComposer.text).toBe('');

    const message = generateMessage({ text: 'some text', user });
    savePreEditSnapshot(composer);
    composer.initState({ composition: message });

    restorePreEditSnapshot(composer);

    expect(composer.textComposer.text).toBe('');
    expect(composer.editedMessage).toBeFalsy();
  });

  it('falls back to clear() when no snapshot exists', async () => {
    const composer = await setup();
    composer.textComposer.setText('some text');

    restorePreEditSnapshot(composer);

    expect(composer.textComposer.text).toBe('');
  });

  it('does not overwrite snapshot when entering edit mode twice', async () => {
    const composer = await setup();
    composer.textComposer.setText('my draft');

    savePreEditSnapshot(composer);
    composer.initState({ composition: generateMessage({ text: 'first edit', user }) });

    // The second save must not overwrite the original snapshot.
    savePreEditSnapshot(composer);
    composer.initState({ composition: generateMessage({ text: 'second edit', user }) });

    expect(composer.textComposer.text).toBe('second edit');

    restorePreEditSnapshot(composer);

    expect(composer.textComposer.text).toBe('my draft');
  });

  it.each([
    [
      'was saved',
      async (composer: MessageComposer) => {
        vi.spyOn(composer.channel.messageOperations, 'update').mockResolvedValue(
          undefined,
        );
        await composer.update();
      },
    ],
    ['was cleared', (composer: MessageComposer) => composer.clear()],
  ])('takes a new snapshot after an edit that %s', async (_, endEdit) => {
    const composer = await setup();
    composer.textComposer.setText('before the first edit');
    savePreEditSnapshot(composer);
    composer.initState({ composition: generateMessage({ text: 'first edit', user }) });
    composer.textComposer.setText('first edit, changed');
    await endEdit(composer);
    expect(composer.editedMessage).toBeFalsy();

    composer.textComposer.setText('before the second edit');
    savePreEditSnapshot(composer);
    composer.initState({ composition: generateMessage({ text: 'second edit', user }) });
    restorePreEditSnapshot(composer);

    expect(composer.textComposer.text).toBe('before the second edit');
    expect(composer.editedMessage).toBeFalsy();
  });
});
