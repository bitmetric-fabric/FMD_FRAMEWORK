import { useCallback, useEffect, useState } from 'react';
import { errorText } from '../rayfin.ts';

// Loads once when the screen opens and again on reload(); an error goes to the page-level message bar.
export function useLoad<T>(load: () => Promise<T>, onError: (text: string) => void): { data: T | null; loading: boolean; reload(): void } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    load()
      .then((d) => current && setData(d))
      .catch((e) => current && onError(errorText(e)))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
    // load is recreated on every render; the screen remounts per environment, so round is the only trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  const reload = useCallback(() => setRound((r) => r + 1), []);
  return { data, loading, reload };
}
