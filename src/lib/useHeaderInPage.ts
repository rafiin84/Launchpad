import { useEffect } from 'react';
import { usePageTitle } from '../context/PageTitleContext';

/**
 * For pages whose header card already shows the title: hides the desktop top
 * bar while the page is mounted. The page renders <HeaderActions /> (language,
 * notifications, profile) inside its card instead.
 */
export function useHeaderInPage() {
  const { setHeaderInPage } = usePageTitle();
  useEffect(() => {
    setHeaderInPage(true);
    return () => setHeaderInPage(false);
  }, [setHeaderInPage]);
}
