import {
  Button,
  FluentProvider,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
} from '@fluentui/react-components';
import { DismissRegular } from '@fluentui/react-icons';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { WhoAmI } from '../../rayfin/functions/src/api-types.ts';
import { client, errorText, signIn, startEmbedded } from './rayfin.ts';
import { Logbook } from './screens/Logbook.tsx';
import { Overview } from './screens/Overview.tsx';
import { Placeholder } from './screens/Placeholder.tsx';
import { Runs } from './screens/Runs.tsx';
import { Tables } from './screens/Tables.tsx';
import { AppShell } from './shell/AppShell.tsx';
import { parseEnvironment } from './shell/environment.ts';
import { NAV, type ScreenKey } from './shell/nav.ts';
import { darkTheme, lightTheme } from './theme.ts';

// Per-viewer conveniences only; the app works the same when storage is blocked.
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* not kept: fine */
  }
}

// What a screen gets: the environment, and a way to report an error at the top of the page.
export type ScreenProps = { environment: string; onError(text: string): void; onOpenTable(landingzoneEntityId: number): void; openTable: number | null };

export function App() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [who, setWho] = useState<WhoAmI | null>(null);
  const [dark, setDark] = useState(() => (stored('fmd-theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark');
  const [environment, setEnvironment] = useState(() => parseEnvironment(stored('fmd-environment') ?? '') ?? 'D');
  const [screen, setScreen] = useState<ScreenKey>('overview');
  const [openTable, setOpenTable] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    startEmbedded().then((s) => setSignedIn(Boolean(s))).catch((e) => {
      setSignedIn(false);
      setError(errorText(e));
    });
  }, []);
  useEffect(() => {
    if (signedIn) client.functions.whoAmI.invoke().then(setWho).catch((e) => setError(errorText(e)));
  }, [signedIn]);
  useEffect(() => store('fmd-theme', dark ? 'dark' : 'light'), [dark]);
  useEffect(() => store('fmd-environment', environment), [environment]);

  const changeEnvironment = useCallback((e: string) => {
    setError(null);
    setOpenTable(null);
    setEnvironment(e);
  }, []);
  const changeScreen = useCallback((k: ScreenKey) => {
    setError(null);
    setScreen(k);
  }, []);
  const onOpenTable = useCallback((id: number) => {
    setOpenTable(id);
    setScreen('tables');
  }, []);

  const props: ScreenProps = { environment, onError: setError, onOpenTable, openTable };
  const item = NAV.find((n) => n.key === screen)!;
  const screens: Partial<Record<ScreenKey, ReactNode>> = {
    overview: <Overview {...props} />,
    tables: <Tables {...props} />,
    runs: <Runs {...props} />,
    logbook: <Logbook {...props} />,
  };

  let body: ReactNode;
  if (signedIn === null) body = <Spinner label="Aanmelden…" />;
  else if (!signedIn) {
    body = (
      <Button appearance="primary" onClick={() => signIn().then(() => setSignedIn(true)).catch((e) => setError(errorText(e)))}>
        Aanmelden met Fabric
      </Button>
    );
  } else body = <div key={`${environment}-${screen}`}>{screens[screen] ?? <Placeholder item={item} />}</div>;

  return (
    <FluentProvider theme={dark ? darkTheme : lightTheme}>
      <AppShell screen={screen} onScreen={changeScreen} environment={environment} onEnvironment={changeEnvironment} dark={dark} onDark={setDark} caller={who?.caller ?? null}>
        {error && (
          <MessageBar intent="error" style={{ marginBottom: 16 }}>
            <MessageBarBody>
              <MessageBarTitle>Er ging iets mis</MessageBarTitle>
              {error}
            </MessageBarBody>
            <MessageBarActions containerAction={<Button appearance="transparent" aria-label="Sluiten" icon={<DismissRegular />} onClick={() => setError(null)} />} />
          </MessageBar>
        )}
        {body}
      </AppShell>
    </FluentProvider>
  );
}
