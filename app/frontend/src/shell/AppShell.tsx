// The frame of the app: menu on the left, environment picker on top. Production is always marked in red.
import {
  Badge,
  Button,
  Caption1,
  Dropdown,
  Input,
  makeStyles,
  Option,
  Tab,
  TabList,
  tokens,
  Tooltip,
  mergeClasses,
} from '@fluentui/react-components';
import {
  ArrowSyncRegular,
  BranchCompareRegular,
  DatabaseRegular,
  HistoryRegular,
  HomeRegular,
  PlayCircleRegular,
  PlugConnectedRegular,
  TableRegular,
  WeatherMoonRegular,
  WeatherSunnyRegular,
} from '@fluentui/react-icons';
import { useState, type ReactElement, type ReactNode } from 'react';
import { ENVIRONMENT_LABEL, ENVIRONMENTS, isProduction, parseEnvironment } from './environment.ts';
import { CURRENT_PHASE, NAV, type ScreenKey } from './nav.ts';

const ICONS: Record<ScreenKey, ReactElement> = {
  overview: <HomeRegular />,
  connections: <PlugConnectedRegular />,
  sources: <DatabaseRegular />,
  tables: <TableRegular />,
  runs: <PlayCircleRegular />,
  queue: <ArrowSyncRegular />,
  environments: <BranchCompareRegular />,
  logbook: <HistoryRegular />,
};

const DEV = '__dev__';

const useStyles = makeStyles({
  root: { display: 'grid', gridTemplateColumns: '264px 1fr', gridTemplateRows: 'auto 1fr', height: '100vh', backgroundColor: tokens.colorNeutralBackground2 },
  header: {
    gridColumn: '1 / 3',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `${tokens.strokeWidthThick} solid ${tokens.colorNeutralStroke2}`,
  },
  production: { borderBottomColor: tokens.colorPaletteRedBorderActive },
  title: { fontWeight: tokens.fontWeightSemibold, fontSize: tokens.fontSizeBase400, marginRight: 'auto' },
  nav: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalS}`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    overflowY: 'auto',
  },
  tab: { justifyContent: 'flex-start', width: '100%' },
  tabLabel: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalS, whiteSpace: 'nowrap' },
  later: { flexShrink: 0 },
  footer: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, padding: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground3 },
  wordmark: { fontWeight: tokens.fontWeightSemibold, letterSpacing: '0.02em' },
  main: { overflow: 'auto', padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXL}` },
  devInput: { width: '200px' },
});

type Props = {
  screen: ScreenKey;
  onScreen(screen: ScreenKey): void;
  environment: string;
  onEnvironment(environment: string): void;
  dark: boolean;
  onDark(dark: boolean): void;
  caller: string | null;
  children: ReactNode;
};

export function AppShell({ screen, onScreen, environment, onEnvironment, dark, onDark, caller, children }: Props) {
  const s = useStyles();
  const isDev = environment.startsWith('DEV_');
  const [devOpen, setDevOpen] = useState(isDev);
  const [devText, setDevText] = useState(isDev ? environment : 'DEV_');
  const devValid = parseEnvironment(devText) !== null && devText.startsWith('DEV_');
  const production = isProduction(environment);

  return (
    <div className={s.root}>
      <header className={mergeClasses(s.header, production && s.production)}>
        <span className={s.title}>FMD Beheer</span>
        <Tooltip content="De omgeving waarop je kijkt en werkt. Productie is altijd rood gemarkeerd." relationship="description">
          <Dropdown
            aria-label="Omgeving"
            value={devOpen ? 'Eigen werkruimte (DEV_)' : ENVIRONMENT_LABEL[environment] ?? environment}
            selectedOptions={[devOpen ? DEV : environment]}
            onOptionSelect={(_, d) => {
              if (d.optionValue === DEV) return setDevOpen(true);
              setDevOpen(false);
              if (d.optionValue) onEnvironment(d.optionValue);
            }}
          >
            {ENVIRONMENTS.map((e) => (
              <Option key={e} value={e}>{ENVIRONMENT_LABEL[e]}</Option>
            ))}
            <Option value={DEV}>Eigen werkruimte (DEV_)</Option>
          </Dropdown>
        </Tooltip>
        {devOpen && (
          <>
            <Input
              className={s.devInput}
              aria-label="Naam van de eigen werkruimte"
              value={devText}
              onChange={(_, d) => setDevText(d.value)}
              onKeyDown={(e) => e.key === 'Enter' && devValid && onEnvironment(devText.trim())}
            />
            <Button appearance="primary" disabled={!devValid} onClick={() => onEnvironment(devText.trim())}>Openen</Button>
            {!devValid && <Caption1>Alleen letters, cijfers, _ en -, beginnend met DEV_</Caption1>}
          </>
        )}
        {production && <Badge color="danger" size="large">Productie</Badge>}
        <Tooltip content={dark ? 'Licht thema' : 'Donker thema'} relationship="label">
          <Button appearance="subtle" icon={dark ? <WeatherSunnyRegular /> : <WeatherMoonRegular />} onClick={() => onDark(!dark)} />
        </Tooltip>
      </header>
      <nav className={s.nav} aria-label="Menu">
        <TabList vertical selectedValue={screen} onTabSelect={(_, d) => onScreen(d.value as ScreenKey)}>
          {NAV.map((item) => (
            <Tooltip key={item.key} content={item.tooltip} relationship="description" positioning="after">
              <Tab className={s.tab} value={item.key} icon={ICONS[item.key]}>
                <span className={s.tabLabel}>
                  {item.label}
                  {item.phase > CURRENT_PHASE && <Badge className={s.later} appearance="tint" color="informative" size="small">volgt</Badge>}
                </span>
              </Tab>
            </Tooltip>
          ))}
        </TabList>
        <div className={s.footer}>
          <Caption1>{caller ?? 'Aangemeld'}</Caption1>
          <Caption1 className={s.wordmark}>bitmetric</Caption1>
        </div>
      </nav>
      <main className={s.main}>{children}</main>
    </div>
  );
}
