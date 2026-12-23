import { createClient } from '@supabase/supabase-js'
import { prompt } from './prompt.mjs'
import { employeeLogin, employeeNumber } from '../supabase/functions/_shared/employee-login.mjs'

try {
  const url = process.env.SUPABASE_URL || (await prompt('Supabase project URL: ')).trim()
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) throw new Error('Enter an HTTPS Supabase project URL.')
  const secret = process.env.SUPABASE_SECRET_KEY || (await prompt('Paste the server-side Supabase API secret (hidden): ', { hidden: true })).trim()
  if (!secret || secret.startsWith('sbp_') || secret.startsWith('sb_publishable_')) throw new Error('Use the secret API key from Project Settings. The CLI access token and browser publishable key cannot create users.')

  const idFlag = process.argv.indexOf('--id')
  const serial = employeeNumber(idFlag === -1 ? await prompt('Employee ID: ') : process.argv[idFlag + 1])
  if (!serial) throw new Error('Enter a valid employee ID from the register.')
  const client = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: employee, error: lookupError } = await client.from('employees').select('active,auth_user_id,full_name').eq('employee_number', serial).maybeSingle()
  if (lookupError) throw lookupError
  if (!employee?.active) throw new Error('This employee is unavailable.')
  const reset = process.argv.includes('--reset')
  if (employee.auth_user_id && !reset) throw new Error('This employee already has a login.')
  if (!employee.auth_user_id && reset) throw new Error('This employee does not have a login to reset.')
  console.log(`${reset ? 'Resetting the password for' : 'Setting up'} employee ${serial} (${employee.full_name}).`)
  const password = await prompt('Initial password (hidden): ', { hidden: true })
  if (password.length < 12 || Buffer.byteLength(password) > 72) throw new Error('Choose at least 12 characters and at most 72 bytes.')
  const confirmation = await prompt('Confirm password (hidden): ', { hidden: true })
  if (password !== confirmation) throw new Error('The passwords did not match.')

  const { error } = reset ? await client.auth.admin.updateUserById(employee.auth_user_id, {
    password,
    app_metadata: { chc_employee_number: serial, must_change_password: true },
  }) : await client.auth.admin.createUser({
    email: employeeLogin(serial), password, email_confirm: true,
    app_metadata: { chc_employee_number: serial, must_change_password: true },
  })
  if (error) throw error
  console.log(`Employee ${serial} can now sign in.`)
} catch (error) {
  console.error(error.name === 'AbortError' ? 'Account creation cancelled.' : error.message)
  process.exitCode = 1
}
