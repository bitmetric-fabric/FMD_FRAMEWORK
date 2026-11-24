// Small building blocks, native elements underneath: a switch is a button with role="switch", a segmented control is
// a radio group, a drawer is a dialog panel. No UI library.
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="switch"
      onClick={(e) => { e.stopPropagation(); onChange(!checked); }}>
      <span />
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

/** A labelled field; `term` is the configdb name, shown on hover for those who know it. */
export function Field({ label, term, hint, children }: { label: string; term?: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} title={term}>{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

/** A text field that commits when you leave it or press Enter, so typing a space or half a name changes nothing yet. */
export function TextInput({ value, onCommit, area, ...rest }: { value: string; onCommit: (v: string) => void; area?: boolean; id?: string; placeholder?: string; list?: string; 'aria-label'?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => { if (v.trim() !== value) onCommit(v.trim()); };
  if (area) return <textarea {...rest} rows={3} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />;
  return <input {...rest} type="text" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

/** Pick column names as chips. Known columns are offered while typing; an unknown name is still accepted. */
export function ColumnChips({ id, value, columns, onChange, placeholder }: { id: string; value: string[]; columns: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [text, setText] = useState('');
  const listId = useId();
  const add = (name: string) => {
    const n = name.trim();
    if (n && !value.includes(n)) onChange([...value, n]);
    setText('');
  };
  return (
    <div className="chips" onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
      {value.map((c) => (
        <span key={c} className="chip">{c}
          <button type="button" aria-label={`${c} weghalen`} onClick={() => onChange(value.filter((x) => x !== c))}><X size={12} /></button>
        </span>
      ))}
      <input id={id} list={listId} value={text} placeholder={value.length === 0 ? placeholder : ''}
        onChange={(e) => { const t = e.target.value; if (columns.includes(t)) add(t); else setText(t); }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ',') && text.trim()) { e.preventDefault(); add(text); }
          if (e.key === 'Backspace' && !text && value.length > 0) onChange(value.slice(0, -1));
        }}
        onBlur={() => text.trim() && add(text)} />
      <datalist id={listId}>{columns.filter((c) => !value.includes(c)).map((c) => <option key={c} value={c} />)}</datalist>
    </div>
  );
}

/** A panel that slides in from the right. Escape and the backdrop close it; focus moves into it on open. */
export function Drawer({ title, sub, onClose, wide, children, footer }: { title: ReactNode; sub?: ReactNode; onClose: () => void; wide?: boolean; children: ReactNode; footer?: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); before?.focus?.(); };
  }, [onClose]);
  return (
    <div className="drawer-wrap">
      <div className="backdrop" onClick={onClose} />
      <div ref={panel} className={`drawer${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" tabIndex={-1}>
        <header>
          <div><h2>{title}</h2>{sub && <div className="sub">{sub}</div>}</div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Sluiten"><X size={18} /></button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export type Status = 'registered' | 'changed' | 'new' | 'selected';
const STATUS_TEXT: Record<Status, string> = { registered: 'Geregistreerd', changed: 'Gewijzigd', new: 'Niet geregistreerd', selected: 'Wordt toegevoegd' };
export const Badge = ({ status }: { status: Status }) => <span className={`badge ${status}`}>{STATUS_TEXT[status]}</span>;
export const statusText = (s: Status) => STATUS_TEXT[s];
