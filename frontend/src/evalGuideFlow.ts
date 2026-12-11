import type { RpcClient } from './rpcClient'
import type { EvalCase, EvalConfig, EvalExperiment, EvalSuite } from './generated/rpcContract'
import { parseCommandArgs } from './commandArgs.ts'

export type ComparisonMode = 'reasoning' | 'model' | 'preamble' | 'provider'
export type AgentProvider = 'codex' | 'antigravity'

type TaskInput = {
  existing?: EvalCase
  existingTasks?: EvalCase[]
  existingSuite?: EvalSuite
  title: string
  prompt: string
  workspaceId: number
  baseSha: string
  command: string
  expectation: string
}

export type ReasoningInput = {
  compareBy?: ComparisonMode
  provider?: AgentProvider
  efforts: string[]
  model: string
  modelB?: string
  preamble: string
  preambleB?: string
  samples: number
  concurrency?: number
  timeoutSeconds?: number
}

type Callbacks = {
  onCase: (value: EvalCase) => void
  onSuite: (value: EvalSuite) => void
  onConfig: (value: EvalConfig) => void
  onExperiment: (value: EvalExperiment) => void
  progress: (message: string) => void
}

type VariantSpec = {
  label: string
  provider?: AgentProvider
  model: string | null
  effort: string
  preamble: string
}

/** Successful writes are retained so later failures can resume the same setup. */
export class EvalGuideFlow {
  private task: EvalCase | null = null
  private suite: EvalSuite | null = null
  private suiteLabel = ''
  private workspaceId: number | null = null
  private configs: EvalConfig[] = []
  private settingsKey = ''
  private experiment: EvalExperiment | null = null
  private request: RpcClient['request']
  private callbacks: Callbacks
  constructor(request: RpcClient['request'], callbacks: Callbacks) { this.request = request; this.callbacks = callbacks }

  private rememberTask(value: EvalCase) {
    this.task = value
    if (value.latest_revision) this.workspaceId = value.latest_revision.workspace_id
    this.callbacks.onCase(value)
  }
  private rememberSuite(value: EvalSuite) { this.suite = value; this.callbacks.onSuite(value) }

  async prepareTask(input: TaskInput) {
    this.callbacks.progress('Preparing task…')
    if (input.existingSuite) {
      if (input.existingSuite.latest_version.status !== 'frozen') throw new Error('Select a frozen suite.')
      this.suite = input.existingSuite
      this.suiteLabel = input.existingSuite.name
      this.workspaceId = input.workspaceId || null
      return
    }
    const selectedTasks = input.existingTasks?.length ? input.existingTasks : input.existing ? [input.existing] : []
    if (selectedTasks.length > 1) {
      const invalid = selectedTasks.find((item) => item.latest_revision?.status !== 'published')
      if (invalid) throw new Error(`Task "${invalid.title}" is not published.`)
      const revisionIds = selectedTasks.map((item) => item.latest_revision!.id)
      this.workspaceId = selectedTasks[0].latest_revision!.workspace_id
      this.suiteLabel = `${selectedTasks.length} tasks`
      this.callbacks.progress('Preparing evaluation…')
      if (!this.suite) this.rememberSuite(await this.request('eval.suite.create', { name: `${selectedTasks[0].title} + ${selectedTasks.length - 1} more · guided evaluation` }))
      if (this.suite!.latest_version.status !== 'frozen') {
        this.rememberSuite(await this.request('eval.suite.update_draft', { suite_id: this.suite!.id, version_id: this.suite!.latest_version.id, case_revision_ids: revisionIds }))
        this.rememberSuite(await this.request('eval.suite.freeze', { suite_id: this.suite!.id, version_id: this.suite!.latest_version.id }))
      }
      return
    }
    if (!this.task && selectedTasks.length === 1) this.rememberTask(selectedTasks[0])
    if (this.task?.latest_revision?.status !== 'published') {
      if (!input.title.trim() || !input.prompt.trim() || !input.workspaceId || !input.command.trim()) throw new Error('Enter a task name, workspace, prompt, and test command.')
      const argv = parseCommandArgs(input.command)
      if (!argv.length) throw new Error('Enter a test command.')
      if (!this.task) this.rememberTask(await this.request('eval.case.create', { title: input.title.trim(), prompt: input.prompt.trim(), workspace_id: input.workspaceId, base_sha: input.baseSha.trim() || null }))
      const revision = this.task!.latest_revision
      if (!revision) throw new Error('Task revision is unavailable.')
      this.rememberTask(await this.request('eval.case.update_draft', {
        case_id: this.task!.id, revision_id: revision.id, title: input.title.trim(), prompt: input.prompt.trim(), base_sha: input.baseSha.trim() || revision.base_sha,
        scorer_spec: [{ type: 'command', key: 'verifier', argv }], path_policy: { base_expectation: input.expectation },
      }))
      this.callbacks.progress('Checking the task and test command…')
      this.rememberTask(await this.request('eval.case.validate', { case_id: this.task!.id, revision_id: revision.id }))
      if (this.task!.latest_revision?.validation_status !== 'valid') {
        const problems = this.task!.latest_revision?.validation_details.problems
        throw new Error(Array.isArray(problems) && problems.length ? problems.join('\n') : 'Validation failed. Check the base commit and test command, then try again.')
      }
      this.rememberTask(await this.request('eval.case.publish', { case_id: this.task!.id, revision_id: revision.id }))
    }
    if (!this.task?.latest_revision) throw new Error('Task revision is unavailable.')
    this.suiteLabel = this.task.title
    this.callbacks.progress('Preparing evaluation…')
    if (!this.suite) this.rememberSuite(await this.request('eval.suite.create', { name: `${this.task.title} · guided evaluation` }))
    if (this.suite!.latest_version.status !== 'frozen') {
      this.rememberSuite(await this.request('eval.suite.update_draft', { suite_id: this.suite!.id, version_id: this.suite!.latest_version.id, case_revision_ids: [this.task.latest_revision.id] }))
      this.rememberSuite(await this.request('eval.suite.freeze', { suite_id: this.suite!.id, version_id: this.suite!.latest_version.id }))
    }
  }

  private variants(input: ReasoningInput): { label: string; items: VariantSpec[] } {
    const mode: ComparisonMode = input.compareBy ?? 'reasoning'
    if (mode === 'provider') {
      const effort = input.efforts[0] ?? 'medium'
      if (!['low', 'medium', 'high', 'xhigh'].includes(effort)) throw new Error('Choose a valid reasoning level.')
      return {
        label: 'Codex vs Antigravity',
        items: [
          { label: 'Codex', provider: 'codex', model: input.model.trim() || null, effort, preamble: input.preamble },
          { label: 'Antigravity', provider: 'antigravity', model: (input.modelB ?? '').trim() || null, effort, preamble: input.preamble },
        ],
      }
    }
    if (mode === 'model') {
      const modelA = input.model.trim()
      const modelB = (input.modelB ?? '').trim()
      const effort = input.efforts[0] ?? 'medium'
      if (!modelA || !modelB || modelA === modelB) throw new Error('Enter two distinct model names to compare.')
      if (!['low', 'medium', 'high', 'xhigh'].includes(effort)) throw new Error('Choose a valid reasoning level.')
      return {
        label: `${modelA} vs ${modelB}`,
        items: [
          { label: modelA, provider: input.provider, model: modelA, effort, preamble: input.preamble },
          { label: modelB, provider: input.provider, model: modelB, effort, preamble: input.preamble },
        ],
      }
    }
    if (mode === 'preamble') {
      const effort = input.efforts[0] ?? 'medium'
      const preambleA = input.preamble.trim()
      const preambleB = (input.preambleB ?? '').trim()
      if (preambleA === preambleB) throw new Error('Enter two different instruction preambles to compare.')
      if (!['low', 'medium', 'high', 'xhigh'].includes(effort)) throw new Error('Choose a valid reasoning level.')
      return {
        label: 'instructions A vs B',
        items: [
          { label: 'instructions A', provider: input.provider, model: input.model.trim() || null, effort, preamble: input.preamble },
          { label: 'instructions B', provider: input.provider, model: input.model.trim() || null, effort, preamble: input.preambleB ?? '' },
        ],
      }
    }
    if (!input.efforts.length || input.efforts.length > 2 || new Set(input.efforts).size !== input.efforts.length || input.efforts.some((effort) => !['low', 'medium', 'high', 'xhigh'].includes(effort))) {
      throw new Error('Choose one or two reasoning levels.')
    }
    return {
      label: `${input.efforts.join(' vs ')} reasoning`,
      items: input.efforts.map((effort) => ({
        label: `${effort} reasoning`,
        provider: input.provider,
        model: input.model.trim() || null,
        effort,
        preamble: input.preamble,
      })),
    }
  }

  private plan(input: ReasoningInput) {
    if (!this.suite || !this.configs.length) throw new Error('Prepare a task and reasoning settings first.')
    const concurrency = input.concurrency ?? 1
    const timeoutSeconds = input.timeoutSeconds ?? 1800
    const { label } = this.variants(input)
    return {
      name: `${this.suiteLabel || this.suite.name} · ${label}`,
      suite_version_id: this.suite.latest_version.id,
      config_snapshot_ids: this.configs.map((item) => item.snapshot.id),
      samples_per_case: input.samples,
      concurrency,
      timeout_seconds: timeoutSeconds,
    }
  }

  async review(input: ReasoningInput) {
    if (this.suite?.latest_version.status !== 'frozen') throw new Error('Prepare a task first.')
    const { items } = this.variants(input)
    const concurrency = input.concurrency ?? 1
    const timeoutSeconds = input.timeoutSeconds ?? 1800
    if (!Number.isInteger(input.samples) || input.samples < 1 || input.samples > 10) throw new Error('Choose between 1 and 10 runs per level.')
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) throw new Error('Choose concurrency between 1 and 4.')
    if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 30 || timeoutSeconds > 7200) throw new Error('Choose a timeout between 30 and 7200 seconds.')
    const key = JSON.stringify(items)
    if (key !== this.settingsKey) { this.settingsKey = key; this.configs = [] }
    for (let index = this.configs.length; index < items.length; index++) {
      const variant = items[index]
      this.callbacks.progress(`Saving ${variant.label} settings…`)
      const config = await this.request('eval.config.capture', {
        name: `${this.suiteLabel || this.suite.name} · ${variant.label}`,
        ...(this.workspaceId ? { workspace_id: this.workspaceId } : {}),
        ...(variant.provider ? { provider: variant.provider } : {}),
        model: variant.model,
        reasoning_effort: variant.effort,
        instruction_preamble: variant.preamble,
        sandbox_policy: { mode: 'workspace-write', network: false },
      })
      this.configs.push(config)
      this.callbacks.onConfig(config)
    }
    this.callbacks.progress('Reviewing evaluation…')
    return this.request('eval.experiment.preflight', this.plan(input))
  }

  async start(input: ReasoningInput) {
    this.callbacks.progress('Creating evaluation…')
    if (!this.experiment) {
      this.experiment = await this.request('eval.experiment.create', this.plan(input))
      this.callbacks.onExperiment(this.experiment)
    } else {
      this.experiment = await this.request('eval.experiment.get', { experiment_id: this.experiment.id })
    }
    if (this.experiment.status === 'ready') {
      this.callbacks.progress('Starting evaluation…')
      await this.request('eval.experiment.start', { experiment_id: this.experiment.id })
    }
    this.experiment = await this.request('eval.experiment.get', { experiment_id: this.experiment.id })
    this.callbacks.onExperiment(this.experiment)
  }
}
