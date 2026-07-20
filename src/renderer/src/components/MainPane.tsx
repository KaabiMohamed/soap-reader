import { useState } from 'react'
import { useAppState } from '../state/project'
import { OverviewTab } from './tabs/OverviewTab'
import { TypesTab } from './tabs/TypesTab'
import { GraphTab } from './tabs/GraphTab'
import { ReferencesTab } from './tabs/ReferencesTab'
import { SamplesTab } from './tabs/SamplesTab'
import { InvokeTab } from './tabs/InvokeTab'

type TabId = 'overview' | 'types' | 'samples' | 'invoke' | 'graph' | 'references'

const OPERATION_TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'samples', label: 'Samples' },
  { id: 'invoke', label: 'Invoke' }
]

const CONTEXT_TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'types', label: 'Types' },
  { id: 'graph', label: 'Graph' },
  { id: 'references', label: 'References' }
]

export function MainPane(): React.JSX.Element {
  const { selection } = useAppState()
  const [tab, setTab] = useState<TabId>('overview')

  const tabs = selection.kind === 'operation' ? OPERATION_TABS : CONTEXT_TABS
  const activeTab = tabs.some((t) => t.id === tab) ? tab : 'overview'

  return (
    <main className="main-pane">
      <nav className="tab-bar">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={activeTab === t.id ? 'tab active' : 'tab'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div className="tab-content">
        {activeTab === 'overview' && <OverviewTab />}
        {activeTab === 'types' && <TypesTab />}
        {activeTab === 'graph' && <GraphTab />}
        {activeTab === 'references' && <ReferencesTab />}
        {activeTab === 'samples' && <SamplesTab />}
        {activeTab === 'invoke' && <InvokeTab />}
      </div>
    </main>
  )
}
