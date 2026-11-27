import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

type BackHandler = () => void;

interface HeaderBackContextValue {
  onBack: BackHandler | null;
  setOnBack: (handler: BackHandler | null) => void;
}

const HeaderBackContext = createContext<HeaderBackContextValue | undefined>(
  undefined,
);

/**
 * Lets a page hand its back action to the header, which shows it before
 * the logo. The page keeps owning the action (the album page's
 * runs its reverse cover Flip first), so the header just calls it.
 */
export function HeaderBackProvider({ children }: { children: ReactNode }) {
  const [onBack, setOnBack] = useState<BackHandler | null>(null);

  return (
    <HeaderBackContext.Provider value={{ onBack, setOnBack }}>
      {children}
    </HeaderBackContext.Provider>
  );
}

function useHeaderBackContext(): HeaderBackContextValue {
  const context = useContext(HeaderBackContext);
  if (!context) {
    throw new Error("Header back hooks must be used within a HeaderBackProvider");
  }
  return context;
}

/** The current page's back action, or null when it has none. */
export function useHeaderBack(): BackHandler | null {
  return useHeaderBackContext().onBack;
}

/** Registers `onBack` as the header's back action while mounted. */
export function useRegisterHeaderBack(onBack: BackHandler) {
  const { setOnBack } = useHeaderBackContext();
  // Read through a ref so a new handler each render doesn't re-register.
  const onBackRef = useRef(onBack);
  useLayoutEffect(() => {
    onBackRef.current = onBack;
  });

  useEffect(() => {
    // Wrapped twice: setState would call a bare function as an updater.
    setOnBack(() => () => onBackRef.current());
    return () => setOnBack(null);
  }, [setOnBack]);
}
