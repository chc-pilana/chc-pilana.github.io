import { spawnSync } from 'node:child_process'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { employeeLogin, employeeNumber, makeStaffPassword } from '../supabase/functions/_shared/employee-login.mjs'
import { prompt } from './prompt.mjs'

const project = 'eyqsdvuotfrszmpijxsp'
const archivePath = new URL('../.staff-onboarding.dpapi.json', import.meta.url)
const pendingArchivePath = new URL('../.staff-onboarding.dpapi.json.pending', import.meta.url)

function readArchive() {
  try {
    const archive = JSON.parse(readFileSync(archivePath, 'utf8'))
    if (archive.project !== project) throw new Error('The onboarding archive belongs to another project.')
    return archive
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return { project, credentials: {} }
  }
}

function dpapi(value, operation) {
  if (process.platform !== 'win32') throw new Error('This onboarding archive uses the original Windows account to protect passwords.')
  const commands = {
    encrypt: '$s = ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force; [Console]::Write((ConvertFrom-SecureString $s))',
    decrypt: '$s = ConvertTo-SecureString ([Console]::In.ReadToEnd()); $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }',
  }
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop'; ${commands[operation]}`], { input: value, encoding: 'utf8', windowsHide: true })
  if (result.error || result.status !== 0 || !result.stdout) throw new Error('Windows could not open the onboarding archive under this account.')
  return result.stdout
}

export function starterPassword(id) {
  const ciphertext = readArchive().credentials[id]
  if (!ciphertext) throw new Error(`No archived starter password for employee ${id}.`)
  return dpapi(ciphertext, 'decrypt')
}

async function serviceKey() {
  if (process.env.SUPABASE_SECRET_KEY) return process.env.SUPABASE_SECRET_KEY
  const token = process.env.SUPABASE_ACCESS_TOKEN || (await prompt('Paste the Supabase project access token (hidden): ', { hidden: true })).trim()
  const response = await fetch(`https://api.supabase.com/v1/projects/${project}/api-keys?reveal=true`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new Error(`Supabase could not supply a server key (${response.status}).`)
  const keys = await response.json()
  const key = keys.find((item) => item.type === 'secret' && item.api_key?.startsWith('sb_secret_')) || keys.find((item) => item.name === 'service_role')
  if (!key?.api_key) throw new Error('A server API key was not available for this project.')
  return key.api_key
}

async function provision() {
  const url = `https://${project}.supabase.co`
  const client = createClient(url, await serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.from('employees').select('employee_number,auth_user_id,full_name').eq('active', true).lte('employee_number', 18).order('employee_number')
  if (error) throw error
  if (data.length !== 18) throw new Error('The full set of 18 employee records must be present and active.')
  const archive = readArchive()
  const assigned = new Set(Object.values(archive.credentials).map((value) => dpapi(value, 'decrypt')))
  let created = 0
  for (const employee of data) {
    const id = employee.employee_number
    if (employee.auth_user_id) continue
    let password = archive.credentials[id] && dpapi(archive.credentials[id], 'decrypt')
    if (!password) {
      do { password = makeStaffPassword(employee.full_name) } while (assigned.has(password))
      assigned.add(password)
      archive.credentials[id] = dpapi(password, 'encrypt')
      writeFileSync(pendingArchivePath, `${JSON.stringify(archive, null, 2)}\n`, 'utf8')
      renameSync(pendingArchivePath, archivePath)
    }
    const { error: accountError } = await client.auth.admin.createUser({
      email: employeeLogin(id), password, email_confirm: true,
      app_metadata: { chc_employee_number: id, must_change_password: true },
    })
    if (accountError) throw new Error(`Supabase could not create employee ${id}'s login (${accountError.code || accountError.status || 'unknown error'}).`)
    created += 1
  }
  const { count, error: verificationError } = await client.from('employees').select('employee_number', { count: 'exact', head: true }).lte('employee_number', 18).not('auth_user_id', 'is', null)
  if (verificationError || count !== 18) throw new Error('Supabase did not link all 18 logins to the employee register.')
  console.log(`Created ${created} staff logins. ${data.length - created} were already set up.`)
}

async function simplify() {
  const url = `https://${project}.supabase.co`
  const client = createClient(url, await serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.from('employees').select('employee_number,auth_user_id,full_name').eq('active', true).lte('employee_number', 18).not('auth_user_id', 'is', null).order('employee_number')
  if (error) throw error
  if (!data.length) throw new Error('No linked staff accounts were found.')

  const archive = readArchive()
  const assigned = new Set()
  for (const employee of data) {
    let password
    do { password = makeStaffPassword(employee.full_name) } while (assigned.has(password))
    assigned.add(password)
    archive.credentials[employee.employee_number] = dpapi(password, 'encrypt')
  }
  writeFileSync(pendingArchivePath, `${JSON.stringify(archive, null, 2)}\n`, 'utf8')

  for (const employee of data) {
    const password = dpapi(archive.credentials[employee.employee_number], 'decrypt')
    const { error: resetError } = await client.auth.admin.updateUserById(employee.auth_user_id, {
      password,
      app_metadata: { chc_employee_number: employee.employee_number, must_change_password: true },
    })
    if (resetError) throw new Error(`Could not replace employee ${employee.employee_number}'s password (${resetError.message}).`)
  }
  renameSync(pendingArchivePath, archivePath)
  console.log(`Replaced starter passwords for ${data.length} staff accounts with simple name-based passwords.`)
}

async function markTemporary() {
  const url = `https://${project}.supabase.co`
  const client = createClient(url, await serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.from('employees').select('employee_number,auth_user_id').eq('active', true).lte('employee_number', 18).not('auth_user_id', 'is', null).order('employee_number')
  if (error) throw error
  for (const employee of data) {
    const { error: updateError } = await client.auth.admin.updateUserById(employee.auth_user_id, {
      app_metadata: { chc_employee_number: employee.employee_number, must_change_password: true },
    })
    if (updateError) throw new Error(`Could not mark employee ${employee.employee_number}'s password as temporary.`)
  }
  console.log(`Marked ${data.length} linked staff accounts to change their temporary password.`)
}

async function main() {
  const [action, input] = process.argv.slice(2)
  if (action === 'provision') { await provision(); return }
  if (action === 'simplify') { await simplify(); return }
  if (action === 'mark-temporary') { await markTemporary(); return }
  if (action !== 'password') throw new Error('Choose provision or password.')
  if (!process.stdout.isTTY) throw new Error('Open the starter passwords in an interactive terminal.')
  if (input === '--all') {
    const ids = Object.keys(readArchive().credentials).sort((a, b) => Number(a) - Number(b))
    if (!ids.length) throw new Error('No starter passwords are available in this archive.')
    console.table(ids.map((id) => ({ 'Employee ID': id, 'Starter password': starterPassword(id) })))
    return
  }
  const id = employeeNumber(input || await prompt('Employee ID: '))
  if (!id) throw new Error('Enter a valid employee ID.')
  console.log(`Employee ${id} starter password: ${starterPassword(id)}`)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { await main() }
  catch (error) { console.error(error.message); process.exitCode = 1 }
}
