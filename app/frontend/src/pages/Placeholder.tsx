import { NAV, type ScreenKey } from '../shell/nav.ts';

export function Placeholder({ screen }: { screen: ScreenKey }) {
  const item = NAV.find((n) => n.key === screen)!;
  return (
    <>
      <h1>{item.label}</h1>
      <p className="lead">{item.tooltip}</p>
      <div className="banner info">Dit onderdeel volgt in fase {item.phase}. Gebruik zolang de notebook NB_REGISTRATIE in de CONFIG-workspace.</div>
    </>
  );
}
