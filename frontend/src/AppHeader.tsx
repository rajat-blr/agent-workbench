import { Bot, FlaskConical, MessageSquareText, Moon, Search, Settings2, Sun } from 'lucide-react'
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
  theme: 'dark' | 'light'
  activeAgentLabel?: string
  backgroundAgentDetected?: boolean
  onModeChange: (mode: 'chat' | 'evals') => void
  onToggleTheme: () => void
  onOpenCommandPalette: () => void
  onOpenAgentPicker?: () => void
  onOpenSettings: () => void
}

export function AppHeader({
  connection,
  demo = false,
  mode,
  theme,
  activeAgentLabel,
  backgroundAgentDetected = false,
  onModeChange,
  onToggleTheme,
  onOpenCommandPalette,
  onOpenAgentPicker,
  onOpenSettings,
}: Props) {
  return <header className="topbar">
    <div className="brand-lockup">Agent Workbench</div>
    <nav className="product-navigation" aria-label="Product areas">
      <button className={mode === 'chat' ? 'selected' : ''} aria-current={mode === 'chat' ? 'page' : undefined} onClick={() => onModeChange('chat')}>
        <MessageSquareText size={14} /><span>Chat</span>
      </button>
      <button className={mode === 'evals' ? 'selected' : ''} aria-current={mode === 'evals' ? 'page' : undefined} onClick={() => onModeChange('evals')}>
        <FlaskConical size={14} /><span>Evals</span>
      </button>
    </nav>
    <div className="topbar-actions">
      {demo && <span className="demo-pill">Recorded demo</span>}
      <button type="button" className="cmdk-trigger" onClick={onOpenCommandPalette} title="Command palette (⌘K)">
        <Search size={13} />
        <kbd>⌘K</kbd>
      </button>
      {!demo && activeAgentLabel && onOpenAgentPicker && (
        <button
          type="button"
          className="agent-header-pill"
          onClick={onOpenAgentPicker}
          title={backgroundAgentDetected ? 'Coding agent detected running in the background' : 'Choose coding agent'}
        >
          <Bot size={14} />
          <span>{activeAgentLabel}</span>
          {backgroundAgentDetected && <span className="bg-dot" />}
        </button>
      )}
      <span className={`connection-pill ${connection}`}><span className="connection-dot" /> {labels[connection]}</span>
      <button
        type="button"
        className="icon-button"
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={onToggleTheme}
      >
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
      </button>
      <button type="button" className="icon-button" aria-label="Settings" onClick={onOpenSettings}><Settings2 size={16} /></button>
    </div>
  </header>
}
