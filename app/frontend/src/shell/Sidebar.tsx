// Left: the brand, the menu, and the sources with their tables (closed unless searched or holding the open table).
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Database,
  History,
  LayoutDashboard,
  ListChecks,
  PlayCircle,
  Plug,
  Search,
  Table2,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import type { LoadStatusRow } from '../../../rayfin/functions/src/api-types.ts';
import { tableName } from '../monitoring/summary.ts';
import { LOAD_DOT } from '../ui.tsx';
import { CURRENT_PHASE, NAV, type ScreenKey } from './nav.ts';
import { sourceTree, type Route } from './route.ts';

const ICONS: Record<ScreenKey, ReactElement> = {
  overview: <LayoutDashboard />,
  connections: <Plug />,
  sources: <Database />,
  tables: <Table2 />,
  runs: <PlayCircle />,
  queue: <ListChecks />,
  environments: <ArrowLeftRight />,
  logbook: <History />,
};

type Props = { route: Route; rows: LoadStatusRow[]; caller: string | null; go(route: Route): void };

export function Sidebar({ route, rows, caller, go }: Props) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const searching = search.trim() !== '';
  return (
    <aside className="side">
      <div className="brand">
        <div className="brand-mark"><Database size={17} /></div>
        <div>
          <div className="brand-name">FMD <span>Beheer</span></div>
          <div className="brand-sub">Metadata framework</div>
        </div>
      </div>
      <nav className="nav" aria-label="Menu">
        {NAV.map((n) => (
          <button key={n.key} className={`nav-item${route.screen === n.key ? ' on' : ''}`} title={n.tooltip} onClick={() => go({ screen: n.key })}>
            {ICONS[n.key]}
            {n.label}
            {n.phase > CURRENT_PHASE && <span className="later">volgt</span>}
          </button>
        ))}
      </nav>
      <div className="side-sep" />
      <div className="side-label">Bronnen en tabellen</div>
      <div className="side-search">
        <Search />
        <input aria-label="Zoek een bron of tabel" placeholder="Zoek een bron of tabel" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="tree">
        {sourceTree(rows, search).map((node) => {
          const isOpen = open[node.source] ?? (searching || node.tables.some((t) => t.LandingzoneEntityId === route.table));
          return (
            <div key={node.source}>
              <button className="tree-row" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [node.source]: !isOpen })}>
                {isOpen ? <ChevronDown /> : <ChevronRight />}
                <Database />
                <span>{node.source}</span>
                {node.errors > 0 && <span className="errs" title={`${node.errors} met fout`}>{node.errors}</span>}
                <span className="count">{node.total}</span>
              </button>
              {isOpen &&
                node.tables.map((t) => (
                  <button
                    key={t.LandingzoneEntityId}
                    className={`tree-row tree-child${t.LandingzoneEntityId === route.table ? ' on' : ''}`}
                    onClick={() => go({ screen: 'tables', table: t.LandingzoneEntityId })}
                  >
                    <span className={`dot ${LOAD_DOT[t.Status]}`} title={t.Status} />
                    <span>{tableName(t.SourceSchema, t.SourceName)}</span>
                  </button>
                ))}
            </div>
          );
        })}
      </div>
      <div className="side-foot">{caller ?? 'Aangemeld'}</div>
    </aside>
  );
}
