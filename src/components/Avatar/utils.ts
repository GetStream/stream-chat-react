import type { ComponentContextValue } from '../../context';

type ExtractDisplayInfo = NonNullable<ComponentContextValue['extractDisplayInfo']>;

export const extractDisplayInfo: ExtractDisplayInfo = ({ user }) => ({
  id: user?.id,
  imageUrl: user?.image,
  userName: user?.name, // || user?.id,
});

export const toAvatarProps = (
  displayInfo: ReturnType<ExtractDisplayInfo>,
): Omit<ReturnType<ExtractDisplayInfo>, 'id'> => {
  const avatarProps = { ...displayInfo };
  delete avatarProps.id;
  return avatarProps;
};
