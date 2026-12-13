import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { lint } from '../tools/wiki-lint.mjs'

const today = '2026-12-12'
const run = 'planes/corridas/2026-12-12-prueba/'
const note = (slug, date = today) =>
  ['---', 'name: ' + slug, 'description: "Una nota: breve"', 'type: usuario', 'actualizado: ' + date, '---', 'Texto'].join('\n')
const plan = (state, date, box = ' ') =>
  ['---', 'titulo: Plan', 'estado: ' + state, 'actualizado: ' + date, 'responsable: Ana', '---', '- [' + box + '] Revisar'].join('\n')

function wiki(t) {
  const root = mkdtempSync(join(tmpdir(), 'wiki-lint-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  function put(file, text = '') {
    const path = join(root, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }
  function cli(...args) {
    return spawnSync(process.execPath, [
      fileURLToPath(new URL('../tools/wiki-lint.mjs', import.meta.url)), '--root', root, '--hoy', today, ...args,
    ], { encoding: 'utf8' })
  }
  return { put, cli, check: () => lint({ root, today }) }
}

test('Wiki limpia con enlaces, plantilla, corrida y límites de antigüedad', t => {
  const { put, check } = wiki(t)
  put('memoria/MEMORIA.md', '- [A](a.md) — Inicio')
  put('memoria/a.md', '\uFEFF' + note('a').replaceAll('\n', '\r\n') + ' [[otra-nota]]')
  put('memoria/otra-nota.md', note('otra-nota', '2026-06-15'))
  put('planes/README.md', '- [A](a.md) — activo · Uno\n- [B](b.md) — activo · Dos')
  put('planes/a.md', plan('activo', '2026-11-29'))
  put('planes/b.md', plan('activo', '2026-11-12', 'x'))
  put('planes/equipo/PLANTILLA-CORRIDA.md')
  for (const file of ['REGLAS.md', 'TABLERO.md', 'bitacora.md', 'brief-a.md', 'items-a.md']) put(run + file)
  assert.deepEqual(check(), { errors: [], warnings: [] })
})

test('Valida cabeceras, nombres, fechas reales y campos obligatorios', t => {
  const { put, check } = wiki(t)
  put('memoria/a.md', 'Sin cabecera')
  put('memoria/b.md', note('otro'))
  put('memoria/Mal.md', note('Mal'))
  put('memoria/c.md', note('c', '2026-02-29').replace('usuario', 'otro').replace('"Una nota: breve"', ''))
  put('planes/p.md', plan('otro', today).replace('Ana', '').replace('Plan', ''))
  assert.deepEqual(check().errors.map(e => e.file + ':' + e.line).sort(), [
    'memoria/Mal.md:2', 'memoria/a.md:1', 'memoria/b.md:2', 'memoria/c.md:3',
    'memoria/c.md:4', 'memoria/c.md:5', 'planes/p.md:2', 'planes/p.md:3', 'planes/p.md:5',
  ])
})

test('Detecta entradas rotas en ambos índices y enlaces a notas inexistentes', t => {
  const { put, check } = wiki(t)
  put('memoria/MEMORIA.md', '# Índice\n- [A](a.md) — Inicio')
  put('planes/README.md', '- [B](b.md) — hecho · Fin')
  put('memoria/c.md', note('c') + '\n[[falta]]')
  assert.deepEqual(check().errors.map(e => [e.file, e.line]), [
    ['memoria/MEMORIA.md', 2], ['planes/README.md', 1], ['memoria/c.md', 8],
  ])
})

test('Exige los tres archivos de corrida y pares por agente en ambos sentidos', t => {
  const { put, check } = wiki(t)
  put(run + 'otro.md')
  const issues = check().errors
  assert.equal(issues.length, 4)
  for (const name of ['REGLAS.md', 'TABLERO.md', 'bitacora.md', 'brief e items'])
    assert.ok(issues.some(e => e.message.includes(name)))
  for (const file of ['brief-a.md', 'items-b.md', 'brief-c.md', 'items-c.md']) put(run + file)
  assert.deepEqual(check().errors.filter(e => e.file !== run.slice(0, -1)).map(e => e.file),
    [run + 'brief-a.md', run + 'items-b.md'])
})

test('Avisa por notas huérfanas, planes sin catálogo, antigüedad y tareas pendientes', t => {
  const { put, check, cli } = wiki(t)
  put('memoria/a.md', note('a', '2026-06-14') + ' [[a]]')
  put('planes/a.md', plan('activo', '2026-11-28'))
  put('planes/b.md', plan('activo', '2026-11-11', 'x'))
  put('planes/c.md', plan('hecho', today))
  put('planes/d.md', plan('pausado', '2025-01-01'))
  const { errors, warnings } = check()
  assert.deepEqual(errors, [])
  assert.equal(warnings.filter(e => e.message.includes('catálogo')).length, 4)
  for (const [file, part] of [['memoria/a.md', 'huérfana'], ['memoria/a.md', '180 días'],
    ['planes/a.md', '14 días'], ['planes/b.md', '30 días'], ['planes/c.md', 'hecho']])
    assert.ok(warnings.some(e => e.file === file && e.message.includes(part)))
  const result = cli()
  assert.equal(result.status, 0)
  assert.match(result.stdout, /Errores\r?\nAvisos[\s\S]*planes\/c.md:7[\s\S]*0 errores, 9 avisos\s*$/)
})

test('La ausencia de ambas carpetas solo genera avisos', t => {
  const { cli } = wiki(t)
  const result = cli('--json')
  assert.equal(result.status, 0)
  const { errors, warnings } = JSON.parse(result.stdout)
  assert.deepEqual(errors, [])
  assert.deepEqual(warnings.map(e => e.file), ['memoria', 'planes'])
})

test('Detecta secretos en todas las ubicaciones sin exponer valores en texto ni JSON', t => {
  const { put, cli, check } = wiki(t)
  const value = 'FALSO1234567'
  const keys = ['sk-', 'gsk_', 'ghp_', 'AKIA', 'xoxb-', 'xoxp-', 'password=', 'token=', 'api_key=']
  put('AGENTS.md', keys.slice(0, 3).map(k => k + value).join('\n'))
  put('docs/agentes/sub/prueba.txt', keys.slice(3, 6).map(k => k + value).join('\n'))
  put('planes/equipo/prueba.md', keys.slice(6).map(k => k + value).join('\n'))
  put('memoria/MEMORIA.md', [
    '-----BEGIN RSA PRIVATE KEY-----', 'token="12345678901"', 'token=`12345678901`',
    'api_key = `' + value + '`', 'password="' + value + '"',
  ].join('\n'))
  const report = check()
  assert.equal(report.errors.length, 12)
  assert.ok(report.errors.every(e => e.message.startsWith('Posible secreto') && e.line && e.file))
  for (const args of [[], ['--json']]) {
    const result = cli(...args)
    assert.equal(result.status, 1)
    assert.ok(!(result.stdout + result.stderr).includes(value))
    if (args.length) assert.deepEqual(JSON.parse(result.stdout), report)
  }
})
