import { MessageBar, MessageBarBody, Title2 } from '@fluentui/react-components';
import type { NavItem } from '../shell/nav.ts';

export function Placeholder({ item }: { item: NavItem }) {
  return (
    <div>
      <Title2 as="h1">{item.label}</Title2>
      <p>{item.tooltip}</p>
      <MessageBar intent="info">
        <MessageBarBody>
          Dit onderdeel volgt in fase {item.phase}. Gebruik zolang de notebook <code>NB_REGISTRATIE</code> in de CONFIG-workspace.
        </MessageBarBody>
      </MessageBar>
    </div>
  );
}
