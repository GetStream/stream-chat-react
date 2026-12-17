import { generateUser } from '../../../mock-builders';
import { extractDisplayInfo, toAvatarProps } from '../utils';

describe('extractDisplayInfo', () => {
  it("returns the user's id, image and name", () => {
    const user = generateUser({ id: 'u1', image: 'a.jpg', name: 'A' });

    expect(extractDisplayInfo({ user })).toEqual({
      id: 'u1',
      imageUrl: 'a.jpg',
      userName: 'A',
    });
  });
});

describe('toAvatarProps', () => {
  it('keeps the image and the name of the display info', () => {
    const user = generateUser({ id: 'u1', image: 'a.jpg', name: 'A' });

    expect(toAvatarProps(extractDisplayInfo({ user }))).toEqual({
      imageUrl: 'a.jpg',
      userName: 'A',
    });
  });

  it('keeps the other fields a custom extractDisplayInfo returns', () => {
    const displayInfo = { id: 'u1', imageUrl: 'a.jpg', isOnline: true, userName: 'A' };

    expect(toAvatarProps(displayInfo)).toEqual({
      imageUrl: 'a.jpg',
      isOnline: true,
      userName: 'A',
    });
  });

  it('drops the user id so it never becomes the DOM id of the avatar', () => {
    const user = generateUser({ id: 'u1', image: 'a.jpg', name: 'A' });

    expect(toAvatarProps(extractDisplayInfo({ user }))).not.toHaveProperty('id');
  });

  it('leaves the display info it is given unchanged', () => {
    const displayInfo = { id: 'u1', imageUrl: 'a.jpg', userName: 'A' };

    toAvatarProps(displayInfo);

    expect(displayInfo).toEqual({ id: 'u1', imageUrl: 'a.jpg', userName: 'A' });
  });
});
