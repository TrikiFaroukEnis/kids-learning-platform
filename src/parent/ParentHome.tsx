import { useState } from 'preact/hooks';
import { useData, useT } from '../app/context';
import type { MessageKey } from '../core/i18n';
import { BrandMark } from '../ui/Brand';
import { ChildrenTab, ProgressTab } from './ChildrenTabs';
import { SettingsTab } from './SettingsTab';
import { VoiceTab } from './VoiceTab';

type Tab = 'children' | 'progress' | 'voice' | 'settings';
const TABS: [Tab, MessageKey, string][] = [
  ['children', 'tabChildren', '👨‍👩‍👧'], ['progress', 'tabProgress', '📈'], ['voice', 'tabVoice', '🔊'], ['settings', 'tabSettings', '⚙️']
];

export function ParentHome({ onClose, onReset }: { onClose(): void; onReset(): void }) {
  const data = useData();
  const t = useT();
  const [tab, setTab] = useState<Tab>(data.children.length ? 'progress' : 'children');
  return (
    <main class="screen parent">
      <header class="topbar site-header">
        <h1 class="brand-heading"><BrandMark subtitle={t('parentSpace')} /></h1>
        <button type="button" class="primary" onClick={onClose}>{t('childHome')}</button>
      </header>
      <nav class="tabs" role="tablist">
        {TABS.map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} class={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            <span aria-hidden="true">{icon}</span> {t(label)}
          </button>
        ))}
      </nav>
      <div class="tab-panel" role="tabpanel">
        {tab === 'children' && <ChildrenTab data={data} />}
        {tab === 'progress' && <ProgressTab data={data} />}
        {tab === 'voice' && <VoiceTab data={data} />}
        {tab === 'settings' && <SettingsTab data={data} onReset={onReset} />}
      </div>
    </main>
  );
}
