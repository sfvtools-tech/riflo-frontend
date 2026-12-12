import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { firebaseAuth } from "./firebase";
import { signInError } from "./sign-in-error";

function clearPendingStorage() {
  try {
    const storage = typeof window === "undefined" ? null : window.sessionStorage;
    if (!storage) return;
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index);
      if (key && (key.startsWith("riflo:") || key.startsWith("riflo-import:") || key.startsWith("riflo-youtube-import:"))) {
        storage.removeItem(key);
      }
    }
  } catch {
    // Storage may be blocked in restricted browser contexts.
  }
}

type Session = {
  user: User | null;
  loading: boolean;
  busy: boolean;
  error: string;
  configured: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
};
const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState(false);
  const inFlightRef = useRef(false);
  useEffect(() => {
    try {
      const auth = firebaseAuth();
      setConfigured(true);
      return onAuthStateChanged(
        auth,
        (next) => {
          setUser(next);
          setError("");
          setLoading(false);
        },
        () => {
          setError("Sign-in could not be restored. Reload to try again.");
          setLoading(false);
        },
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Sign-in is not configured.",
      );
      setLoading(false);
    }
  }, []);
  async function act(logout: boolean) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    setError("");
    try {
      if (logout) {
        await signOut(firebaseAuth());
        clearPendingStorage();
      } else {
        await signInWithPopup(firebaseAuth(), new GoogleAuthProvider());
      }
    } catch (cause) {
      setError(logout ? "We could not sign you out. Please try again." : signInError(cause));
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }
  return (
    <Context.Provider
      value={{
        user,
        loading,
        busy,
        error,
        configured,
        login: () => act(false),
        logout: () => act(true),
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useSession() {
  const session = useContext(Context);
  if (!session) {
    throw new Error("A live session is required.");
  }
  return session;
}
