# Plan y evidencia de pruebas

## Estrategia

- **Unitarias:** fechas recurrentes, presupuestos, duplicados, listas, reglas DGI, plantillas y esquemas.
- **Integración:** servidor HTTP, autenticación, control de origen, Gmail simulado y cifrado.
- **MCP:** funciones de consulta y negociación real cliente-servidor por `stdio`.
- **Compilación:** construcción de producción de Svelte con Vite.
- **Manual:** creación de cuenta, navegación, formularios, importación de foto y ejecución mediante `iniciar.cmd`.

## Comandos reproducibles

```powershell
npm install
npm test
npm run build
```

## Criterio de aprobación

- Cero pruebas fallidas.
- Compilación sin errores ni advertencias de Svelte.
- Cero vulnerabilidades reportadas durante la instalación.
- Ningún secreto o archivo de `data/` incluido en Git.

## Resultado de la revisión del 4 de diciembre de 2026

- 19 pruebas aprobadas.
- 0 pruebas fallidas.
- Build de producción completado.
- 0 vulnerabilidades reportadas por `npm install`.
