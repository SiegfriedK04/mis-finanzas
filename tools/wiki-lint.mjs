import { readFileSync, readdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { resolve, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('../', import.meta.url))
const panama = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Panama' })
const day = 86400000
const assignment = key => new RegExp(
  '\\b' + key + /\s*=\s*(?:"[^"]{12,}"|'[^']{12,}'|`[^`]{12,}`|[^\s"'`;,]{12,})/.source, 'i',
)
const secrets = [
  ['clave sk', /\bsk-[\w-]{12,}/],
  ['clave de Groq', /\bgsk_\w{12,}/],
  ['token de GitHub', /\bghp_\w{12,}/],
  ['clave de AWS', /\bAKIA[A-Z0-9]{12,}/],
  ['token de Slack', /\bxox[bp]-[\w-]{12,}/],
  ['clave privada', /\bBEGIN (?:[\w-]+ )*PRIVATE KEY\b/],
  ['contraseña', assignment('password')],
  ['token', assignment('token')],
  ['clave de API', assignment('api_key')],
]

function validDate(value) {
  return /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
}

function entries(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

// Solo recorremos las carpetas autorizadas. Los enlaces del texto nunca se abren.
function documents(root, errors) {
  const files = new Map()
  const dirs = new Set()
  function visit(folder) {
    for (const entry of entries(resolve(root, folder))) {
      const path = folder ? folder + '/' + entry.name : entry.name
      if (!folder && !['AGENTS.md', 'docs', 'memoria', 'planes'].includes(path)) continue
      if (folder === 'docs' && path !== 'docs/agentes') continue
      if (['data', '.env', '.secrets', '.git'].includes(entry.name.toLowerCase())) continue
      if (entry.isDirectory()) {
        dirs.add(path)
        visit(path)
      } else if (entry.isFile()) {
        const lines = readFileSync(resolve(root, path), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
        files.set(path, lines)
        lines.forEach((line, i) => {
          for (const [type, pattern] of secrets) {
            if (pattern.test(line)) errors.push({ file: path, line: i + 1, message: 'Posible secreto (' + type + ')' })
          }
        })
      }
    }
  }
  visit('')
  return { files, dirs }
}

function metadata(lines, plan, slug, error) {
  const end = lines.indexOf('---', 1)
  if (lines[0] !== '---' || end < 0) {
    error(1, 'Falta la cabecera YAML o su cierre')
    return {}
  }
  const values = Object.create(null)
  const numbers = Object.create(null)
  for (let i = 1; i < end; i++) {
    if (/^\s*(#|$)/.test(lines[i])) continue
    const match = /^([\w-]+):(?:\s+(.*))?$/.exec(lines[i])
    if (!match || match[1] in values) {
      error(i + 1, 'Campo YAML inválido o repetido')
      continue
    }
    const [, key, raw = ''] = match
    const quoted = /^(?:"(.*)"|'(.*)')\s*(?:#.*)?$/.exec(raw)
    if (!quoted && /^["']/.test(raw)) error(i + 1, 'Comillas sin cerrar')
    values[key] = (quoted ? quoted[1] ?? quoted[2] : raw.replace(/(?:^|\s)#.*$/, '')).trim()
    numbers[key] = i + 1
  }
  const fields = plan ? ['titulo', 'estado', 'responsable'] : ['name', 'description', 'type']
  for (const key of [...fields, 'actualizado']) {
    const value = values[key]
    if (!value || /^(null|~)$/i.test(value)) error(numbers[key] ?? 1, 'Falta el campo ' + key)
    else if (key === 'name' && (value !== slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)))
      error(numbers[key], 'name debe coincidir con el archivo y usar minúsculas, números y guiones')
    else if (key === 'type' && !['usuario', 'decision', 'proyecto', 'referencia'].includes(value))
      error(numbers[key], 'Tipo de nota inválido')
    else if (key === 'estado' && !['activo', 'pausado', 'hecho'].includes(value))
      error(numbers[key], 'Estado del plan inválido')
    else if (key === 'actualizado' && !validDate(value))
      error(numbers[key], 'Fecha inválida en actualizado (AAAA-MM-DD)')
  }
  return { ...values, dateLine: numbers.actualizado, start: end + 1 }
}

export function lint({ root = repo, today = panama.format(new Date()) } = {}) {
  if (!validDate(today)) throw new Error('Fecha inválida para --hoy (AAAA-MM-DD)')
  const errors = [], warnings = []
  const { files, dirs } = documents(root, errors)
  for (const file of ['memoria', 'planes']) {
    if (!dirs.has(file)) warnings.push({ file, message: 'No existe la carpeta' })
  }

  const indexed = new Set()
  for (const file of ['memoria/MEMORIA.md', 'planes/README.md']) {
    files.get(file)?.forEach((line, i) => {
      const link = /^\s*-\s+\[[^\]]+\]\(([^)]+)\)/.exec(line)
      if (!link || /^\w+:/.test(link[1])) return
      const target = posix.join(posix.dirname(file), link[1].split('#')[0])
      if (!files.has(target)) errors.push({ file, line: i + 1, message: 'La entrada apunta a un archivo inexistente' })
      indexed.add(target)
    })
  }

  const linked = new Set()
  for (const [file, lines] of files) {
    if (!/^(memoria|planes)\/.*\.md$/.test(file)) continue
    lines.forEach((line, i) => {
      for (const [, slug] of line.matchAll(/\[\[([^\[\]]+)\]\]/g)) {
        const target = 'memoria/' + slug + '.md'
        if (!files.has(target) || slug.includes('/') || slug === 'MEMORIA')
          errors.push({ file, line: i + 1, message: 'Enlace a una nota inexistente' })
        else if (file !== target && /^memoria\/[^/]+\.md$/.test(file) && file !== 'memoria/MEMORIA.md')
          linked.add(target)
      }
    })
  }

  for (const [file, lines] of files) {
    const match = /^(memoria|planes)\/([^/]+)\.md$/.exec(file)
    if (!match || file === 'memoria/MEMORIA.md' || file === 'planes/README.md') continue
    const plan = match[1] === 'planes'
    const error = (line, message) => errors.push({ file, line, message })
    const warn = (line, message) => warnings.push({ file, line, message })
    const meta = metadata(lines, plan, match[2], error)
    const age = validDate(meta.actualizado) ? (Date.parse(today) - Date.parse(meta.actualizado)) / day : 0
    if (!plan) {
      if (!indexed.has(file) && !linked.has(file)) warn(1, 'Nota huérfana')
      if (age > 180) warn(meta.dateLine, 'Nota sin actualizar desde hace más de 180 días')
      continue
    }
    if (!indexed.has(file)) warn(1, 'Plan fuera del catálogo')
    const pending = lines.findIndex((line, i) => i >= meta.start && /^\s*- \[ \](?:\s|$)/.test(line))
    if (meta.estado === 'hecho' && pending >= 0) warn(pending + 1, 'Plan hecho con casillas pendientes')
    if (meta.estado === 'activo') {
      if (age > 30) warn(meta.dateLine, 'Plan activo sin actualizar desde hace más de 30 días')
      else if (pending >= 0 && age >= 14) warn(meta.dateLine, 'Plan activo con pendientes y sin cambios en 14 días')
    }
  }

  for (const file of dirs) {
    if (!/^planes\/corridas\/[^/]+$/.test(file)) continue
    const missing = message => errors.push({ file, message })
    for (const name of ['REGLAS.md', 'TABLERO.md', 'bitacora.md']) {
      if (!files.has(file + '/' + name)) missing('Falta ' + name)
    }
    let found = false
    for (const path of files.keys()) {
      if (posix.dirname(path) !== file) continue
      const pair = /^(brief|items)-(.+)\.md$/.exec(posix.basename(path))
      if (!pair) continue
      found = true
      const other = pair[1] === 'brief' ? 'items' : 'brief'
      if (!files.has(file + '/' + other + '-' + pair[2] + '.md'))
        errors.push({ file: path, message: 'Falta el archivo ' + other + ' del mismo agente' })
    }
    if (!found) missing('Falta al menos un par de archivos brief e items')
  }
  return { errors, warnings }
}

function main() {
  const { values } = parseArgs({ options: {
    root: { type: 'string' }, hoy: { type: 'string' }, json: { type: 'boolean' },
  } })
  const { errors, warnings } = lint({ root: values.root, today: values.hoy })
  if (values.json) console.log(JSON.stringify({ errors, warnings }))
  else {
    for (const [title, issues] of [['Errores', errors], ['Avisos', warnings]]) {
      console.log(title)
      for (const { file, line, message } of issues)
        console.log('  ' + file + (line ? ':' + line : '') + ' — ' + message)
    }
    console.log(errors.length + ' errores, ' + warnings.length + ' avisos')
  }
  if (errors.length) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main() } catch (error) {
    console.error(error.code ? 'No se pudo revisar la wiki. Comprueba la carpeta y las opciones.' : error.message)
    process.exitCode = 1
  }
}
