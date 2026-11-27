// Who changed what, when and why (logging.ConfigChange). Read only.
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ChangeRow } from '../../../rayfin/functions/src/api-types.ts';
import type { PageProps } from '../App.tsx';
import { formatWhen } from '../monitoring/summary.ts';
import { client, errorText } from '../rayfin.ts';

export function Logbook({ data, onError }: PageProps) {
  const [rows, setRows] = useState<ChangeRow[] | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let current = true;
    client.functions.listChanges.invoke({ limit: 200 })
      .then((r) => current && setRows(r))
      .catch((e) => current && onError(errorText(e)));
    return () => {
      current = false;
    };
  }, [data, onError]);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (rows ?? []).filter((r) => !needle || [r.ChangedBy, r.Action, r.ObjectType, String(r.ObjectId), r.Reason].some((v) => v.toLowerCase().includes(needle)));
  }, [rows, search]);

  return (
    <>
      <h1>Logboek</h1>
      <p className="lead">Wie heeft wat gewijzigd, wanneer en waarom. Elke wijziging via de beheeracties komt hier met een reden.</p>
      <div className="banner info">Het logboek geldt voor alle omgevingen samen. De omgeving per regel wordt vastgelegd vanaf fase 2.</div>

      <div className="toolbar">
        <span className="count">{shown.length} wijzigingen</span>
        <div className="side-search" style={{ margin: '0 0 0 auto', width: 320 }}>
          <Search />
          <input aria-label="Zoek in het logboek" placeholder="Zoek op wie, actie, object of reden" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="card">
        {!rows ? (
          <div className="empty">Laden…</div>
        ) : shown.length === 0 ? (
          <div className="empty">{rows.length === 0 ? 'Nog geen wijzigingen.' : 'Geen wijzigingen gevonden met deze zoekterm.'}</div>
        ) : (
          <table className="tbl">
            <thead><tr><th>Wanneer</th><th>Wie</th><th>Actie</th><th>Object</th><th>Oud → nieuw</th><th>Reden</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.ChangeId}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatWhen(r.ChangeDateTime)}</td>
                  <td style={{ wordBreak: 'break-all' }}>{r.ChangedBy}</td>
                  <td className="mono" style={{ wordBreak: 'break-all' }}>{r.Action}</td>
                  <td>{r.ObjectType} #{r.ObjectId}</td>
                  <td className="mono" style={{ wordBreak: 'break-word' }}>{r.OldValue ?? '—'} → {r.NewValue ?? '—'}</td>
                  <td>{r.Reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
