// Uso local: node scripts/reporte-asistente.mjs [ruta a una base de prueba]
import { DatabaseSync } from 'node:sqlite';
import { reporteSemanal } from '../server/asistente/semanal.mjs';

const db = new DatabaseSync(process.argv[2] || new URL('../data/finanzas.db',import.meta.url),{readOnly:true});
try {
    console.log(reporteSemanal({db}).texto);
} finally { db.close(); }
