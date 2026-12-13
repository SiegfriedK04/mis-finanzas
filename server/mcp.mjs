#!/usr/bin/env node
// MCP local sin perfil. Solo consultas compartidas, hasta 50 filas por lista.
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { openStore } from './db.mjs';
import { createMcpTools } from './mcp-tools.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = resolve(process.env.DATA_DIR || join(ROOT, 'data'));
mkdirSync(DATA, { recursive: true });
const store = openStore(join(DATA, 'finanzas.db'));
store.db.exec('PRAGMA query_only = ON');
const tools = createMcpTools(store, { sharedOnly: true });
const server = new McpServer({ name: 'mis-finanzas-readonly', version: '1.1.0' });
const result = data => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });

server.registerTool('consultar_resumen_mensual', {
    description: 'Consulta el gasto, presupuesto y tendencia de un mes. Solo lectura.',
    inputSchema: { month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe('Mes en formato YYYY-MM') },
}, input => result(tools.monthlySummary(input)));

server.registerTool('listar_recibos_pendientes', {
    description: 'Lista recibos de Gmail o fotos que todavía requieren revisión humana. Solo lectura.',
    inputSchema: {},
}, () => result(tools.pendingReceipts()));

server.registerTool('listar_pagos_proximos', {
    description: 'Consulta pagos fijos que vencen dentro de un periodo. Solo lectura.',
    inputSchema: {
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Fecha inicial YYYY-MM-DD'),
        days: z.number().int().min(1).max(365).optional().describe('Cantidad de días a consultar'),
    },
}, input => result(tools.upcomingPayments(input)));

server.registerTool('consultar_proyectos', {
    description: 'Consulta las metas del hogar, su ahorro, gastos vinculados y avance de tareas. Solo lectura.',
    inputSchema: {},
}, () => result(tools.projectOverview()));

server.registerTool('consultar_agenda_financiera', {
    description: 'Consulta tareas, fechas límite de proyectos y pagos próximos. Solo lectura.',
    inputSchema: {
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Fecha inicial YYYY-MM-DD'),
        days: z.number().int().min(1).max(365).optional().describe('Cantidad de días a consultar'),
    },
}, input => result(tools.householdAgenda(input)));

const transport = new StdioServerTransport();
await server.connect(transport);
console.error('MCP Mis Finanzas listo (solo lectura)');

process.once('SIGINT', () => { store.db.close(); process.exit(0); });
process.once('SIGTERM', () => { store.db.close(); process.exit(0); });
