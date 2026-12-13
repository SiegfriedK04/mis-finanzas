// Barra de estado de Claude Code: muestra el uso del plan y guarda SOLO los límites para el tab "Equipo AI".
// Claude Code le pasa por stdin un JSON con rate_limits.five_hour y seven_day (used_percentage, resets_at).
// Se guarda en ~/.claude/casita-uso.json únicamente: fecha, modelo y esos porcentajes. Nada de la conversación.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const file = process.env.CASITA_CLAUDE_USAGE || join(homedir(), '.claude', 'casita-uso.json');
const hour = seconds => new Date(seconds * 1000).toLocaleTimeString('es-PA', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Panama' });
const window = value => value && Number.isFinite(value.used_percentage) && Number.isFinite(value.resets_at)
    ? { used_percentage: Math.round(value.used_percentage * 10) / 10, resets_at: value.resets_at } : null;

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { raw += chunk; if (raw.length > 1e6) raw = raw.slice(-1e6); });
process.stdin.on('end', () => {
    let data = {};
    try { data = JSON.parse(raw); } catch { /* sin datos: solo muestra el modelo */ }
    const model = String(data.model?.display_name || 'Claude').slice(0, 40);
    const five = window(data.rate_limits?.five_hour), week = window(data.rate_limits?.seven_day);
    if (five || week) {
        try {
            mkdirSync(join(file, '..'), { recursive: true });
            const temp = file + '.tmp';
            writeFileSync(temp, JSON.stringify({ observedAt: Date.now(), model, five_hour: five, seven_day: week }));
            renameSync(temp, file);
        } catch { /* la barra nunca debe fallar */ }
    }
    const parts = [model];
    if (five) parts.push(`5 h ${Math.round(five.used_percentage)} % · reinicia ${hour(five.resets_at)}`);
    if (week) parts.push(`semana ${Math.round(week.used_percentage)} %`);
    if (!five && !week) parts.push('uso: aparece tras la primera respuesta');
    process.stdout.write(parts.join(' │ '));
});
