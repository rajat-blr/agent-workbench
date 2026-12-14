import type { EvalAttemptEvent, EvalStep } from './runtime'
import { responseText } from './evalReview'

type Props = {
  steps: EvalStep[]
  events: EvalAttemptEvent[]
  responseOnly?: boolean
  stepQuery?: string
  onStepQueryChange?: (value: string) => void
  onCopyResponse?: (text: string) => void
  responseCopied?: boolean
}

export function EvalTraceView({
  steps,
  events,
  responseOnly = false,
  stepQuery = '',
  onStepQueryChange,
  onCopyResponse,
  responseCopied = false,
}: Props) {
  const response = responseText(events)
  const normalizedQuery = stepQuery.trim().toLowerCase()
  const visibleSteps = normalizedQuery
    ? steps.filter((step) =>
      step.title.toLowerCase().includes(normalizedQuery)
      || step.kind.toLowerCase().includes(normalizedQuery)
      || step.summary.toLowerCase().includes(normalizedQuery)
      || step.status.toLowerCase().includes(normalizedQuery)
    )
    : steps

  return <div className="eval-trace-view">
    <div className="eval-toolbar-inline">
      <h3>Model response</h3>
      {response && onCopyResponse && (
        <button type="button" className="secondary-action" onClick={() => onCopyResponse(response)}>
          {responseCopied ? 'Copied' : 'Copy'}
        </button>
      )}
    </div>
    <pre className="eval-response">{response || 'No model response was captured for this attempt.'}</pre>
    {!responseOnly && <>
      <div className="eval-toolbar-inline">
        <h3>Execution trace · {visibleSteps.length}{normalizedQuery ? ` of ${steps.length}` : ''} steps</h3>
        {steps.length > 0 && onStepQueryChange && (
          <input
            aria-label="Filter execution steps"
            value={stepQuery}
            onChange={(event) => onStepQueryChange(event.target.value)}
            placeholder="Filter steps by command, file, status…"
          />
        )}
      </div>
      <ol className="eval-timeline">{visibleSteps.map(step => <li key={step.sequence} className={step.status}>
        <details><summary><span className="trace-number">{step.sequence}</span><strong>{step.title}</strong><span>{step.status} · {step.duration_ms == null ? 'duration unavailable' : `${(step.duration_ms / 1000).toFixed(2)}s`}</span></summary>
          <p>{step.kind.replaceAll('_', ' ')} · {step.summary}</p>
          {step.flags.length > 0 && <p>{step.flags.join(' · ')}</p>}
          {events.filter(event => event.id >= step.source_event_start_id && event.id <= step.source_event_end_id).map(event => <pre key={event.id}>{JSON.stringify(event.payload, null, 2)}</pre>)}
        </details>
      </li>)}</ol>
      {!steps.length && <p>No normalized steps are available. Raw captured events may still contain evidence.</p>}
      {steps.length > 0 && !visibleSteps.length && <p>No execution steps match &quot;{stepQuery}&quot;.</p>}
      <details className="attempt-raw-events"><summary>All captured events ({events.length})</summary>{events.map(event => <article key={event.id}><strong>#{event.id} · {event.type}</strong><pre>{JSON.stringify(event.payload, null, 2)}</pre></article>)}</details>
    </>}
  </div>
}
