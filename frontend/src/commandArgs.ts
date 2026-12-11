const UNSAFE_SHELL_OPERATORS = /[|;&<>`$]/

export function hasUnsafeShellSyntax(input: string): boolean {
  let quote: "'" | '"' | null = null
  for (let index = 0; index < input.length; index += 1) {
    const ch = input[index]
    if (quote === "'") {
      if (ch === "'") quote = null
      continue
    }
    if (quote === '"') {
      if (ch === '\\' && index + 1 < input.length) {
        index += 1
        continue
      }
      if (ch === '"') quote = null
      else if (ch === '`' || ch === '$') return true
      continue
    }
    if (ch === '\\' && index + 1 < input.length) {
      index += 1
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      continue
    }
    if (UNSAFE_SHELL_OPERATORS.test(ch)) return true
  }
  return false
}

export function parseCommandArgs(input: string): string[] {
  const trimmed = input.trim()
  if (!trimmed) return []
  if (hasUnsafeShellSyntax(trimmed)) {
    throw new Error('Use a test command with plain or quoted arguments. For shell pipelines or redirection, put the check in a script.')
  }
  const args: string[] = []
  let current = ''
  let inToken = false
  let quote: "'" | '"' | null = null
  for (let index = 0; index < trimmed.length; index += 1) {
    const ch = trimmed[index]
    if (quote === "'") {
      if (ch === "'") {
        quote = null
      } else {
        current += ch
      }
      continue
    }
    if (quote === '"') {
      if (ch === '\\' && index + 1 < trimmed.length) {
        const next = trimmed[index + 1]
        if (next === '"' || next === '\\') {
          current += next
          index += 1
          continue
        }
      }
      if (ch === '"') {
        quote = null
      } else {
        current += ch
      }
      continue
    }
    if (/\s/.test(ch)) {
      if (inToken) {
        args.push(current)
        current = ''
        inToken = false
      }
      continue
    }
    inToken = true
    if (ch === "'" || ch === '"') {
      quote = ch
      continue
    }
    if (ch === '\\' && index + 1 < trimmed.length) {
      current += trimmed[index + 1]
      index += 1
      continue
    }
    current += ch
  }
  if (quote !== null) {
    throw new Error('Test command has an unclosed quote.')
  }
  if (inToken) args.push(current)
  return args
}

export function formatCommandArgs(argv: readonly string[]): string {
  return argv
    .map((arg) => {
      if (arg === '') return '""'
      if (!/[\s"'\\]/.test(arg)) return arg
      return `"${arg.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
    })
    .join(' ')
}
