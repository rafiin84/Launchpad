import { useEffect } from 'react';
import { usePageTitle } from '../context/PageTitleContext';

/**
 * For pages whose own heading row already shows the title: hides the desktop
 * top bar while the page is mounted. The page renders <HeaderActions />
 * (language, notifications, profile) in that heading row instead. `enabled`
 * lets a page that serves several roles (Home) do this for one role only.
 */
export function useHeaderInPage(enabled = true) {
  const { setHeaderInPage } = usePageTitle();
  useEffect(() => {
    if (!enabled) return;
    setHeaderInPage(true);
    return () => setHeaderInPage(false);
  }, [setHeaderInPage, enabled]);
}
