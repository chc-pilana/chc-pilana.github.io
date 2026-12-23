import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { prompt } from './prompt.mjs'

const defaultRef = 'eyqsdvuotfrszmpijxsp'

try {
  const ref = (await prompt(`Supabase project reference [${defaultRef}]: `)).trim() || defaultRef
  if (!/^[a-z0-9]{20}$/.test(ref)) throw new Error('Enter the 20-character project reference from your Supabase dashboard.')
  const token = process.env.SUPABASE_ACCESS_TOKEN || (await prompt('Paste your Supabase access token (hidden): ', { hidden: true })).trim()
  if (!/^sbp_[a-zA-Z0-9_]+$/.test(token)) throw new Error('Enter a Supabase personal access token that begins with sbp_.')

  const windows = process.platform === 'win32'
  const command = windows ? process.env.ComSpec || 'cmd.exe' : 'npx'
  const args = windows ? ['/d', '/c', 'npx.cmd', '--no-install', 'supabase', 'link', '--project-ref', ref] : ['--no-install', 'supabase', 'link', '--project-ref', ref]
  const result = spawnSync(command, args, { cwd: resolve(import.meta.dirname, '..'), stdio: 'inherit', env: { ...process.env, SUPABASE_ACCESS_TOKEN: token } })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} catch (error) {
  console.error(error.name === 'AbortError' ? 'Supabase link cancelled.' : error.message)
  process.exitCode = 1
}
