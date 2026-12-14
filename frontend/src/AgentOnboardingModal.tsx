import { useEffect, useState } from 'react'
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

  useEffect(() => {
    if (!canDismiss) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [canDismiss, onClose])

  return (
    <div
      className="modal-backdrop"
      onClick={() => { if (canDismiss) onClose() }}
    >
      <section
        className="attempt-modal agent-onboarding-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-onboarding-title"
        onClick={(event) => event.stopPropagation()}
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

        <div className="agent-onboarding-body">
          {discovery.providers.map((provider) => {
            const isSelected = selected === provider.id
            return (
              <button
                key={provider.id}
                type="button"
                className={`agent-provider-card ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelected(provider.id)}
              >
                <div className="agent-provider-card-header">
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
                <p>
                  <code>{provider.command}</code>
                  {!provider.installed && ' — install and sign in before running tasks'}
                </p>
              </button>
            )
          })}

          <div className="case-create-actions">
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
        </div>
      </section>
    </div>
  )
}
