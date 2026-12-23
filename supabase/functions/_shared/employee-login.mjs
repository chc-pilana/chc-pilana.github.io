export function employeeNumber(value) {
  const digits = String(value ?? '').trim().replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966))
  if (!/^\d+$/.test(digits)) return null
  const number = Number(digits)
  return Number.isSafeInteger(number) && number > 0 ? number : null
}

export function employeeLogin(number) {
  return `employee-${number}@chc-pilana.invalid`
}

export function makeStaffPassword(fullName) {
  const prefixes = /^(dr\.?|mr\.?|mrs\.?|ms\.?|miss|shri|smt\.?)\s+/i
  const name = String(fullName || 'Staff').trim().replace(prefixes, '').split(/\s+/)[0] || 'Staff'
  const firstName = name.normalize('NFKD').replace(/[^A-Za-z]/g, '') || 'Staff'
  const digits = crypto.getRandomValues(new Uint32Array(1))[0] % 100000
  return `${firstName}@${String(digits).padStart(5, '0')}`
}
