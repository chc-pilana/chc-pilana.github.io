import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
function value(selector, property) {
  const rule = css.split('}').map((block) => block.split('{')).find(([head]) => head.trim() === selector)
  assert.ok(rule, `Missing rule: ${selector}`)
  const declaration = rule[1].split(';').map((entry) => entry.trim()).find((entry) => entry.startsWith(`${property}:`))
  assert.ok(declaration, `Missing ${property} in ${selector}`)
  return declaration.slice(property.length + 1).trim()
}
function luminance(hex) {
  const digits = hex.slice(1)
  const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
  const rgb = [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16) / 255).map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722
}
function contrast(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + .05) / (low + .05)
}

const dark = ":root[data-theme='dark']"
const pairs = [
  ['Light banner text', value('.password-warning', 'color'), value('.password-warning', 'background'), 4.5],
  ['Light banner link', value('.password-warning .text-button', 'color'), value('.password-warning', 'background'), 4.5],
  ['Dark banner text', value("[data-theme='dark'] .password-warning", 'color'), value("[data-theme='dark'] .password-warning", 'background'), 4.5],
  ['Dark banner link', value("[data-theme='dark'] .password-warning .text-button", 'color'), value("[data-theme='dark'] .password-warning", 'background'), 4.5],
  ['Light secondary text', value(':root', '--muted'), '#fff', 4.5],
  ['Dark secondary text', value(dark, '--muted'), value(dark, '--surface'), 4.5],
  ['Primary action', value('.hero-active', 'color'), value('.hero-active', 'background'), 4.5],
  ['Light completed badge', value('.status-green', 'color'), value('.status-green', 'background'), 4.5],
  ['Light on-duty badge', value('.status-amber', 'color'), value('.status-amber', 'background'), 4.5],
  ['Light inactive badge', value('.status-neutral', 'color'), value('.status-neutral', 'background'), 4.5],
  ['Dark completed badge', value("[data-theme='dark'] :is(.teal, .status-green, .toast)", 'color'), value("[data-theme='dark'] :is(.teal, .status-green, .toast)", 'background'), 4.5],
  ['Dark on-duty badge', value("[data-theme='dark'] :is(.amber, .status-amber)", 'color'), value("[data-theme='dark'] :is(.amber, .status-amber)", 'background'), 4.5],
  ['Dark inactive badge', value(dark, '--subtle'), value(dark, '--raised'), 4.5],
  ['Light control border', value(':root', '--control-border'), '#fff', 3],
  ['Dark control border', value(dark, '--control-border'), value(dark, '--surface'), 3],
  ['Light focus outline', value(':root', '--focus'), '#fff', 3],
  ['Dark focus outline', value(dark, '--focus'), value(dark, '--surface'), 3],
]

for (const [name, foreground, background, minimum] of pairs) {
  test(`${name} meets ${minimum}:1 contrast`, () => {
    const ratio = contrast(foreground, background)
    assert.ok(ratio >= minimum, `${name}: ${ratio.toFixed(2)}:1`)
  })
}

if (process.env.REPORT_CONTRAST) {
  console.table(pairs.map(([name, foreground, background]) => ({ name, foreground, background, ratio: contrast(foreground, background).toFixed(2) })))
}
