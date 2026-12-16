import { openStore } from '../server/db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('MCP server negotiates over stdio and exposes only read-only tools', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'mis-finanzas-mcp-'));
    openStore(join(dataDir, 'finanzas.db')).db.close();
    const transport = new StdioClientTransport({
        command: process.execPath,
        args: [resolve('server/mcp.mjs')],
        env: { ...process.env, DATA_DIR: dataDir },
        stderr: 'pipe',
    });
    const client = new Client({ name: 'mis-finanzas-test', version: '1.0.0' });
    try {
        await client.connect(transport);
        const listed = await client.listTools();
        assert.deepEqual(listed.tools.map(tool => tool.name).sort(), [
            'consultar_agenda_financiera',
            'consultar_proyectos',
            'consultar_resumen_mensual',
            'listar_pagos_proximos',
            'listar_recibos_pendientes',
        ]);
        const response = await client.callTool({ name: 'consultar_resumen_mensual', arguments: { month: '2026-12' } });
        const payload = JSON.parse(response.content[0].text);
        assert.equal(payload.month, '2026-12');
        assert.equal(payload.total, 0);
    } finally {
        await client.close();
        rmSync(dataDir, { recursive: true, force: true });
    }
});
