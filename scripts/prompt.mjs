import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'

export async function prompt(label, { hidden = false } = {}) {
  const output = hidden ? new Writable({ write(_chunk, _encoding, callback) { callback() } }) : process.stdout
  if (hidden) {
    if (!process.stdin.isTTY) throw new Error('Use an interactive terminal to enter the secret.')
    process.stdout.write(label)
  }
  const terminal = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY })
  const abort = new AbortController()
  terminal.once('SIGINT', () => abort.abort())
  try {
    return await terminal.question(hidden ? '' : label, { signal: abort.signal })
  } finally {
    terminal.close()
    if (hidden) process.stdout.write('\n')
  }
}
