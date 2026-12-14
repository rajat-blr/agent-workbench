import { useEffect, useState } from 'react'
import { ArrowLeft, Beaker, FlaskConical, FolderGit2, Layers3, Plus, Settings2, SlidersHorizontal, Trash2 } from 'lucide-react'
import { rpcClient } from './runtime'
import type { EvalAttemptDetail, EvalAttemptEvent, EvalCase, EvalConfig, EvalExperiment, EvalExperimentEvent, EvalPreflight, EvalScorerOutput, EvalStep, EvalSuite, RunDiff, Workspace } from './runtime'
import { RunDiffView } from './RunDiffView'
import { EvalResultsView } from './EvalResultsView'
import { EvalTraceView } from './EvalTraceView'
import { EvalConfigDiff } from './EvalConfigDiff'
import { EvalGuide } from './EvalGuide'
import { EvalRepositoryImport } from './EvalRepositoryImport'
import { SlideOverDrawer } from './SlideOverDrawer'
import { formatCommandArgs, parseCommandArgs } from './commandArgs'

type Section = 'guided' | 'experiments' | 'cases' | 'suites' | 'configurations'

type Props = {
  live: boolean
  demo: boolean
  workspaces: Workspace[]
  defaultProvider?: 'codex' | 'antigravity'
  onWorkspaceAdded: (workspace: Workspace) => void
}

export function EvalsMode({ live, demo, workspaces, defaultProvider = 'codex', onWorkspaceAdded }: Props) {
  const [section, setSection] = useState<Section>('experiments')
  const [guideVersion, setGuideVersion] = useState(0)
  const [showRepositoryImport, setShowRepositoryImport] = useState(false)
  const [importedWorkspace, setImportedWorkspace] = useState<Workspace | null>(null)
  const [cases, setCases] = useState<EvalCase[]>([])
  const [showCreate, setShowCreate] = useState(false)
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [workspaceId, setWorkspaceId] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editingCaseId, setEditingCaseId] = useState<number | null>(null)
  const [baseSha, setBaseSha] = useState('')
  const [draftPrompt, setDraftPrompt] = useState('')
  const [verifierCommand, setVerifierCommand] = useState('')
  const [setupCommand, setSetupCommand] = useState('')
  const [allowedDiffPaths, setAllowedDiffPaths] = useState('')
  const [forbiddenDiffPaths, setForbiddenDiffPaths] = useState('')
  const [requiredDiffPaths, setRequiredDiffPaths] = useState('')
  const [fileAssertionPath, setFileAssertionPath] = useState('')
  const [fileAssertionKind, setFileAssertionKind] = useState<'exists' | 'absent' | 'contains' | 'regex' | 'json_value'>('exists')
  const [fileAssertionJsonPath, setFileAssertionJsonPath] = useState('')
  const [fileAssertionExpected, setFileAssertionExpected] = useState('')
  const [judgeCommand, setJudgeCommand] = useState('')
  const [judgeRubric, setJudgeRubric] = useState('')
  const [heldOutPath, setHeldOutPath] = useState('')
  const [heldOutContent, setHeldOutContent] = useState('')
  const [clearHeldOut, setClearHeldOut] = useState(false)
  const [baseExpectation, setBaseExpectation] = useState('required_scorer_fails')
  const [suites, setSuites] = useState<EvalSuite[]>([])
  const [configs, setConfigs] = useState<EvalConfig[]>([])
  const [newSuiteName, setNewSuiteName] = useState('')
  const [selectedSuiteCaseIds, setSelectedSuiteCaseIds] = useState<number[]>([])
  const [showAdvancedDrawer, setShowAdvancedDrawer] = useState(false)
  const [showSuiteDrawer, setShowSuiteDrawer] = useState(false)
  const [showConfigDrawer, setShowConfigDrawer] = useState(false)
  const [showConfigDiff, setShowConfigDiff] = useState(false)
  const [catalogSearch, setCatalogSearch] = useState('')
  const [experimentStatusFilter, setExperimentStatusFilter] = useState('all')
  const [newConfigName, setNewConfigName] = useState('')
  const [configProvider, setConfigProvider] = useState<'codex' | 'antigravity'>(defaultProvider)
  const [configModel, setConfigModel] = useState('')
  const [reasoningEffort, setReasoningEffort] = useState('medium')
  const [configPreamble, setConfigPreamble] = useState('')
  const [configSandbox, setConfigSandbox] = useState('workspace-write')
  const [configPinInstructions, setConfigPinInstructions] = useState(false)
  const [configAllowNetwork, setConfigAllowNetwork] = useState(false)
  const [configCaptureWorkspace, setConfigCaptureWorkspace] = useState(0)
  const [experiments, setExperiments] = useState<EvalExperiment[]>([])
  const [experimentName, setExperimentName] = useState('')
  const [suiteVersionId, setSuiteVersionId] = useState(0)
  const [selectedConfigIds, setSelectedConfigIds] = useState<number[]>([])
  const [samples, setSamples] = useState(1)
  const [concurrency, setConcurrency] = useState(1)
  const [timeoutSeconds, setTimeoutSeconds] = useState(1800)
  const [preflight, setPreflight] = useState<EvalPreflight | null>(null)
  const [selectedExperiment, setSelectedExperiment] = useState<EvalExperiment | null>(null)
  const [selectedAttempt, setSelectedAttempt] = useState<EvalAttemptDetail | null>(null)
  const [attemptSteps, setAttemptSteps] = useState<EvalStep[]>([])
  const [attemptEvents, setAttemptEvents] = useState<EvalAttemptEvent[]>([])
  const [attemptStepQuery, setAttemptStepQuery] = useState('')
  const [attemptResponseCopied, setAttemptResponseCopied] = useState(false)
  const [evalDiff, setEvalDiff] = useState<RunDiff | null>(null)
  const [scorerOutput, setScorerOutput] = useState<EvalScorerOutput | null>(null)
  const [scorerOutputError, setScorerOutputError] = useState<{ artifactId: number; message: string } | null>(null)
  const [scorerOutputLoading, setScorerOutputLoading] = useState(false)
  const selectedWorkspaceId = workspaceId || workspaces[0]?.id || 0
  const runningExperimentIds = experiments.filter((item) => item.status === 'running').map((item) => item.id)
  const runningExperimentKey = runningExperimentIds.join(',')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (evalDiff) setEvalDiff(null)
      else if (selectedAttempt) setSelectedAttempt(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [evalDiff, selectedAttempt])

  useEffect(() => {
    if (!live || demo || !selectedAttempt || selectedAttempt.status !== 'running') return
    let active = true
    const attemptId = selectedAttempt.id
    const poll = () => {
      void Promise.all([
        rpcClient.request('eval.attempt.get', { attempt_id: attemptId }),
        rpcClient.request('eval.attempt.steps', { attempt_id: attemptId }),
        rpcClient.request('eval.attempt.events', { attempt_id: attemptId }),
      ]).then(([detail, steps, events]) => {
        if (!active) return
        setSelectedAttempt(detail)
        setAttemptSteps(steps)
        setAttemptEvents(events)
      }).catch(() => undefined)
    }
    const timer = window.setInterval(poll, 2_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [live, demo, selectedAttempt])

  useEffect(() => {
    if (!live) return
    let cancelled = false
    let refreshing = false
    const refresh = () => {
      if (cancelled || refreshing) return
      refreshing = true
      void Promise.all([
      rpcClient.request('eval.case.list'),
      rpcClient.request('eval.suite.list'),
      rpcClient.request('eval.config.list'),
      rpcClient.request('eval.experiment.list'),
    ]).then(([loadedCases, loadedSuites, loadedConfigs, loadedExperiments]) => {
      if (!cancelled) { setCases(loadedCases); setSuites(loadedSuites); setConfigs(loadedConfigs); setExperiments(loadedExperiments); if (demo) setSelectedExperiment(loadedExperiments[0] ?? null); setError(null) }
    }).catch((requestError) => {
      if (!cancelled) setError(requestError instanceof Error ? requestError.message : 'Could not load eval cases.')
    }).finally(() => {
      refreshing = false
    })
    }
    refresh()
    if (!demo) {
      rpcClient.onEvalCatalogChanged(refresh)
      window.addEventListener('focus', refresh)
    }
    return () => {
      cancelled = true
      if (!demo) {
        rpcClient.onEvalCatalogChanged(null)
        window.removeEventListener('focus', refresh)
      }
    }
  }, [live, demo])

  useEffect(() => {
    const subscribedIds = runningExperimentKey ? runningExperimentKey.split(',').map(Number) : []
    if (!live || demo || !subscribedIds.length) return
    let cancelled = false
    const refreshExperiment = (event: EvalExperimentEvent) => {
      void rpcClient.request('eval.experiment.get', { experiment_id: event.experiment_id }).then((updated) => {
        if (cancelled) return
        setExperiments((current) => current.map((item) => item.id === updated.id ? updated : item))
        setSelectedExperiment((current) => current?.id === updated.id ? updated : current)
      }).catch(() => undefined)
    }
    rpcClient.onExperimentEvent(refreshExperiment)
    for (const experimentId of subscribedIds) {
      void rpcClient.request('eval.experiment.subscribe', { experiment_id: experimentId }).catch(() => undefined)
    }
    return () => {
      cancelled = true
      rpcClient.onExperimentEvent(null)
      for (const experimentId of subscribedIds) {
        void rpcClient.request('eval.experiment.unsubscribe', { experiment_id: experimentId }).catch(() => undefined)
      }
    }
  }, [live, demo, runningExperimentKey])

  const createCase = async () => {
    if (!title.trim() || !prompt.trim() || !selectedWorkspaceId) return
    setLoading(true)
    try {
      const created = await rpcClient.request('eval.case.create', {
        title: title.trim(),
        prompt: prompt.trim(),
        workspace_id: selectedWorkspaceId,
      })
      setCases((current) => [created, ...current])
      setTitle(''); setPrompt(''); setShowCreate(false); setError(null)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not create the case.')
    } finally { setLoading(false) }
  }

  const replaceCase = (updated: EvalCase) => setCases((current) => current.map((item) => item.id === updated.id ? updated : item))
  const editCase = (evalCase: EvalCase) => {
    if (!evalCase.latest_revision) return
    setEditingCaseId(evalCase.id); setBaseSha(evalCase.latest_revision.base_sha ?? '')
    setDraftPrompt(evalCase.latest_revision.prompt)
    setHeldOutPath(''); setHeldOutContent(''); setClearHeldOut(false)
    setBaseExpectation(typeof evalCase.latest_revision.path_policy.base_expectation === 'string' ? evalCase.latest_revision.path_policy.base_expectation : 'required_scorer_fails')
    const command = evalCase.latest_revision.scorer_spec.find((scorer) => scorer.type === 'command')
    const setupStep = evalCase.latest_revision.setup_spec.find((step) => step.type === 'command')
    const diffScorer = evalCase.latest_revision.scorer_spec.find((scorer) => scorer.type === 'diff')
    const fileScorer = evalCase.latest_revision.scorer_spec.find((scorer) => scorer.type === 'file')
    const judgeScorer = evalCase.latest_revision.scorer_spec.find((scorer) => scorer.type === 'rubric_judge')
    const candidates = evalCase.latest_revision.validation_details.candidate_verifier_commands
    setVerifierCommand(Array.isArray(command?.argv) ? formatCommandArgs(command.argv as string[]) : Array.isArray(candidates) && typeof candidates[0] === 'string' ? candidates[0] : '')
    setSetupCommand(Array.isArray(setupStep?.argv) ? formatCommandArgs(setupStep.argv as string[]) : '')
    setAllowedDiffPaths(Array.isArray(diffScorer?.allowed) ? (diffScorer.allowed as string[]).join(', ') : '')
    setForbiddenDiffPaths(Array.isArray(diffScorer?.forbidden) ? (diffScorer.forbidden as string[]).join(', ') : '')
    setRequiredDiffPaths(Array.isArray(diffScorer?.required_paths) ? (diffScorer.required_paths as string[]).join(', ') : '')
    setFileAssertionPath(typeof fileScorer?.path === 'string' ? fileScorer.path : '')
    const rawKind = typeof fileScorer?.assertion === 'string' ? fileScorer.assertion : 'exists'
    setFileAssertionKind((['exists', 'absent', 'contains', 'regex', 'json_value'].includes(rawKind) ? rawKind : 'exists') as 'exists' | 'absent' | 'contains' | 'regex' | 'json_value')
    setFileAssertionJsonPath(typeof fileScorer?.json_path === 'string' ? fileScorer.json_path : '')
    setFileAssertionExpected(fileScorer?.expected != null ? String(fileScorer.expected) : '')
    setJudgeCommand(Array.isArray(judgeScorer?.command) ? formatCommandArgs(judgeScorer.command as string[]) : '')
    setJudgeRubric(typeof judgeScorer?.rubric === 'string' ? judgeScorer.rubric : '')
  }
  const saveDraft = async (evalCase: EvalCase) => {
    if (!evalCase.latest_revision) return
    let argv: string[]
    let setupArgv: string[]
    let judgeArgv: string[]
    try {
      argv = parseCommandArgs(verifierCommand)
      setupArgv = parseCommandArgs(setupCommand)
      judgeArgv = parseCommandArgs(judgeCommand)
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : 'Invalid command syntax.')
      return
    }
    setLoading(true)
    try {
      const verifierUpdate = clearHeldOut ? { verifier_files: [] } : heldOutPath.trim() ? { verifier_files: [{ path: heldOutPath.trim(), content: heldOutContent }] } : {}
      const existing = evalCase.latest_revision.scorer_spec
      const commandIndex = existing.findIndex((scorer) => scorer.type === 'command')
      const original = commandIndex < 0 ? '' : formatCommandArgs(existing[commandIndex].argv as string[])
      const splitGlobs = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean)
      const allowedGlobs = splitGlobs(allowedDiffPaths)
      const forbiddenGlobs = splitGlobs(forbiddenDiffPaths)
      const requiredGlobs = splitGlobs(requiredDiffPaths)
      const existingDiff = existing.find((scorer) => scorer.type === 'diff')
      const originalDiffKey = JSON.stringify([existingDiff?.allowed ?? [], existingDiff?.forbidden ?? [], existingDiff?.required_paths ?? []])
      const nextDiffKey = JSON.stringify([allowedGlobs, forbiddenGlobs, requiredGlobs])
      const existingFile = existing.find((scorer) => scorer.type === 'file')
      const originalFileKey = JSON.stringify([existingFile?.path ?? '', existingFile?.assertion ?? 'exists', existingFile?.json_path ?? '', existingFile?.expected != null ? String(existingFile.expected) : ''])
      const nextFileKey = JSON.stringify([fileAssertionPath.trim(), fileAssertionKind, fileAssertionJsonPath.trim(), fileAssertionExpected])
      const existingJudge = existing.find((scorer) => scorer.type === 'rubric_judge')
      const originalJudgeKey = JSON.stringify([Array.isArray(existingJudge?.command) ? formatCommandArgs(existingJudge.command as string[]) : '', existingJudge?.rubric ?? ''])
      const nextJudgeKey = JSON.stringify([judgeCommand.trim(), judgeRubric.trim()])
      const scorersChanged = verifierCommand.trim() !== original
        || nextDiffKey !== originalDiffKey
        || nextFileKey !== originalFileKey
        || nextJudgeKey !== originalJudgeKey
      let nextScorers = existing
      if (scorersChanged) {
        nextScorers = commandIndex < 0
          ? [...existing, ...(argv.length ? [{ type: 'command', key: 'verifier', argv }] : [])]
          : existing.flatMap((scorer, index) => index !== commandIndex ? [scorer] : argv.length ? [{ ...scorer, argv }] : [])
        nextScorers = nextScorers.filter((scorer) => !['diff', 'file', 'rubric_judge'].includes(String(scorer.type)))
        if (allowedGlobs.length || forbiddenGlobs.length || requiredGlobs.length) {
          nextScorers.push({ type: 'diff', key: 'diff_paths', allowed: allowedGlobs, forbidden: forbiddenGlobs, required_paths: requiredGlobs })
        }
        if (fileAssertionPath.trim()) {
          let parsedExpected: unknown = fileAssertionExpected
          if (fileAssertionKind === 'json_value') {
            try { parsedExpected = JSON.parse(fileAssertionExpected) } catch { parsedExpected = fileAssertionExpected }
          }
          nextScorers.push({
            type: 'file',
            key: 'file_check',
            path: fileAssertionPath.trim(),
            assertion: fileAssertionKind,
            ...(fileAssertionKind === 'json_value' && fileAssertionJsonPath.trim() ? { json_path: fileAssertionJsonPath.trim() } : {}),
            ...(!['exists', 'absent'].includes(fileAssertionKind) ? { expected: parsedExpected } : {}),
          })
        }
        if (judgeArgv.length && judgeRubric.trim()) {
          nextScorers.push({ type: 'rubric_judge', key: 'rubric_judge', command: judgeArgv, rubric: judgeRubric.trim(), required: false })
        }
      }
      const existingSetup = evalCase.latest_revision.setup_spec.find((step) => step.type === 'command')
      const originalSetup = Array.isArray(existingSetup?.argv) ? formatCommandArgs(existingSetup.argv as string[]) : ''
      const setupUpdate = setupCommand.trim() === originalSetup ? {} : { setup_spec: setupArgv.length ? [{ type: 'command', key: 'setup', argv: setupArgv }] : [] }
      // Prompt-only edits must preserve every scorer and its original options.
      const scorerUpdate = scorersChanged ? { scorer_spec: nextScorers } : {}
      replaceCase(await rpcClient.request('eval.case.update_draft', { case_id: evalCase.id, revision_id: evalCase.latest_revision.id, prompt: draftPrompt.trim(), base_sha: baseSha.trim() || null, ...setupUpdate, ...scorerUpdate, path_policy: { ...evalCase.latest_revision.path_policy, base_expectation: baseExpectation }, ...verifierUpdate }))
      setHeldOutPath(''); setHeldOutContent(''); setClearHeldOut(false); setError(null)
    }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not save the draft.') }
    finally { setLoading(false) }
  }
  const caseAction = async (evalCase: EvalCase, action: 'validate' | 'publish') => {
    if (!evalCase.latest_revision) return
    setLoading(true)
    try { replaceCase(await rpcClient.request(`eval.case.${action}`, { case_id: evalCase.id, revision_id: evalCase.latest_revision.id })); setError(null) }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : `Could not ${action} the case.`) }
    finally { setLoading(false) }
  }
  const reviseCase = async (evalCase: EvalCase) => {
    if (!evalCase.latest_revision) return
    setLoading(true)
    try {
      const updated = await rpcClient.request('eval.case.revise', { case_id: evalCase.id, revision_id: evalCase.latest_revision.id })
      replaceCase(updated); editCase(updated); setError(null)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not create a draft revision.') }
    finally { setLoading(false) }
  }
  const publishedCases = cases.filter((item) => item.latest_revision?.status === 'published')
  const toggleSuiteCase = (revisionId: number) => {
    setSelectedSuiteCaseIds((current) => current.includes(revisionId) ? current.filter((id) => id !== revisionId) : [...current, revisionId])
  }
  const moveSuiteCase = (revisionId: number, direction: -1 | 1) => {
    setSelectedSuiteCaseIds((current) => {
      const index = current.indexOf(revisionId)
      const target = index + direction
      if (index < 0 || target < 0 || target >= current.length) return current
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }
  const createSuite = async () => {
    if (!newSuiteName.trim()) return
    setLoading(true)
    try {
      let suite = await rpcClient.request('eval.suite.create', { name: newSuiteName.trim() })
      const revisionIds = selectedSuiteCaseIds.length
        ? selectedSuiteCaseIds
        : publishedCases.map((item) => item.latest_revision!.id)
      if (revisionIds.length) suite = await rpcClient.request('eval.suite.update_draft', { suite_id: suite.id, version_id: suite.latest_version.id, case_revision_ids: revisionIds })
      setSuites((current) => [suite, ...current]); setNewSuiteName(''); setSelectedSuiteCaseIds([]); setError(null)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not create the suite.') }
    finally { setLoading(false) }
  }
  const freezeSuite = async (suite: EvalSuite) => {
    setLoading(true)
    try { const frozen = await rpcClient.request('eval.suite.freeze', { suite_id: suite.id, version_id: suite.latest_version.id }); setSuites((current) => current.map((item) => item.id === frozen.id ? frozen : item)); setError(null) }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not freeze the suite.') }
    finally { setLoading(false) }
  }
  const captureConfig = async () => {
    if (!newConfigName.trim()) return
    setLoading(true)
    try {
      const config = await rpcClient.request('eval.config.capture', {
        name: newConfigName.trim(),
        workspace_id: configCaptureWorkspace || undefined,
        provider: configProvider,
        model: configModel.trim() || null,
        reasoning_effort: reasoningEffort,
        instruction_preamble: configPreamble,
        sandbox_policy: {
          mode: configSandbox,
          network: configAllowNetwork,
          ...(configAllowNetwork ? { allow_non_hermetic: true } : {}),
          ...(configPinInstructions ? { pin_instructions: true } : {}),
        },
      })
      setConfigs((current) => [config, ...current]); setNewConfigName(''); setConfigModel(''); setConfigPreamble(''); setError(null)
    }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not capture the configuration.') }
    finally { setLoading(false) }
  }
  const experimentPlan = () => ({
    name: experimentName.trim(),
    suite_version_id: suiteVersionId,
    config_snapshot_ids: selectedConfigIds,
    samples_per_case: samples,
    concurrency,
    timeout_seconds: timeoutSeconds,
  })
  const toggleConfigSelection = (snapshotId: number) => {
    setPreflight(null)
    setSelectedConfigIds((current) => current.includes(snapshotId)
      ? current.filter((id) => id !== snapshotId)
      : current.length < 6 ? [...current, snapshotId] : current)
  }
  const reviewExperiment = async () => {
    setLoading(true)
    try { setPreflight(await rpcClient.request('eval.experiment.preflight', experimentPlan())); setError(null) }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not run experiment preflight.') }
    finally { setLoading(false) }
  }
  const createExperiment = async () => {
    setLoading(true)
    try { const created = await rpcClient.request('eval.experiment.create', experimentPlan()); setExperiments((current) => [created, ...current]); setPreflight(null); setExperimentName(''); setError(null) }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not create the experiment.') }
    finally { setLoading(false) }
  }
  const deleteCase = async (evalCase: EvalCase) => {
    if (demo || loading) return
    setLoading(true)
    try {
      await rpcClient.request('eval.case.delete', { case_id: evalCase.id })
      setCases((current) => current.filter((item) => item.id !== evalCase.id))
      if (editingCaseId === evalCase.id) setEditingCaseId(null)
      setError(null)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not delete the task.') }
    finally { setLoading(false) }
  }
  const deleteSuite = async (suite: EvalSuite) => {
    if (demo || loading) return
    setLoading(true)
    try {
      await rpcClient.request('eval.suite.delete', { suite_id: suite.id })
      setSuites((current) => current.filter((item) => item.id !== suite.id))
      setError(null)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not delete the suite.') }
    finally { setLoading(false) }
  }
  const deleteConfig = async (config: EvalConfig) => {
    if (demo || loading) return
    setLoading(true)
    try {
      await rpcClient.request('eval.config.delete', { config_id: config.id })
      setConfigs((current) => current.filter((item) => item.id !== config.id))
      setSelectedConfigIds((current) => current.filter((id) => id !== config.snapshot.id))
      setError(null)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not delete the configuration.') }
    finally { setLoading(false) }
  }
  const deleteExperiment = async (experiment: EvalExperiment) => {
    if (demo || loading || experiment.status === 'running') return
    setLoading(true)
    try {
      await rpcClient.request('eval.experiment.delete', { experiment_id: experiment.id })
      setExperiments((current) => current.filter((item) => item.id !== experiment.id))
      if (selectedExperiment?.id === experiment.id) setSelectedExperiment(null)
      setError(null)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not delete the evaluation.') }
    finally { setLoading(false) }
  }
  const experimentAction = async (experiment: EvalExperiment, action: 'start' | 'cancel' | 'resume') => {
    setLoading(true)
    try {
      await rpcClient.request(`eval.experiment.${action}`, { experiment_id: experiment.id })
      setExperiments(await rpcClient.request('eval.experiment.list'))
      setError(null)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : `Could not ${action} the experiment.`) }
    finally { setLoading(false) }
  }
  const openExperiment = async (experiment: EvalExperiment) => {
    setLoading(true)
    try { setSelectedExperiment(await rpcClient.request('eval.experiment.get', { experiment_id: experiment.id })); setError(null) }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not load experiment results.') }
    finally { setLoading(false) }
  }
  const openAttempt = async (attemptId: number) => {
    setLoading(true)
    setScorerOutput(null)
    setScorerOutputError(null)
    try { const [detail, steps, events] = await Promise.all([rpcClient.request('eval.attempt.get', { attempt_id: attemptId }), rpcClient.request('eval.attempt.steps', { attempt_id: attemptId }), rpcClient.request('eval.attempt.events', { attempt_id: attemptId })]); setSelectedAttempt(detail); setAttemptSteps(steps); setAttemptEvents(events); setError(null) }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not load attempt evidence.') }
    finally { setLoading(false) }
  }
  const retryAttempt = async (attempt: EvalAttemptDetail) => {
    setLoading(true)
    try {
      await rpcClient.request('eval.attempt.retry', { attempt_id: attempt.id })
      setSelectedAttempt(null)
      setExperiments(await rpcClient.request('eval.experiment.list'))
      setError(null)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not retry the attempt.') }
    finally { setLoading(false) }
  }
  const openScorerOutput = async (attemptId: number, artifactId: number) => {
    setScorerOutputLoading(true)
    setScorerOutputError(null)
    try {
      setScorerOutput(await rpcClient.request('eval.attempt.artifact', { attempt_id: attemptId, artifact_id: artifactId }))
    } catch (requestError) { setScorerOutputError({ artifactId, message: requestError instanceof Error ? requestError.message : 'Could not read scorer output.' }) }
    finally { setScorerOutputLoading(false) }
  }
  const loadMoreScorerOutput = async () => {
    if (!scorerOutput || !scorerOutput.has_more || scorerOutputLoading) return
    setScorerOutputLoading(true)
    try {
      const next = await rpcClient.request('eval.attempt.artifact', { attempt_id: scorerOutput.attempt_id, artifact_id: scorerOutput.artifact_id, offset: scorerOutput.next_offset })
      setScorerOutput((current) => current?.artifact_id === next.artifact_id ? { ...next, stdout: current.stdout + next.stdout, stderr: current.stderr + next.stderr } : current)
    } catch (requestError) { setScorerOutputError({ artifactId: scorerOutput.artifact_id, message: requestError instanceof Error ? requestError.message : 'Could not load more output.' }) }
    finally { setScorerOutputLoading(false) }
  }

  return <div className="evals-layout">
    <aside className="evals-sidebar">
      {!demo && (
        <button type="button" className="primary-action evals-sidebar-cta" onClick={() => { setSelectedExperiment(null); setSection('guided') }}>
          <Plus size={15} /> New evaluation
        </button>
      )}
      <nav aria-label="Evals navigation">
        <div className="evals-nav-group">
          <span className="evals-nav-label">Run</span>
          <button className={section === 'experiments' ? 'selected' : ''} onClick={() => setSection('experiments')}>
            <span><Beaker size={15} /> Evaluations</span>
            <span className="evals-nav-count">{experiments.length}</span>
          </button>
        </div>
        <div className="evals-nav-group" style={{ marginTop: 12 }}>
          <span className="evals-nav-label">Library</span>
          <button className={section === 'cases' ? 'selected' : ''} onClick={() => setSection('cases')}>
            <span><FlaskConical size={15} /> Tasks</span>
            <span className="evals-nav-count">{cases.length}</span>
          </button>
          <button className={section === 'suites' ? 'selected' : ''} onClick={() => setSection('suites')}>
            <span><Layers3 size={15} /> Suites</span>
            <span className="evals-nav-count">{suites.length}</span>
          </button>
          <button className={section === 'configurations' ? 'selected' : ''} onClick={() => setSection('configurations')}>
            <span><Settings2 size={15} /> Configurations</span>
            <span className="evals-nav-count">{configs.length}</span>
          </button>
        </div>
      </nav>
      <div className="evals-sidebar-footer">
        {!demo && (
          <button type="button" className="secondary-action" disabled={!live || showRepositoryImport} onClick={() => setShowRepositoryImport(true)}>
            <FolderGit2 size={14} /> Add repository
          </button>
        )}
        <p>{workspaces.length} local {workspaces.length === 1 ? 'repository' : 'repositories'} · disposable Git worktrees</p>
      </div>
    </aside>

    <section className="evals-main">
      {showRepositoryImport && !demo && <EvalRepositoryImport live={live} onClose={() => setShowRepositoryImport(false)} onAdded={(workspace) => {
        onWorkspaceAdded(workspace); setImportedWorkspace(workspace); setShowRepositoryImport(false)
        setGuideVersion((current) => current + 1); setSection('guided')
      }} />}

      {demo && <p className="evals-demo-notice">Recorded Zod + Hono comparison · 8 real attempts · read-only replay. Four cases demonstrate the workflow, not a model ranking.</p>}
      {!demo && <div hidden={section !== 'guided'}><EvalGuide key={guideVersion}
        live={live} workspaces={workspaces} cases={cases} suites={suites} defaultProvider={defaultProvider} preferredWorkspaceId={importedWorkspace?.id}
        onCase={(value) => setCases((current) => [value, ...current.filter((item) => item.id !== value.id)])}
        onSuite={(value) => setSuites((current) => [value, ...current.filter((item) => item.id !== value.id)])}
        onConfig={(value) => setConfigs((current) => [value, ...current.filter((item) => item.id !== value.id)])}
        onExperiment={(value) => {
          setExperiments((current) => [value, ...current.filter((item) => item.id !== value.id)])
          if (value.status !== 'ready') { setSection('experiments'); setSelectedExperiment(value); setGuideVersion((current) => current + 1) }
        }}
      /></div>}
      {section === 'experiments' && (selectedExperiment ? <>
        <button type="button" className="eval-breadcrumb" onClick={() => setSelectedExperiment(null)}>
          <ArrowLeft size={14} /> Back to Evaluations
        </button>
        <EvalResultsView key={selectedExperiment.id} experiment={selectedExperiment} onClose={() => setSelectedExperiment(null)} onAttempt={(id) => void openAttempt(id)} />
      </> : <>
        <div className="evals-page-header">
          <div><span className="eyebrow">Evals lab</span><h1>Evaluations</h1><p>Compare coding agents, models, and settings on frozen tasks.</p></div>
          {!demo && <div className="evals-page-actions">
            <button type="button" className="secondary-action" onClick={() => setShowAdvancedDrawer(true)}><SlidersHorizontal size={14} /> Advanced run</button>
            <button type="button" className="primary-action" onClick={() => setSection('guided')}><Plus size={14} /> New evaluation</button>
          </div>}
        </div>
        {error && <div className="evals-error">{error}</div>}
        <div className="eval-catalog-toolbar"><input aria-label="Search evaluations" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Search evaluations…" /><select aria-label="Filter by status" value={experimentStatusFilter} onChange={(event) => setExperimentStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="running">Running</option><option value="completed">Completed</option><option value="ready">Ready</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select></div>
        <div className="eval-object-list">{experiments.filter((experiment) => (!catalogSearch.trim() || experiment.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())) && (experimentStatusFilter === 'all' || experiment.status === experimentStatusFilter)).map((experiment) => {
          const completedCount = (experiment.attempt_status_counts.completed ?? 0) + (experiment.attempt_status_counts.cancelled ?? 0)
          const pct = experiment.attempt_count ? Math.min(100, Math.round((completedCount / experiment.attempt_count) * 100)) : 0
          return <article className="eval-object-card" key={experiment.id}><div><span className={`case-status ${experiment.status === 'completed' ? 'published' : ''}`}>{experiment.status}</span><h2>{experiment.name}</h2><p>{experiment.attempt_count} attempts · {experiment.attempt_status_counts.completed ?? 0} completed · {experiment.attempt_status_counts.running ?? 0} running · {experiment.attempt_status_counts.queued ?? 0} queued ({pct}%)</p><div className="eval-progress-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div></div><div className="experiment-actions">{experiment.status === 'ready' && <button className="primary-action" disabled={loading} onClick={() => void experimentAction(experiment, 'start')}>Start</button>}{experiment.status === 'running' && <button className="secondary-action" disabled={loading} onClick={() => void experimentAction(experiment, 'cancel')}>Cancel</button>}{experiment.status === 'failed' && (experiment.attempt_status_counts.interrupted ?? 0) > 0 && <button className="primary-action" disabled={loading} onClick={() => void experimentAction(experiment, 'resume')}>Resume</button>}{experiment.status !== 'ready' && <button className="secondary-action" disabled={loading} onClick={() => void openExperiment(experiment)}>Open results</button>}{!demo && experiment.status !== 'running' && <button className="danger-action" aria-label={`Delete ${experiment.name}`} disabled={loading} onClick={() => void deleteExperiment(experiment)}><Trash2 size={14} /></button>}</div></article>
        })}</div>
        {!experiments.length && <div className="evals-empty-state compact"><Beaker size={26} /><h2>No evaluations yet</h2><p>Select New evaluation to add a task and compare coding agents or reasoning levels.</p></div>}
      </>)}

      {showAdvancedDrawer && !demo && (
        <SlideOverDrawer
          eyebrow="Advanced launch"
          title="Configure evaluation run"
          subtitle="Select a frozen suite and 1–6 configuration snapshots."
          onClose={() => setShowAdvancedDrawer(false)}
          footer={preflight ? (
            <button className="primary-action" disabled={loading || !!preflight.invalid_case_revision_ids.length} onClick={() => { void createExperiment().then(() => setShowAdvancedDrawer(false)) }}>Create {preflight.attempt_count} attempts</button>
          ) : (
            <button className="primary-action" disabled={loading || !live || !suiteVersionId || !selectedConfigIds.length || !Number.isInteger(samples) || samples < 1 || samples > 10 || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4 || !Number.isInteger(timeoutSeconds) || timeoutSeconds < 30 || timeoutSeconds > 7200} onClick={() => void reviewExperiment()}>Review preflight</button>
          )}
        >
          <div className="experiment-fields">
            <label>Experiment name<input value={experimentName} onChange={(event) => { setExperimentName(event.target.value); setPreflight(null) }} placeholder="Optional name" /></label>
            <label>Frozen suite<select value={suiteVersionId} onChange={(event) => { setSuiteVersionId(Number(event.target.value)); setPreflight(null) }}><option value={0}>Select frozen suite</option>{suites.filter((suite) => suite.latest_version.status === 'frozen').map((suite) => <option key={suite.latest_version.id} value={suite.latest_version.id}>{suite.name} v{suite.latest_version.version}</option>)}</select></label>
            <label>Samples<input type="number" min={1} max={10} value={samples} onChange={(event) => { setSamples(Number(event.target.value)); setPreflight(null) }} /></label>
            <label>Concurrency<input type="number" min={1} max={4} value={concurrency} onChange={(event) => { setConcurrency(Number(event.target.value)); setPreflight(null) }} /></label>
            <label>Timeout (s)<input type="number" min={30} max={7200} value={timeoutSeconds} onChange={(event) => { setTimeoutSeconds(Number(event.target.value)); setPreflight(null) }} /></label>
          </div>
          <div className="eval-guide-task-list">
            <p className="eval-guide-note">Select 1–6 configurations ({selectedConfigIds.length} selected):</p>
            {configs.map((config) => <label key={config.snapshot.id}><input type="checkbox" checked={selectedConfigIds.includes(config.snapshot.id)} disabled={!selectedConfigIds.includes(config.snapshot.id) && selectedConfigIds.length >= 6} onChange={() => toggleConfigSelection(config.snapshot.id)} />{config.name} · {config.snapshot.provider ?? 'codex'} · {config.snapshot.reasoning_effort ?? 'default'}</label>)}
          </div>
          {preflight && (
            <div className="preflight-card">
              <div><span className="eyebrow">Preflight</span><strong>{preflight.attempt_count} attempts</strong><p>{preflight.case_count} cases × {preflight.config_count} configurations × {preflight.samples_per_case} samples</p></div>
              <dl><div><dt>Isolation</dt><dd>{preflight.isolation}</dd></div><div><dt>Network</dt><dd>{preflight.network_enabled ? 'Enabled (non-hermetic)' : 'Disabled'}</dd></div><div><dt>Differences</dt><dd>{preflight.configuration_differences.join(', ') || 'Single configuration'}</dd></div></dl>
              {preflight.warnings.map((warning) => <p className="preflight-warning" key={warning}>{warning}</p>)}
            </div>
          )}
        </SlideOverDrawer>
      )}

      {section === 'cases' && <>
        <div className="evals-page-header"><div><span className="eyebrow">Reusable tasks</span><h1>Tasks</h1><p>Draft tasks become immutable once validated and published.</p></div><button className="primary-action" disabled={demo || !live || !workspaces.length} onClick={() => setShowCreate(true)}><Plus size={14} /> New task</button></div>
        {error && <div className="evals-error">{error}</div>}
        {showCreate && (
          <SlideOverDrawer
            eyebrow="Draft task"
            title="Create new task"
            subtitle="Pick a workspace and define what the agent should accomplish."
            onClose={() => setShowCreate(false)}
            footer={<>
              <button className="secondary-action" onClick={() => setShowCreate(false)}>Cancel</button>
              <button className="primary-action" disabled={loading || !title.trim() || !prompt.trim() || !selectedWorkspaceId} onClick={() => void createCase()}>{loading ? 'Creating…' : 'Create draft'}</button>
            </>}
          >
            <div className="drawer-section-grid">
              <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Fix parser regression" autoFocus /></label>
              <label>Workspace<select value={selectedWorkspaceId} onChange={(event) => setWorkspaceId(Number(event.target.value))}>{workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select></label>
              <label>Prompt<textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Describe exactly what the coding agent should accomplish…" rows={6} /></label>
            </div>
          </SlideOverDrawer>
        )}
        {!showCreate && cases.length === 0 && <div className="evals-empty-state compact"><FlaskConical size={24} /><h2>No tasks yet</h2><p>Create a draft with a workspace and task prompt. Validation and deterministic scorers come before publishing.</p></div>}
        <div className="eval-catalog-toolbar"><input aria-label="Search tasks" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Search tasks by title or prompt…" /></div>
        <div className="case-list">{cases.filter((evalCase) => !catalogSearch.trim() || evalCase.title.toLowerCase().includes(catalogSearch.trim().toLowerCase()) || (evalCase.latest_revision?.prompt.toLowerCase().includes(catalogSearch.trim().toLowerCase()) ?? false)).map((evalCase) => !evalCase.latest_revision ? <article className="eval-object-card" key={evalCase.id}><h2>{evalCase.title}</h2><p>No case revision is available.</p></article> : <article className="case-card" key={evalCase.id}><div className="case-card-summary"><div><span className={`case-status ${evalCase.latest_revision.status}`}>{evalCase.latest_revision.status}</span><h2>{evalCase.title}</h2><p>{evalCase.latest_revision.prompt}</p></div><dl><div><dt>Workspace</dt><dd>{workspaces.find((workspace) => workspace.id === evalCase.latest_revision?.workspace_id)?.name ?? `#${evalCase.latest_revision.workspace_id}`}</dd></div><div><dt>Validation</dt><dd>{evalCase.latest_revision.validation_status.replace('_', ' ')}</dd></div><div><dt>Revision</dt><dd>v{evalCase.latest_revision.revision}</dd></div></dl><div className="experiment-actions">{evalCase.latest_revision.status === 'draft' && <button className="secondary-action" onClick={() => editCase(evalCase)}>Configure</button>}{evalCase.latest_revision.status === 'published' && <button className="secondary-action" disabled={demo || loading} onClick={() => void reviseCase(evalCase)}>New draft</button>}{!demo && <button className="danger-action" aria-label={`Delete ${evalCase.title}`} disabled={loading} onClick={() => void deleteCase(evalCase)}><Trash2 size={14} /></button>}</div></div></article>)}</div>
        {editingCaseId != null && (() => {
          const evalCase = cases.find((item) => item.id === editingCaseId)
          if (!evalCase?.latest_revision) return null
          return (
            <SlideOverDrawer
              eyebrow={`Draft v${evalCase.latest_revision.revision} · ${evalCase.latest_revision.validation_status.replace('_', ' ')}`}
              title={evalCase.title}
              subtitle="Save draft changes, validate against the base commit, then publish."
              onClose={() => setEditingCaseId(null)}
              footer={<>
                <button className="secondary-action" disabled={demo || loading} onClick={() => void saveDraft(evalCase)}>Save</button>
                <button className="secondary-action" disabled={loading || !evalCase.latest_revision.scorer_spec.length} onClick={() => void caseAction(evalCase, 'validate')}>Validate</button>
                <button className="primary-action" disabled={loading || evalCase.latest_revision.validation_status !== 'valid'} onClick={() => void caseAction(evalCase, 'publish')}>Publish</button>
              </>}
            >
              {Array.isArray(evalCase.latest_revision.validation_details.problems) && evalCase.latest_revision.validation_details.problems.length > 0 && (
                <div className="evals-error">{(evalCase.latest_revision.validation_details.problems as string[]).join(' · ')}</div>
              )}
              <details className="drawer-section" open>
                <summary>1. Core task &amp; verifier</summary>
                <div className="drawer-section-grid">
                  <label>Task prompt<textarea value={draftPrompt} onChange={(event) => setDraftPrompt(event.target.value)} rows={4} /></label>
                  <label>Base commit SHA<input value={baseSha} onChange={(event) => setBaseSha(event.target.value)} placeholder="Full 40-character commit SHA" /></label>
                  <label>Verifier command<input value={verifierCommand} onChange={(event) => setVerifierCommand(event.target.value)} placeholder="pytest -q" /></label>
                  <label>Base-state expectation<select value={baseExpectation} onChange={(event) => setBaseExpectation(event.target.value)}><option value="required_scorer_fails">At least one required scorer fails</option><option value="required_scorer_passes">All required scorers pass</option><option value="none">No base result requirement</option></select></label>
                </div>
              </details>
              <details className="drawer-section">
                <summary>2. Setup, diff constraints &amp; file assertions</summary>
                <div className="drawer-section-grid">
                  <label>Setup command (optional)<input value={setupCommand} onChange={(event) => setSetupCommand(event.target.value)} placeholder="e.g. npm ci" /></label>
                  <label>Allowed diff paths (globs)<input value={allowedDiffPaths} onChange={(event) => setAllowedDiffPaths(event.target.value)} placeholder="src/**, lib/**" /></label>
                  <label>Forbidden diff paths (globs)<input value={forbiddenDiffPaths} onChange={(event) => setForbiddenDiffPaths(event.target.value)} placeholder="tests/**, package.json" /></label>
                  <label>Required diff paths (globs)<input value={requiredDiffPaths} onChange={(event) => setRequiredDiffPaths(event.target.value)} placeholder="src/parser.py" /></label>
                  <label>File assertion path<input value={fileAssertionPath} onChange={(event) => setFileAssertionPath(event.target.value)} placeholder="src/output.json" /></label>
                  <label>File assertion kind<select value={fileAssertionKind} onChange={(event) => setFileAssertionKind(event.target.value as 'exists' | 'absent' | 'contains' | 'regex' | 'json_value')}><option value="exists">Exists</option><option value="absent">Absent</option><option value="contains">Contains text</option><option value="regex">Matches regex</option><option value="json_value">JSON value equals</option></select></label>
                  {fileAssertionKind === 'json_value' && <label>JSON path<input value={fileAssertionJsonPath} onChange={(event) => setFileAssertionJsonPath(event.target.value)} placeholder="result.count" /></label>}
                  {!['exists', 'absent'].includes(fileAssertionKind) && <label>Expected value<input value={fileAssertionExpected} onChange={(event) => setFileAssertionExpected(event.target.value)} placeholder="Expected substring, regex, or JSON value" /></label>}
                </div>
              </details>
              <details className="drawer-section">
                <summary>3. Held-out verifier &amp; rubric judge</summary>
                <div className="drawer-section-grid">
                  <label>Held-out verifier path<input value={heldOutPath} onChange={(event) => { setHeldOutPath(event.target.value); setClearHeldOut(false) }} placeholder="tests/hidden_verifier.py" /></label>
                  <label>Held-out verifier file content<textarea value={heldOutContent} onChange={(event) => setHeldOutContent(event.target.value)} rows={4} placeholder="Installed for validation and after the agent run" /></label>
                  {evalCase.latest_revision.verifier_artifact_id && <label className="held-out-clear"><input type="checkbox" checked={clearHeldOut} onChange={(event) => setClearHeldOut(event.target.checked)} /> Remove existing held-out bundle</label>}
                  <label>Rubric judge command (optional)<input value={judgeCommand} onChange={(event) => setJudgeCommand(event.target.value)} placeholder="python scripts/judge.py" /></label>
                  <label>Rubric judge prompt (optional)<textarea value={judgeRubric} onChange={(event) => setJudgeRubric(event.target.value)} rows={2} placeholder="Criteria passed to judge via EVAL_RUBRIC" /></label>
                </div>
              </details>
            </SlideOverDrawer>
          )
        })()}
      </>}

      {section === 'suites' && <>
        <div className="evals-page-header"><div><span className="eyebrow">Versioned collections</span><h1>Suites</h1><p>Choose, order, and freeze collections of published cases.</p></div>{!demo && <button className="primary-action" disabled={loading || !live} onClick={() => setShowSuiteDrawer(true)}><Plus size={14} /> New suite</button>}</div>
        {error && <div className="evals-error">{error}</div>}
        {showSuiteDrawer && !demo && (
          <SlideOverDrawer
            eyebrow="New suite"
            title="Create evaluation suite"
            subtitle="Pick and order published tasks for repeatable runs."
            onClose={() => setShowSuiteDrawer(false)}
            footer={<>
              <button className="secondary-action" onClick={() => setShowSuiteDrawer(false)}>Cancel</button>
              <button className="primary-action" disabled={loading || !newSuiteName.trim()} onClick={() => { void createSuite().then(() => setShowSuiteDrawer(false)) }}>Create suite</button>
            </>}
          >
            <div className="drawer-section-grid">
              <label>Suite name<input value={newSuiteName} onChange={(event) => setNewSuiteName(event.target.value)} placeholder="Regression suite" autoFocus /></label>
              {publishedCases.length > 0 && <div className="eval-guide-task-list"><p className="eval-guide-note">Select published tasks ({selectedSuiteCaseIds.length || publishedCases.length} selected; leave unchecked for all):</p>{publishedCases.map((item) => {
                const revId = item.latest_revision!.id
                const orderIndex = selectedSuiteCaseIds.indexOf(revId)
                return <div className="eval-suite-order-row" key={item.id}><label style={{ border: 'none', padding: 0, background: 'transparent' }}><input type="checkbox" checked={orderIndex >= 0} onChange={() => toggleSuiteCase(revId)} />{orderIndex >= 0 ? `${orderIndex + 1}. ` : ''}{item.title}</label>{orderIndex >= 0 && <div><button type="button" className="secondary-action" disabled={orderIndex === 0} onClick={() => moveSuiteCase(revId, -1)}>↑</button><button type="button" className="secondary-action" disabled={orderIndex === selectedSuiteCaseIds.length - 1} onClick={() => moveSuiteCase(revId, 1)}>↓</button></div>}</div>
              })}</div>}
            </div>
          </SlideOverDrawer>
        )}
        <div className="eval-catalog-toolbar"><input aria-label="Search suites" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Search suites…" /></div>
        <div className="eval-object-list">{suites.filter((suite) => !catalogSearch.trim() || suite.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())).map((suite) => <article className="eval-object-card" key={suite.id}><div><span className={`case-status ${suite.latest_version.status === 'frozen' ? 'published' : ''}`}>{suite.latest_version.status}</span><h2>{suite.name}</h2><p>{suite.latest_version.cases.length} published case{suite.latest_version.cases.length === 1 ? '' : 's'} · version {suite.latest_version.version}</p></div><div className="experiment-actions">{suite.latest_version.status === 'draft' && <button className="primary-action" disabled={loading || !suite.latest_version.cases.length} onClick={() => void freezeSuite(suite)}>Freeze version</button>}{!demo && <button className="danger-action" aria-label={`Delete ${suite.name}`} disabled={loading} onClick={() => void deleteSuite(suite)}><Trash2 size={14} /></button>}</div></article>)}</div>
        {!suites.length && <div className="evals-empty-state compact"><Layers3 size={24} /><h2>No suites yet</h2><p>Publish tasks first, then create a frozen collection for repeatable experiments.</p></div>}
      </>}

      {section === 'configurations' && <>
        <div className="evals-page-header">
          <div><span className="eyebrow">Controlled inputs</span><h1>Configurations</h1><p>Capture immutable, hashed coding-agent setups.</p></div>
          <div className="evals-page-actions">
            {configs.length >= 2 && <button type="button" className="secondary-action" onClick={() => setShowConfigDiff((current) => !current)}>{showConfigDiff ? 'Hide diff' : 'Compare snapshots'}</button>}
            {!demo && <button type="button" className="primary-action" disabled={loading || !live} onClick={() => setShowConfigDrawer(true)}><Plus size={14} /> New configuration</button>}
          </div>
        </div>
        {error && <div className="evals-error">{error}</div>}
        {showConfigDrawer && !demo && (
          <SlideOverDrawer
            eyebrow="New snapshot"
            title="Capture configuration"
            subtitle="Freeze provider, model, reasoning effort, instructions, and sandbox settings."
            onClose={() => setShowConfigDrawer(false)}
            footer={<>
              <button className="secondary-action" onClick={() => setShowConfigDrawer(false)}>Cancel</button>
              <button className="primary-action" disabled={loading || !newConfigName.trim()} onClick={() => { void captureConfig().then(() => setShowConfigDrawer(false)) }}>Capture snapshot</button>
            </>}
          >
            <div className="drawer-section-grid">
              <label>Configuration name<input value={newConfigName} onChange={(event) => setNewConfigName(event.target.value)} placeholder="e.g. Antigravity High" autoFocus /></label>
              <label>Coding agent provider<select aria-label="Coding agent provider" value={configProvider} onChange={(event) => setConfigProvider(event.target.value as 'codex' | 'antigravity')}><option value="codex">Codex</option><option value="antigravity">Antigravity</option></select></label>
              <label>Model override (optional)<input value={configModel} onChange={(event) => setConfigModel(event.target.value)} placeholder="Leave blank for CLI default" /></label>
              <label>Reasoning effort<select value={reasoningEffort} onChange={(event) => setReasoningEffort(event.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="xhigh">Extra-high</option></select></label>
              <label>Sandbox mode<select aria-label="Sandbox policy" value={configSandbox} onChange={(event) => setConfigSandbox(event.target.value)}><option value="workspace-write">Workspace write</option><option value="read-only">Read only</option></select></label>
              <label>Instruction capture workspace<select aria-label="Instruction capture workspace" value={configCaptureWorkspace} onChange={(event) => setConfigCaptureWorkspace(Number(event.target.value))}><option value={0}>No workspace · skip file capture</option>{workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name} · capture instructions</option>)}</select></label>
              <div className="eval-config-toggles">
                <label><input type="checkbox" checked={configPinInstructions} onChange={(event) => setConfigPinInstructions(event.target.checked)} /> Pin captured instruction files</label>
                <label><input type="checkbox" checked={configAllowNetwork} onChange={(event) => setConfigAllowNetwork(event.target.checked)} /> Allow network (non-hermetic)</label>
              </div>
              <label>Instruction preamble<textarea className="config-preamble" aria-label="Instruction preamble" value={configPreamble} onChange={(event) => setConfigPreamble(event.target.value)} placeholder="Optional instruction preamble applied before every task (do not include secrets)" rows={4} /></label>
            </div>
          </SlideOverDrawer>
        )}
        {showConfigDiff && <EvalConfigDiff configs={configs} />}
        <div className="eval-catalog-toolbar"><input aria-label="Search configurations" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Search configurations…" /></div>
        <div className="eval-object-list">{configs.filter((config) => !catalogSearch.trim() || config.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())).map((config) => <article className="eval-object-card" key={config.id}><div><span className="case-status published">{config.snapshot.provider ?? 'codex'}</span><h2>{config.name}</h2><p>{config.snapshot.model ?? 'Default model'} · {config.snapshot.reasoning_effort ?? 'default'} reasoning · {config.snapshot.content_hash.slice(0, 10)}</p><p>CLI: {config.snapshot.cli_version ?? 'unavailable'}</p><details><summary>Captured instruction chain ({config.snapshot.instructions.filter((item) => item.kind === 'file').length} files)</summary>{config.snapshot.instructions.filter((item) => item.kind === 'file').map((item, index) => <div key={index}><p>{index + 1}. {String(item.path)} · observed{item.truncated ? ' · truncated' : ''}{item.redacted ? ' · redacted' : ''}</p><pre className="captured-instruction">{String(item.content ?? '')}</pre></div>)}</details><p>{String(config.snapshot.sandbox_policy.mode ?? 'workspace-write')} · {config.snapshot.sandbox_policy.network ? 'network enabled' : 'network disabled'}</p>{config.snapshot.instructions.filter((item) => item.kind === 'preamble').map((item, index) => <p key={index}>Preamble: {String(item.content)}</p>)}{config.snapshot.reproducibility_warnings?.map((warning) => <p className="config-warning" key={warning}>{warning}</p>)}</div>{!demo && <div className="experiment-actions"><button className="danger-action" aria-label={`Delete ${config.name}`} disabled={loading} onClick={() => void deleteConfig(config)}><Trash2 size={14} /></button></div>}</article>)}</div>
        {!configs.length && <div className="evals-empty-state compact"><Settings2 size={24} /><h2>No configurations yet</h2><p>Capture the controlled provider, model, reasoning, and sandbox inputs used by an experiment.</p></div>}
      </>}
    </section>
    {selectedAttempt && <div className="modal-backdrop attempt-backdrop" onClick={() => setSelectedAttempt(null)}>
      <section className="attempt-modal" onClick={(event) => event.stopPropagation()}>
        <div className="attempt-modal-header"><div><span className="eyebrow">Attempt evidence</span><h2>{selectedAttempt.case?.title ?? `Case revision #${selectedAttempt.case_revision_id}`}</h2><p>{selectedAttempt.configuration?.name ?? 'Configuration'} · sample {selectedAttempt.sample_index + 1}</p></div><div className="experiment-actions">{!demo && ['completed', 'cancelled', 'interrupted'].includes(selectedAttempt.status) && <button className="secondary-action" disabled={loading} onClick={() => void retryAttempt(selectedAttempt)}>Retry attempt</button>}<button className="icon-button" aria-label="Close attempt" onClick={() => setSelectedAttempt(null)}>×</button></div></div>
        <div className="attempt-overview"><span className={`attempt-outcome ${selectedAttempt.outcome}`}>{selectedAttempt.outcome ?? selectedAttempt.status}{selectedAttempt.status === 'running' ? ' · tailing live' : ''}</span><dl><div><dt>Agent</dt><dd>{selectedAttempt.durations_ms.agent == null ? '—' : `${selectedAttempt.durations_ms.agent} ms`}</dd></div><div><dt>Setup</dt><dd>{selectedAttempt.durations_ms.setup == null ? '—' : `${selectedAttempt.durations_ms.setup} ms`}</dd></div><div><dt>Scoring</dt><dd>{selectedAttempt.durations_ms.scoring == null ? '—' : `${selectedAttempt.durations_ms.scoring} ms`}</dd></div></dl></div>
        <div className="attempt-evidence">
          <h3>Scorer evidence</h3>
          {selectedAttempt.scores.map((score) => <article key={score.key}>
            <div><span className={`score-dot ${score.passed ? 'pass' : 'fail'}`} /><strong>{score.key}</strong><b>{score.passed == null ? 'unavailable' : score.passed ? 'pass' : 'fail'}</b></div>
            <p>{score.summary}</p>
            {Object.keys(score.evidence).length > 0 && <pre>{JSON.stringify(score.evidence, null, 2)}</pre>}
            {score.artifact_id != null && <button className="secondary-action scorer-output-action" disabled={scorerOutputLoading} onClick={() => void openScorerOutput(selectedAttempt.id, score.artifact_id!)}>View full output</button>}
            {score.artifact_id != null && scorerOutput?.artifact_id === score.artifact_id && <div className="scorer-full-output">
              <h4>Complete scorer output</h4>
              <strong>stdout</strong><pre>{scorerOutput.stdout || '(empty)'}</pre>
              <strong>stderr</strong><pre>{scorerOutput.stderr || '(empty)'}</pre>
              {scorerOutput.has_more && <button className="secondary-action" disabled={scorerOutputLoading} onClick={() => void loadMoreScorerOutput()}>Load more output</button>}
              <small>{Math.min(scorerOutput.next_offset, scorerOutput.total_length).toLocaleString()} of {scorerOutput.total_length.toLocaleString()} characters loaded</small>
            </div>}
            {score.artifact_id != null && scorerOutputError?.artifactId === score.artifact_id && <p className="evals-error">{scorerOutputError.message}</p>}
          </article>)}
          {!selectedAttempt.scores.length && <p>No scorer evidence was produced.</p>}
          <h3>Final diff and artifacts</h3>
          <div className="attempt-artifact-row"><p>{selectedAttempt.diff ? `${selectedAttempt.diff.file_count} changed file${selectedAttempt.diff.file_count === 1 ? '' : 's'}` : 'No final diff is available.'} · {selectedAttempt.artifacts.length} artifact{selectedAttempt.artifacts.length === 1 ? '' : 's'}</p>{selectedAttempt.diff && <button className="secondary-action" onClick={() => setEvalDiff(selectedAttempt.diff)}>Inspect full diff</button>}</div>
          {selectedAttempt.artifacts.map((artifact) => <div className="artifact-row" key={artifact.id}><span>{artifact.type}</span><code>{artifact.byte_size.toLocaleString()} bytes · {artifact.sha256.slice(0, 12)}</code></div>)}
          <EvalTraceView
            steps={attemptSteps}
            events={attemptEvents}
            stepQuery={attemptStepQuery}
            onStepQueryChange={setAttemptStepQuery}
            responseCopied={attemptResponseCopied}
            onCopyResponse={(text) => {
              void navigator.clipboard?.writeText(text).then(() => {
                setAttemptResponseCopied(true)
                window.setTimeout(() => setAttemptResponseCopied(false), 1500)
              }).catch(() => undefined)
            }}
          />
        </div>
      </section>
    </div>}
    {evalDiff && <RunDiffView diff={evalDiff} readOnly onClose={() => setEvalDiff(null)} onDecision={async () => undefined} />}
  </div>
}
