import { useState } from 'react'
import { Bot, CheckCircle2, RefreshCw } from 'lucide-react'
import type { AgentProviderInfo, AgentProvidersListResult } from './generated/rpcContract'

type Props = {
  discovery: AgentProvidersListResult
  saving: boolean
  refreshing: boolean
  canDismiss: boolean
  onRefresh: () => void
  onConfirm: (provider: AgentProviderInfo['id']) => void
  onClose: () => void
}

export function AgentOnboardingModal({
  discovery,
  saving,
  refreshing,
  canDismiss,
  onRefresh,
  onConfirm,
  onClose,
}: Props) {
  const initialChoice = discovery.onboarding_completed
    ? discovery.default_provider
    : discovery.recommended_provider
  const [selected, setSelected] = useState<AgentProviderInfo['id']>(initialChoice)

  return (
    <div
      className="modal-backdrop"
      onClick={() => { if (canDismiss) onClose() }}
    >
      <section
        className="attempt-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-onboarding-title"
        onClick={(event) => event.stopPropagation()}
        style={{ maxWidth: 560 }}
      >
        <div className="attempt-modal-header">
          <div>
            <span className="eyebrow">{discovery.onboarding_completed ? 'Coding agent' : 'Welcome to Agent Workbench'}</span>
            <h2 id="agent-onboarding-title">Choose your coding agent</h2>
            <p>
              {discovery.detected_background_provider
                ? `Detected ${discovery.providers.find((p) => p.id === discovery.detected_background_provider)?.name ?? discovery.detected_background_provider} running in the background.`
                : 'Select the default coding agent for new chats and evaluations. You can switch anytime.'}
            </p>
          </div>
          <div className="experiment-actions">
            <button
              className="secondary-action"
              disabled={refreshing || saving}
              onClick={onRefresh}
              title="Re-scan installed and running agents"
            >
              <RefreshCw size={14} /> {refreshing ? 'Scanning…' : 'Rescan'}
            </button>
            {canDismiss && (
              <button className="icon-button" aria-label="Close" onClick={onClose}>×</button>
            )}
          </div>
        </div>

        <div className="eval-object-list" style={{ marginTop: 12 }}>
          {discovery.providers.map((provider) => {
            const isSelected = selected === provider.id
            return (
              <button
                key={provider.id}
                type="button"
                className={`eval-object-card ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelected(provider.id)}
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: isSelected ? 'var(--accent, #2563eb)' : undefined,
                  borderWidth: isSelected ? 2 : 1,
                  width: '100%',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Bot size={16} />
                    <strong>{provider.name}</strong>
                    <span className={`case-status ${provider.installed ? 'published' : ''}`}>
                      {provider.installed ? (provider.version ? `v${provider.version.replace(/^(?:codex(?:-cli)?|agy|antigravity)\s+/i, '')}` : 'Installed') : 'Not installed'}
                    </span>
                    {provider.running_in_background && (
                      <span className="case-status published">Running in background</span>
                    )}
                    {isSelected && <CheckCircle2 size={15} />}
                  </div>
                  <p style={{ marginTop: 6 }}>
                    <code>{provider.command}</code>
                    {!provider.installed && ' — install and sign in before running tasks'}
                  </p>
                </div>
              </button>
            )
          })}
        </div>

        <div className="case-create-actions" style={{ marginTop: 16 }}>
          {canDismiss && (
            <button className="secondary-action" disabled={saving} onClick={onClose}>Cancel</button>
          )}
          <button
            className="primary-action"
            disabled={saving}
            onClick={() => onConfirm(selected)}
          >
            {saving ? 'Saving…' : `Use ${discovery.providers.find((p) => p.id === selected)?.name ?? selected}`}
          </button>
        </div>
      </section>
    </div>
  )
}
