import { createClient } from 'npm:@supabase/supabase-js@2.109.0'
import { employeeLogin, employeeNumber } from '../_shared/employee-login.mjs'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return json({ error: 'Use POST to set up a login.' }, 405)

  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return json({ error: 'Sign in to set up an employee login.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')!
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: auth, error: authError } = await service.auth.getUser(token)
  if (authError || !auth.user) return json({ error: 'Sign in again to set up an employee login.' }, 401)

  const { data: caller, error: callerError } = await service.from('employees').select('active,employee_number').eq('auth_user_id', auth.user.id).maybeSingle()
  if (callerError) return json({ error: 'Administrator access could not be checked.' }, 500)
  if (!caller?.active) return json({ error: 'Administrator access is required.' }, 403)
  const { data: administrator, error: adminError } = await service.from('attendance_admins').select('employee_number').eq('employee_number', caller.employee_number).maybeSingle()
  if (adminError) return json({ error: 'Administrator access could not be checked.' }, 500)
  if (!administrator) return json({ error: 'Administrator access is required.' }, 403)

  const fields = await request.json().catch(() => null)
  const serial = employeeNumber(fields?.employee_number)
  const password = typeof fields?.password === 'string' ? fields.password : ''
  const mode = fields?.mode ?? 'activate'

  if (!serial || !['activate', 'reset'].includes(mode) || password.length < 12 || new TextEncoder().encode(password).length > 72) {
    return json({ error: 'Enter an employee ID and a password of at least 12 characters and at most 72 bytes.' }, 400)
  }
  const { data: employee, error: employeeError } = await service.from('employees').select('active,auth_user_id').eq('employee_number', serial).maybeSingle()
  if (employeeError) return json({ error: 'The employee record could not be checked.' }, 500)
  if (!employee?.active) return json({ error: 'This employee is unavailable.' }, 404)
  if (mode === 'reset') {
    if (!employee.auth_user_id) return json({ error: 'This employee does not have a login to reset.' }, 409)
    const { data: targetAdmin, error: membershipError } = await service.from('attendance_admins').select('employee_number').eq('employee_number', serial).maybeSingle()
    if (membershipError) return json({ error: 'Administrator access could not be checked.' }, 500)
    if (targetAdmin) return json({ error: 'Use the project owner’s account recovery for administrator passwords.' }, 403)
    const { error } = await service.auth.admin.updateUserById(employee.auth_user_id, {
      password,
      app_metadata: { chc_employee_number: serial, must_change_password: true },
    })
    if (error?.code === 'weak_password') return json({ error: 'Choose a stronger initial password.' }, 400)
    if (error) return json({ error: 'The employee password could not be reset.' }, 500)
    return json({ employee_number: serial })
  }
  if (employee.auth_user_id) return json({ error: 'This employee already has a login.' }, 409)

  const { data, error } = await service.auth.admin.createUser({
    email: employeeLogin(serial),
    password,
    email_confirm: true,
    app_metadata: { chc_employee_number: serial, must_change_password: true },
  })
  if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return json({ error: 'This employee already has a login.' }, 409)
  if (error?.code === 'weak_password') return json({ error: 'Choose a stronger initial password.' }, 400)
  if (error || !data.user) return json({ error: 'The employee login could not be set up.' }, 500)
  const { data: linked, error: linkError } = await service.from('employees').select('auth_user_id').eq('employee_number', serial).single()
  if (linkError || linked?.auth_user_id !== data.user.id) return json({ error: 'The employee login could not be set up.' }, 500)
  return json({ employee_number: serial }, 201)
})
