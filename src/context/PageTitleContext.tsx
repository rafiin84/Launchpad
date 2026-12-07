import { createContext, useContext, useState, type ReactNode } from 'react';

interface PageTitleState {
  title: ReactNode;
  subtitle: ReactNode;
  setPageTitle: (title: ReactNode, subtitle?: ReactNode) => void;
  /** True while a page shows the header controls inside its own header card — the top bar is then hidden. */
  headerInPage: boolean;
  setHeaderInPage: (v: boolean) => void;
}

const PageTitleContext = createContext<PageTitleState>({
  title: null, subtitle: null, setPageTitle: () => {}, headerInPage: false, setHeaderInPage: () => {},
});

export function PageTitleProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<ReactNode>(null);
  const [subtitle, setSubtitle] = useState<ReactNode>(null);
  const [headerInPage, setHeaderInPage] = useState(false);

  const setPageTitle = (t: ReactNode, s?: ReactNode) => {
    setTitle(t);
    setSubtitle(s ?? null);
  };

  return (
    <PageTitleContext.Provider value={{ title, subtitle, setPageTitle, headerInPage, setHeaderInPage }}>
      {children}
    </PageTitleContext.Provider>
  );
}

export function usePageTitle() {
  return useContext(PageTitleContext);
}
