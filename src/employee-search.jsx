import React from 'react'
import { Search } from 'lucide-react'
import { employeeNumber } from '../supabase/functions/_shared/employee-login.mjs'
import { hindiDesignation, hindiName } from './hindi-text'
import { useLanguage } from './language'

export function SearchBox({ value, change, label = 'Search employees' }) {
  const { t } = useLanguage()
  return <label className="search-box">
    <Search size={17} />
    <input type="search" aria-label={t(label)} placeholder={`${t(label)}…`} value={value} onChange={(event) => change(event.target.value)} />
  </label>
}

export function employeeFilter(search) {
  const query = search.trim().toLowerCase()
  if (!query) return () => true
  const number = employeeNumber(query.replace(/^#/, ''))
  if (number) return (person) => person.employee_number === number
  return (person) => {
    const fields = [person.full_name, person.department, hindiName(person.full_name), hindiDesignation(person.department)]
    return fields.some((field) => field.toLowerCase().includes(query))
  }
}
