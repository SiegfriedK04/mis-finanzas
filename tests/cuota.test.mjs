import test from 'node:test';
import assert from 'node:assert/strict';
import { quotaAlerts, duration } from '../web/lib/cuota.js';

const NOW = Date.parse('2026-12-12T14:00:00-05:00'), H = 3600000;
const team = windows => ({ agents: [{ id: 'codex', name: 'Codex', kind: 'agente', windows }, { id: 'ollama', name: 'Ollama', kind: 'asistente', windows: [] }] });

test('avisa cuando la ventana de 5 h se reinicia pronto con mucho sin usar', () => {
    const [alert] = quotaAlerts(team([{ id: '5h', usedPercent: 60, resetsAt: (NOW + 45 * 60000) / 1000 }]), {}, NOW);
    assert.equal(alert.left, 40);
    assert.match(alert.text, /Codex.*40 %.*5 h.*45 min/);
    assert.equal(alert.level, 'crit');
});

test('no avisa si falta mucho, si queda poco o si la ventana ya se renovó', () => {
    assert.deepEqual(quotaAlerts(team([{ id: '5h', usedPercent: 60, resetsAt: NOW + 3 * H }]), {}, NOW), []);
    assert.deepEqual(quotaAlerts(team([{ id: '5h', usedPercent: 95, resetsAt: NOW + 30 * 60000 }]), {}, NOW), []);
    assert.deepEqual(quotaAlerts(team([{ id: '5h', usedPercent: 10, resetsAt: NOW + 30 * 60000, stale: true }]), {}, NOW), []);
});

test('semana: el reinicio normal ya no avisa, solo la ventana de 5 h y los anunciados', () => {
    assert.equal(quotaAlerts(team([{ id: 'semana', usedPercent: 50, resetsAt: NOW + 60 * H }]), {}, NOW).length, 0);
    assert.equal(quotaAlerts(team([{ id: 'semana', usedPercent: 80, resetsAt: NOW + 20 * H }]), {}, NOW).length, 0);
});

test('un reinicio semanal anunciado a mano avisa antes que el oficial', () => {
    const [alert] = quotaAlerts(team([{ id: 'semana', usedPercent: 47, resetsAt: NOW + 150 * H }]), { codex: NOW + 5 * H }, NOW);
    assert.match(alert.text, /reinicio anunciado.*5 h/);
    assert.equal(quotaAlerts(team([{ id: 'semana', usedPercent: 47, resetsAt: NOW + 150 * H }]), { codex: NOW - H }, NOW).length, 0);
    assert.equal(duration(1500), '1 d 1 h');
});
