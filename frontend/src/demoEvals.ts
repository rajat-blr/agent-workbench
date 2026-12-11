import recording from './data/portfolioBenchmark.json' with { type: 'json' }
import { recordedEvalRequest } from './recordedEvals.ts'
import type { PortfolioRecording } from './recordedEvals.ts'

export const portfolioRecording: PortfolioRecording = {
  ...(recording as unknown as PortfolioRecording),
  configs: (recording as unknown as PortfolioRecording).configs.map((config) => ({
    ...config,
    snapshot: { ...config.snapshot, provider: config.snapshot.provider ?? 'codex' },
  })),
}

export function demoEvalRequest(method: string, params: Record<string, unknown>): unknown {
  return recordedEvalRequest(portfolioRecording, method, params)
}
