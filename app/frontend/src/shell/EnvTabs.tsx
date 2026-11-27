// Spike: the environment as tabs (segmented control) instead of a dropdown. Only environments that exist in this
// installation get a tab; developer workspaces sit behind one extra button with a short list.
import { ChevronDown, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isProduction } from './environment.ts';

const LABEL: Record<string, string> = { D: 'Ontwikkeling', T: 'Test', A: 'Acceptatie', P: 'Productie' };

type Props = { environments: string[]; developer: string[]; value: string; onChange(env: string): void };

export function EnvTabs({ environments, developer, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const dev = value.startsWith('DEV_');

  return (
    <div className="envtabs" role="tablist" aria-label="Omgeving">
      {environments.map((e) => (
        <button
          key={e}
          role="tab"
          aria-selected={value === e}
          className={`${value === e ? 'on' : ''}${value === e && isProduction(e) ? ' prod' : ''}`}
          title={isProduction(e) ? 'Productie: wijzigingen vragen altijd een proefdraai en een bevestiging' : undefined}
          onClick={() => onChange(e)}
        >
          <span className="envletter">{e}</span>
          {LABEL[e] ?? e}
        </button>
      ))}
      {developer.length > 0 && (
        <div className="envdev" ref={box}>
          <button role="tab" aria-selected={dev} aria-haspopup="menu" aria-expanded={open} className={dev ? 'on' : ''} onClick={() => setOpen(!open)}>
            <User size={14} />
            {dev ? value : 'Eigen werkruimte'}
            <ChevronDown size={14} />
          </button>
          {open && (
            <div className="envmenu" role="menu">
              {developer.map((d) => (
                <button key={d} role="menuitem" className={d === value ? 'on' : ''} onClick={() => { setOpen(false); onChange(d); }}>{d}</button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
