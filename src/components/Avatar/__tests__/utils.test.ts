import { toAvatarProps } from '../utils';

describe('toAvatarProps', () => {
  it('drops only the id and leaves the display info it is given unchanged', () => {
    const avatarProps = { imageUrl: 'a.jpg', isOnline: true, userName: 'A' };
    const displayInfo = { id: 'u1', ...avatarProps };

    expect(toAvatarProps(displayInfo)).toEqual(avatarProps);
    expect(displayInfo).toHaveProperty('id', 'u1');
  });
});
