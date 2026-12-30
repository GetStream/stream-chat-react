import type {
  LiveLocationPreview,
  LocationComposerState,
  MessageComposerState,
  StaticLocationPreview,
} from 'stream-chat';
import {
  defaultMessageComposerPreviewSet,
  GeolocationPreview,
  MessageComposerPreviews,
  useMessageComposerController,
  useStateStore,
} from 'stream-chat-react';
import { LocationMap } from './LocationMap';
import './LocationPreviewWithMap.css';

const locationSelector = ({ location }: LocationComposerState) => ({ location });
const editedMessageSelector = ({ editedMessage }: MessageComposerState) => ({
  editedMessage,
});

/** A small map in place of the preview's pin. */
const PreviewMap = ({
  location,
}: {
  location: LiveLocationPreview | StaticLocationPreview;
}) => (
  <div className='cookbook-location-preview-map'>
    <LocationMap
      label='Map of the location you are sharing'
      latitude={location.latitude}
      longitude={location.longitude}
      thumbnail
    />
  </div>
);

const LocationPreviewWithMap = () => {
  const messageComposer = useMessageComposerController();
  const { location } = useStateStore(
    messageComposer.locationComposer.state,
    locationSelector,
  );
  const { editedMessage } = useStateStore(messageComposer.state, editedMessageSelector);

  if (!location) return null;

  return (
    <GeolocationPreview
      location={location}
      PreviewImage={PreviewMap}
      // An edited message keeps its location, so only a new message's location can be removed.
      remove={editedMessage ? undefined : messageComposer.locationComposer.initState}
    />
  );
};

// The default previews, with the location item rendering the preview with a map.
const previewSetWithMap = defaultMessageComposerPreviewSet.map((item) =>
  item.type === 'location' ? { ...item, Component: LocationPreviewWithMap } : item,
);

export const MessageComposerPreviewsWithMap = () => (
  <MessageComposerPreviews messageComposerPreviewSet={previewSetWithMap} />
);
