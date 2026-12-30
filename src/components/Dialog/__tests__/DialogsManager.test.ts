import { nanoid } from 'nanoid';

import { DialogManager } from '../service/DialogManager';

vi.mock('nanoid', () => ({
  nanoid: vi.fn(),
}));

const dialogId = 'dialogId';

describe('DialogManager', () => {
  it('initiates with provided options', () => {
    const id = 'XX';
    const dialogManager = new DialogManager({ id });
    expect(dialogManager.id).toBe(id);
  });

  it('initiates with default options', () => {
    vi.mocked(nanoid).mockReturnValue('mockedId');
    const dialogManager = new DialogManager();
    expect(dialogManager.id).toBe('mockedId');
  });

  it('creates a new closed dialog', () => {
    const dialogManager = new DialogManager();
    expect(Object.keys(dialogManager.state.getLatestValue().dialogsById)).toHaveLength(0);
    expect(dialogManager.getOrCreate({ id: dialogId })).toMatchObject({
      close: expect.any(Function),
      id: 'dialogId',
      isOpen: false,
      open: expect.any(Function),
      remove: expect.any(Function),
      toggle: expect.any(Function),
    });
    expect(Object.keys(dialogManager.state.getLatestValue().dialogsById)).toHaveLength(1);
    expect(dialogManager.openDialogCount).toBe(0);
  });

  it('defaults manager closeOnClickOutside to true', () => {
    const dialogManager = new DialogManager();
    expect(dialogManager.closeOnClickOutside).toBe(true);
  });

  it('accepts manager closeOnClickOutside config', () => {
    const dialogManager = new DialogManager({ closeOnClickOutside: false });
    expect(dialogManager.closeOnClickOutside).toBe(false);
  });

  it('retrieves an existing dialog', () => {
    const dialogManager = new DialogManager();
    dialogManager.state['next']((current: any) => ({
      ...current,
      dialogsById: { ...current.dialogsById, [dialogId]: { id: dialogId, isOpen: true } },
    }));
    expect(dialogManager.getOrCreate({ id: dialogId })).toMatchObject({
      id: 'dialogId',
      isOpen: true,
    });
    expect(Object.keys(dialogManager.state.getLatestValue().dialogsById)).toHaveLength(1);
  });

  it('creates a dialog if it does not exist on open', () => {
    const dialogManager = new DialogManager();
    dialogManager.open({ id: dialogId });
    expect(dialogManager.state.getLatestValue().dialogsById[dialogId]).toMatchObject({
      close: expect.any(Function),
      id: 'dialogId',
      isOpen: true,
      open: expect.any(Function),
      remove: expect.any(Function),
      toggle: expect.any(Function),
    });
    expect(dialogManager.openDialogCount).toBe(1);
  });

  it('tracks opened dialogs in stack order', () => {
    const dialogManager = new DialogManager();

    dialogManager.open({ id: 'first-dialog' });
    dialogManager.open({ id: 'second-dialog' });
    dialogManager.open({ id: 'third-dialog' });

    expect(dialogManager.state.getLatestValue().openedDialogIds).toEqual([
      'first-dialog',
      'second-dialog',
      'third-dialog',
    ]);
    expect(dialogManager.openDialogCount).toBe(3);

    dialogManager.close('third-dialog');

    expect(dialogManager.state.getLatestValue().openedDialogIds).toEqual([
      'first-dialog',
      'second-dialog',
    ]);
    expect(dialogManager.openDialogCount).toBe(2);
  });

  it('keeps closeOnEscape when it is omitted', () => {
    const dialogManager = new DialogManager();
    dialogManager.getOrCreate({ closeOnEscape: true, id: dialogId });

    dialogManager.getOrCreate({ id: dialogId });

    expect(dialogManager.get(dialogId)?.closeOnEscape).toBe(true);
  });

  it('keeps only the target dialog in the stack when opening with closeRest', () => {
    const dialogManager = new DialogManager();

    dialogManager.open({ id: 'first-dialog' });
    dialogManager.open({ id: 'second-dialog' });
    dialogManager.open({ id: dialogId }, true);

    expect(dialogManager.state.getLatestValue().openedDialogIds).toEqual([dialogId]);
    expect(dialogManager.openDialogCount).toBe(1);
  });

  it('opens existing dialog', () => {
    const dialogManager = new DialogManager();
    dialogManager.getOrCreate({ id: dialogId });
    dialogManager.open({ id: dialogId });
    expect(
      dialogManager.state.getLatestValue().dialogsById[dialogId].isOpen,
    ).toBeTruthy();
    expect(dialogManager.openDialogCount).toBe(1);
  });

  it('does not open already open dialog', () => {
    const dialogManager = new DialogManager();
    dialogManager.getOrCreate({ id: dialogId });
    dialogManager.open({ id: dialogId });
    dialogManager.open({ id: dialogId });
    expect(dialogManager.openDialogCount).toBe(1);
  });

  it('closes all other dialogsById before opening the target', () => {
    const dialogManager = new DialogManager();
    dialogManager.open({ id: 'xxx' });
    dialogManager.open({ id: 'yyy' });
    expect(dialogManager.openDialogCount).toBe(2);
    dialogManager.open({ id: dialogId }, true);
    const dialogs = dialogManager.state.getLatestValue().dialogsById;
    expect(dialogs.xxx.isOpen).toBeFalsy();
    expect(dialogs.yyy.isOpen).toBeFalsy();
    expect(
      dialogManager.state.getLatestValue().dialogsById[dialogId].isOpen,
    ).toBeTruthy();
    expect(dialogManager.openDialogCount).toBe(1);
  });

  it('closes opened dialog', () => {
    const dialogManager = new DialogManager();
    dialogManager.open({ id: dialogId });
    dialogManager.close(dialogId);
    expect(dialogManager.state.getLatestValue().dialogsById[dialogId].isOpen).toBeFalsy();
    expect(dialogManager.openDialogCount).toBe(0);
  });

  it('does not close already closed dialog', () => {
    const dialogManager = new DialogManager();
    dialogManager.open({ id: 'xxx' });
    dialogManager.open({ id: dialogId });
    dialogManager.close(dialogId);
    dialogManager.close(dialogId);
    expect(dialogManager.openDialogCount).toBe(1);
  });

  it('toggles the open state of a dialog', () => {
    const dialogManager = new DialogManager();
    dialogManager.open({ id: 'xxx' });
    dialogManager.open({ id: 'yyy' });
    dialogManager.toggle({ id: dialogId });
    expect(dialogManager.openDialogCount).toBe(3);
    dialogManager.toggle({ id: dialogId });
    expect(dialogManager.openDialogCount).toBe(2);
  });

  it('keeps single opened dialog when the toggling open dialog state', () => {
    const dialogManager = new DialogManager();

    dialogManager.open({ id: 'xxx' });
    dialogManager.open({ id: 'yyy' });
    dialogManager.toggle({ id: dialogId }, true);
    expect(dialogManager.openDialogCount).toBe(1);

    dialogManager.toggle({ id: dialogId }, true);
    expect(dialogManager.openDialogCount).toBe(0);
  });

  it('removes a dialog', () => {
    const dialogManager = new DialogManager();
    dialogManager.getOrCreate({ id: dialogId });
    dialogManager.open({ id: dialogId });
    dialogManager.remove(dialogId);
    expect(dialogManager.openDialogCount).toBe(0);
    expect(Object.keys(dialogManager.state.getLatestValue().dialogsById)).toHaveLength(0);
  });

  it('removes a dialog from the open stack', () => {
    const dialogManager = new DialogManager();

    dialogManager.open({ id: 'first-dialog' });
    dialogManager.open({ id: dialogId });
    dialogManager.remove('first-dialog');

    expect(dialogManager.state.getLatestValue().openedDialogIds).toEqual([dialogId]);
    expect(dialogManager.openDialogCount).toBe(1);
  });

  it('handles attempt to remove non-existent dialog', () => {
    const dialogManager = new DialogManager();
    dialogManager.getOrCreate({ id: dialogId });
    dialogManager.open({ id: dialogId });
    dialogManager.remove('xxx');
    expect(dialogManager.openDialogCount).toBe(1);
    expect(Object.keys(dialogManager.state.getLatestValue().dialogsById)).toHaveLength(1);
  });

  it('marks dialog for removal', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const dialogManager = new DialogManager();
    dialogManager.getOrCreate({ id: dialogId });
    dialogManager.open({ id: dialogId });
    dialogManager.markForRemoval(dialogId);

    vi.runAllTimers();

    expect(dialogManager.openDialogCount).toBe(0);
    expect(Object.keys(dialogManager.state.getLatestValue().dialogsById)).toHaveLength(0);
  });

  it('removes a dialog from the open stack as soon as it is marked for removal', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const dialogManager = new DialogManager();
    dialogManager.open({ id: 'underlying-dialog' });
    dialogManager.open({ id: dialogId });
    dialogManager.markForRemoval(dialogId);

    expect(dialogManager.state.getLatestValue().openedDialogIds).toEqual([
      'underlying-dialog',
    ]);
    expect(dialogManager.openDialogCount).toBe(1);

    vi.runAllTimers();
  });

  it('cancels dialog removal if it is referenced again quickly', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const dialogManager = new DialogManager();
    dialogManager.getOrCreate({ id: dialogId });
    dialogManager.open({ id: dialogId });
    dialogManager.markForRemoval(dialogId);
    dialogManager.getOrCreate({ id: dialogId });

    vi.runAllTimers();

    expect(dialogManager.openDialogCount).toBe(1);
    expect(Object.keys(dialogManager.state.getLatestValue().dialogsById)).toHaveLength(1);
  });

  it('restores an open dialog to the stack when pending removal is cancelled', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const dialogManager = new DialogManager();
    dialogManager.open({ id: 'underlying-dialog' });
    dialogManager.open({ id: dialogId });
    dialogManager.markForRemoval(dialogId);

    expect(dialogManager.state.getLatestValue().openedDialogIds).toEqual([
      'underlying-dialog',
    ]);

    dialogManager.getOrCreate({ id: dialogId });

    expect(dialogManager.state.getLatestValue().openedDialogIds).toEqual([
      'underlying-dialog',
      dialogId,
    ]);

    vi.runAllTimers();
  });
});
