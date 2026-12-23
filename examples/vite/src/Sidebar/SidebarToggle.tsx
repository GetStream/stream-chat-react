import { useCallback, useRef, useState } from 'react';
import { useSidebar } from './SidebarContext.tsx';
import {
  asDynamicKey,
  Button,
  PopperTooltip,
  usePanelNavigationControl,
  useTranslationContext,
} from 'stream-chat-react';
import { IconSidebar } from '../icons.tsx';

/** The sidebar toggle. In a panel's header, such as the channel list's, it is one of the panel's
 *  controls: moving focus from the search field to it keeps search open, so Shift+Tab from the
 *  field passes it on the way to the back button. Clicking it still collapses the sidebar. */
export const SidebarToggle = () => {
  const { closeSidebar, openSidebar, sidebarOpen } = useSidebar();
  const { t } = useTranslationContext();
  const [buttonElement, setButtonElement] = useState<HTMLButtonElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  usePanelNavigationControl(buttonRef);
  const setButton = useCallback((element: HTMLButtonElement | null) => {
    buttonRef.current = element;
    setButtonElement(element);
  }, []);
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const tooltipText = sidebarOpen ? 'Close sidebar' : 'Open sidebar';

  const toggleLabel = sidebarOpen
    ? t(asDynamicKey('viteExample.sidebar.collapse.ariaLabel'), 'Collapse sidebar')
    : t(asDynamicKey('viteExample.sidebar.expand.ariaLabel'), 'Expand sidebar');

  return (
    <>
      <Button
        appearance='ghost'
        aria-label={toggleLabel}
        circular
        className='str-chat__header-sidebar-toggle'
        onBlur={() => setTooltipVisible(false)}
        onClick={sidebarOpen ? closeSidebar : openSidebar}
        onFocus={() => setTooltipVisible(true)}
        onMouseEnter={() => setTooltipVisible(true)}
        onMouseLeave={() => setTooltipVisible(false)}
        ref={setButton}
        size='md'
        variant='secondary'
      >
        <IconSidebar />
      </Button>
      <PopperTooltip
        offset={[0, 8]}
        referenceElement={buttonElement}
        visible={tooltipVisible}
      >
        {tooltipText}
      </PopperTooltip>
    </>
  );
};
