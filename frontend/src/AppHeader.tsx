import { Bot, FlaskConical, MessageSquareText, Settings2 } from 'lucide-react'
import type { ConnectionStatus } from './runtime'

const labels: Record<ConnectionStatus, string> = {
  connected: 'Connected',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  disconnected: 'Offline',
}

type Props = {
  connection: ConnectionStatus
  demo?: boolean
  mode: 'chat' | 'evals'
  activeAgentLabel?: string
  backgroundAgentDetected?: boolean
  onModeChange: (mode: 'chat' | 'evals') => void
  onOpenAgentPicker?: () => void
  onOpenSettings: () => void
}

export function AppHeader({
  connection,
  demo = false,
  mode,
  activeAgentLabel,
  backgroundAgentDetected = false,
  onModeChange,
  onOpenAgentPicker,
  onOpenSettings,
}: Props) {
  return <header className="topbar">
    <div className="brand-lockup">Agent Workbench</div>
    <nav className="product-navigation" aria-label="Product areas"><button className={mode === 'chat' ? 'selected' : ''} aria-current={mode === 'chat' ? 'page' : undefined} onClick={() => onModeChange('chat')}><MessageSquareText size={15} /><span>Chat workspace</span></button><button className={mode === 'evals' ? 'selected' : ''} aria-current={mode === 'evals' ? 'page' : undefined} onClick={() => onModeChange('evals')}><FlaskConical size={15} /><span>Evals lab</span></button></nav>
    <div className="topbar-actions">
      {demo && <span className="demo-pill">Recorded demo</span>}
      {!demo && activeAgentLabel && onOpenAgentPicker && (
        <button
          className="secondary-action"
          onClick={onOpenAgentPicker}
          title={backgroundAgentDetected ? 'Coding agent detected running in the background' : 'Choose coding agent'}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px' }}
        >
          <Bot size={14} />
          <span>{activeAgentLabel}</span>
          {backgroundAgentDetected && <span className="connection-dot" style={{ background: '#16a34a' }} />}
        </button>
      )}
      <span className={`connection-pill ${connection}`}><span className="connection-dot" /> {labels[connection]}</span>
      <button className="icon-button" aria-label="Settings" onClick={onOpenSettings}><Settings2 size={17} /></button>
    </div>
  </header>
}
