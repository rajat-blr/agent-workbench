import { useState } from 'react'
import { rpcClient } from './runtime'
import { EvalGuideFlow } from './evalGuideFlow'
import type { AgentProvider, ComparisonMode } from './evalGuideFlow'
import { hasUnsafeShellSyntax } from './commandArgs'
import type { EvalCase, EvalConfig, EvalExperiment, EvalPreflight, EvalSuite, Workspace } from './runtime'

type Props = {
  live: boolean
  workspaces: Workspace[]
  cases: EvalCase[]
  suites?: EvalSuite[]
  defaultProvider?: AgentProvider
  preferredWorkspaceId?: number
  onCase: (value: EvalCase) => void
  onSuite: (value: EvalSuite) => void
  onConfig: (value: EvalConfig) => void
  onExperiment: (value: EvalExperiment) => void
}
type SourceMode = 'new' | 'existing' | 'suite'
const efforts = ['low', 'medium', 'high', 'xhigh']
const effortLabel = (value: string) => value === 'xhigh' ? 'Extra-high' : value[0].toUpperCase() + value.slice(1)

export function EvalGuide({ live, workspaces, cases, suites = [], defaultProvider = 'codex', preferredWorkspaceId, onCase, onSuite, onConfig, onExperiment }: Props) {
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [sourceMode, setSourceMode] = useState<SourceMode>('new')
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([])
  const [selectedSuiteId, setSelectedSuiteId] = useState(0)
  const [workspaceId, setWorkspaceId] = useState(preferredWorkspaceId ?? 0)
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [command, setCommand] = useState('')
  const [baseSha, setBaseSha] = useState('')
  const [expectation, setExpectation] = useState('required_scorer_fails')
  const [compareBy, setCompareBy] = useState<ComparisonMode>('reasoning')
  const [provider, setProvider] = useState<AgentProvider>(defaultProvider)
  const [model, setModel] = useState('')
  const [modelB, setModelB] = useState('')
  const [preamble, setPreamble] = useState('')
  const [preambleB, setPreambleB] = useState('')
  const [selectedEfforts, setSelectedEfforts] = useState(['medium', 'high'])
  const [samples, setSamples] = useState(1)
  const [concurrency, setConcurrency] = useState(1)
  const [timeoutSeconds, setTimeoutSeconds] = useState(1800)
  const [preflight, setPreflight] = useState<EvalPreflight | null>(null)
  const [displayTask, setDisplayTask] = useState<EvalCase | null>(null)
  const [hasExperiment, setHasExperiment] = useState(false)
  const [flow] = useState(() => new EvalGuideFlow(rpcClient.request.bind(rpcClient), {
    onCase: (value) => { setDisplayTask(value); onCase(value) },
    onSuite, onConfig,
    onExperiment: (value) => { setHasExperiment(true); onExperiment(value) },
    progress: setBusy,
  }))
  const locked = displayTask?.latest_revision?.status === 'published'
  const selectedWorkspace = workspaceId || workspaces[0]?.id || 0
  const published = cases.filter((item) => item.latest_revision?.status === 'published')
  const frozenSuites = suites.filter((item) => item.latest_version.status === 'frozen')
  const perform = async (action: () => Promise<void>) => {
    if (busy) return
    setError('')
    try { await action() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not complete this step.') }
    finally { setBusy('') }
  }
  const settings = { compareBy, provider, efforts: selectedEfforts, model, modelB, preamble, preambleB, samples, concurrency, timeoutSeconds }
  const prepareTask = () => perform(async () => {
    const existingTasks = sourceMode === 'existing' ? published.filter((item) => selectedTaskIds.includes(item.id)) : []
    const existingSuite = sourceMode === 'suite' ? frozenSuites.find((item) => item.id === selectedSuiteId) : undefined
    await flow.prepareTask({ existingTasks, existingSuite, title, prompt, workspaceId: selectedWorkspace, baseSha, command, expectation })
    setStep(1)
  })
  const review = () => perform(async () => { setPreflight(await flow.review(settings)); setStep(2) })
  const start = () => perform(async () => { await flow.start(settings) })
  const changeSettings = () => setPreflight(null)

  const unsafeCommand = hasUnsafeShellSyntax(command)
  const badSha = !!baseSha.trim() && !/^[a-f\d]{40}$/i.test(baseSha.trim())
  const step0Disabled = !locked && (
    (sourceMode === 'new' && (!title.trim() || !prompt.trim() || !command.trim() || !selectedWorkspace || unsafeCommand || badSha))
    || (sourceMode === 'existing' && selectedTaskIds.length === 0)
    || (sourceMode === 'suite' && !selectedSuiteId)
  )
  const step1Disabled = (
    !Number.isInteger(samples) || samples < 1 || samples > 10
    || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4
    || !Number.isInteger(timeoutSeconds) || timeoutSeconds < 30 || timeoutSeconds > 7200
    || (compareBy === 'reasoning' && !selectedEfforts.length)
    || (compareBy === 'model' && (!model.trim() || !modelB.trim() || model.trim() === modelB.trim()))
    || (compareBy === 'preamble' && preamble.trim() === preambleB.trim())
  )
  const comparisonSummary = compareBy === 'provider'
    ? `Codex vs Antigravity (${effortLabel(selectedEfforts[0] ?? 'medium')})`
    : compareBy === 'model'
      ? `${model.trim()} vs ${modelB.trim()} (${effortLabel(selectedEfforts[0] ?? 'medium')})`
      : compareBy === 'preamble'
        ? `Instructions A vs B (${effortLabel(selectedEfforts[0] ?? 'medium')})`
        : `${provider === 'antigravity' ? 'Antigravity' : 'Codex'} · ${selectedEfforts.map(effortLabel).join(' vs ')}`
  const targetLabel = sourceMode === 'suite'
    ? (frozenSuites.find((item) => item.id === selectedSuiteId)?.name ?? 'Frozen suite')
    : sourceMode === 'existing'
      ? (selectedTaskIds.length === 1 ? published.find((item) => item.id === selectedTaskIds[0])?.title : `${selectedTaskIds.length} published tasks`)
      : (displayTask?.title ?? title)

  return <>
    <div className="evals-page-header"><div><span className="eyebrow">Guided setup</span><h1>New evaluation</h1><p>Pick tasks, choose what to compare, and review before running.</p></div></div>
    <ol className="eval-guide-steps" aria-label="Evaluation progress">{['Select tasks', 'Choose comparison', 'Review & run'].map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} className={step === index ? 'current' : step > index ? 'complete' : ''}><span>{index + 1}</span>{label}</li>)}</ol>
    <div className="case-create-card eval-guide-card" aria-busy={!!busy}>
      {!live && <p className="eval-guide-note">Connect to the backend to set up an evaluation.</p>}
      {error && <div className="evals-error" role="alert">{error}</div>}
      <fieldset disabled={!!busy || !live}>
        {step === 0 && <>
          <h2>What should Codex run?</h2>
          <p className="eval-guide-note">Each candidate runs the same tasks from the same pinned Git commits.</p>
          {!locked && !displayTask && (published.length > 0 || frozenSuites.length > 0) && (
            <label>Source
              <select value={sourceMode} onChange={(event) => setSourceMode(event.target.value as SourceMode)}>
                <option value="new">Add a new task</option>
                {published.length > 0 && <option value="existing">Select published tasks ({published.length})</option>}
                {frozenSuites.length > 0 && <option value="suite">Use a frozen suite ({frozenSuites.length})</option>}
              </select>
            </label>
          )}
          {locked ? <p className="eval-guide-note">{displayTask?.title} is validated and ready. Continue to choose comparison settings.</p> : sourceMode === 'suite' ? (
            <label>Frozen suite
              <select value={selectedSuiteId} onChange={(event) => setSelectedSuiteId(Number(event.target.value))}>
                <option value={0}>Select a frozen suite</option>
                {frozenSuites.map((suite) => <option key={suite.id} value={suite.id}>{suite.name} v{suite.latest_version.version} ({suite.latest_version.cases.length} tasks)</option>)}
              </select>
            </label>
          ) : sourceMode === 'existing' ? (
            <div className="eval-guide-task-list">
              <p className="eval-guide-note">Select one or more published tasks to evaluate together.</p>
              {published.map((item) => (
                <label key={item.id}>
                  <input type="checkbox" checked={selectedTaskIds.includes(item.id)} onChange={() => setSelectedTaskIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} />
                  {item.title}
                </label>
              ))}
            </div>
          ) : <>
            <label>Task name<input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} placeholder="Fix parser regression" /></label>
            <label>Workspace<select disabled={!!displayTask} value={selectedWorkspace} onChange={(event) => setWorkspaceId(Number(event.target.value))}><option value={0} disabled>Select a workspace</option>{workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            {!workspaces.length && <p className="eval-guide-note">Use Add repository above to import a GitHub repository, or add a local workspace in Chat mode.</p>}
            <label>Task prompt<textarea rows={5} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Describe the change Codex should make and what success looks like." /></label>
            <label>Test command<input value={command} onChange={(event) => setCommand(event.target.value)} placeholder='e.g. pytest -q -k "parser edge"' /><span className="eval-guide-note">Runs after Codex finishes. Supports plain and quoted arguments.</span></label>
            {unsafeCommand && <p role="alert" className="preflight-warning">Shell operators (|, ;, &, &lt;, &gt;, `, $) are not supported here. Put complex verification in a script.</p>}
            {badSha && <p role="alert" className="preflight-warning">Enter a full 40-character Git commit SHA, or leave it blank.</p>}
            <label>Expected test result before Codex runs<select value={expectation} onChange={(event) => setExpectation(event.target.value)}><option value="required_scorer_fails">Fail — Codex needs to fix it</option><option value="required_scorer_passes">Pass — Codex should keep it passing</option><option value="none">Either — do not require a base result</option></select></label>
            <details><summary>Advanced task settings</summary><label>Base commit<input value={baseSha} onChange={(event) => setBaseSha(event.target.value)} placeholder="Leave blank to use the current HEAD commit" /></label><p className="eval-guide-note">The task uses committed files. For hidden tests or custom scorers, use Tasks in the sidebar.</p></details>
          </>}
          <div className="case-create-actions"><button className="primary-action" disabled={step0Disabled} onClick={() => void prepareTask()}>Validate & continue</button></div>
        </>}
        {step === 1 && <>
          <h2>What do you want to compare?</h2>
          <label>Compare across
            <select value={compareBy} onChange={(event) => { changeSettings(); setCompareBy(event.target.value as ComparisonMode) }}>
              <option value="reasoning">Reasoning effort (e.g. medium vs high)</option>
              <option value="provider">Coding agents (Codex vs Antigravity)</option>
              <option value="model">Models (Model A vs Model B)</option>
              <option value="preamble">Instructions / preamble (A vs B)</option>
            </select>
          </label>
          {compareBy !== 'provider' && (
            <label>Coding agent
              <select value={provider} onChange={(event) => { changeSettings(); setProvider(event.target.value as AgentProvider) }}>
                <option value="codex">Codex</option>
                <option value="antigravity">Antigravity</option>
              </select>
            </label>
          )}
          {compareBy === 'provider' && <>
            <p className="eval-guide-note">Runs the exact same tasks on both Codex and Antigravity.</p>
            <label>Codex model (optional)<input value={model} onChange={(event) => { changeSettings(); setModel(event.target.value) }} placeholder="Leave blank for Codex default" /></label>
            <label>Antigravity model (optional)<input value={modelB} onChange={(event) => { changeSettings(); setModelB(event.target.value) }} placeholder="Leave blank for Antigravity default" /></label>
            <label>Shared reasoning effort
              <select value={selectedEfforts[0] ?? 'medium'} onChange={(event) => { changeSettings(); setSelectedEfforts([event.target.value]) }}>
                {efforts.map((effort) => <option key={effort} value={effort}>{effortLabel(effort)}</option>)}
              </select>
            </label>
          </>}
          {compareBy === 'reasoning' && <>
            <p className="eval-guide-note">Select one level to evaluate, or two to compare. Both use the same model and instructions.</p>
            <div className="eval-guide-efforts">{efforts.map((effort) => <label key={effort} className={selectedEfforts.includes(effort) ? 'selected' : ''}><input type="checkbox" checked={selectedEfforts.includes(effort)} disabled={!selectedEfforts.includes(effort) && selectedEfforts.length === 2} onChange={() => { changeSettings(); setSelectedEfforts((current) => current.includes(effort) ? current.filter((item) => item !== effort) : [...current, effort]) }} />{effortLabel(effort)}</label>)}</div>
            <label>Model<input value={model} onChange={(event) => { changeSettings(); setModel(event.target.value) }} placeholder="Leave blank to use the default model" /></label>
          </>}
          {compareBy === 'model' && <>
            <label>Model A<input value={model} onChange={(event) => { changeSettings(); setModel(event.target.value) }} placeholder="e.g. gpt-5.1-codex" /></label>
            <label>Model B<input value={modelB} onChange={(event) => { changeSettings(); setModelB(event.target.value) }} placeholder="e.g. gpt-5.3-codex" /></label>
            <label>Shared reasoning effort
              <select value={selectedEfforts[0] ?? 'medium'} onChange={(event) => { changeSettings(); setSelectedEfforts([event.target.value]) }}>
                {efforts.map((effort) => <option key={effort} value={effort}>{effortLabel(effort)}</option>)}
              </select>
            </label>
          </>}
          {compareBy === 'preamble' && <>
            <label>Instructions A<textarea rows={3} value={preamble} onChange={(event) => { changeSettings(); setPreamble(event.target.value) }} placeholder="Baseline instructions (can be empty)" /></label>
            <label>Instructions B<textarea rows={3} value={preambleB} onChange={(event) => { changeSettings(); setPreambleB(event.target.value) }} placeholder="Candidate instructions to compare against A" /></label>
            <label>Model<input value={model} onChange={(event) => { changeSettings(); setModel(event.target.value) }} placeholder="Leave blank to use the default model" /></label>
            <label>Shared reasoning effort
              <select value={selectedEfforts[0] ?? 'medium'} onChange={(event) => { changeSettings(); setSelectedEfforts([event.target.value]) }}>
                {efforts.map((effort) => <option key={effort} value={effort}>{effortLabel(effort)}</option>)}
              </select>
            </label>
          </>}
          <label>Runs per configuration<input type="number" min={1} max={10} value={samples} onChange={(event) => { changeSettings(); setSamples(Number(event.target.value)) }} /><span className="eval-guide-note">Repeat runs to account for variation. More runs take more time.</span></label>
          <details><summary>Execution & shared instructions</summary>
            <label>Concurrency (1–4)<input type="number" min={1} max={4} value={concurrency} onChange={(event) => { changeSettings(); setConcurrency(Number(event.target.value)) }} /></label>
            <label>Per-attempt timeout (seconds)<input type="number" min={30} max={7200} value={timeoutSeconds} onChange={(event) => { changeSettings(); setTimeoutSeconds(Number(event.target.value)) }} /></label>
            {compareBy !== 'preamble' && <label>Instructions for every run<textarea rows={3} value={preamble} onChange={(event) => { changeSettings(); setPreamble(event.target.value) }} placeholder="Optional instructions shared by both configurations" /></label>}
          </details>
          <div className="case-create-actions"><button className="secondary-action" onClick={() => setStep(0)}>Back</button><button className="primary-action" disabled={step1Disabled} onClick={() => void review()}>Review evaluation</button></div>
        </>}
        {step === 2 && preflight && <>
          <h2>Ready to run?</h2><dl className="eval-guide-summary"><div><dt>Target</dt><dd>{targetLabel}</dd></div><div><dt>Comparison</dt><dd>{comparisonSummary}</dd></div><div><dt>Total runs</dt><dd>{preflight.attempt_count} ({preflight.case_count} tasks × {preflight.config_count} configs × {preflight.samples_per_case} samples)</dd></div><div><dt>Execution</dt><dd>Concurrency {concurrency} · {timeoutSeconds}s timeout</dd></div></dl>
          <p className="eval-guide-note">Runs execute in disposable Git worktrees with workspace write access and network disabled. Tasks and configurations are saved as immutable snapshots.</p>
          {preflight.warnings.map((warning) => <p className="preflight-warning" key={warning}>{warning}</p>)}
          {!!preflight.invalid_case_revision_ids.length && <p role="alert" className="preflight-warning">One or more tasks cannot run. Open Tasks to resolve validation issues.</p>}
          <div className="case-create-actions"><button className="secondary-action" disabled={hasExperiment} onClick={() => setStep(1)}>Back</button><button className="primary-action" disabled={!!preflight.invalid_case_revision_ids.length} onClick={() => void start()}>{hasExperiment ? 'Retry start' : `Run evaluation · ${preflight.attempt_count} runs`}</button></div>
        </>}
      </fieldset>
      {busy && <p className="eval-guide-note" role="status">{busy}</p>}
    </div>
  </>
}
