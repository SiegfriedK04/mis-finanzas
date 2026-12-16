# Música · servidor

Detalle de las rutas y sus contratos en el [encargo de música](brief-codex-musica.md) y las [reglas de la corrida](REGLAS.md).

- [x] Obtener hasta 50 listas y paginar canciones con respaldo para 403 y 404.
- [x] Iniciar una lista por posición o canción y controlar repetición y aleatorio.
- [x] Validar la cola antes de enviar y excluir de las recomendaciones las canciones de todas las páginas.
- [x] Comprobar el aparato del otro perfil y respetar el permiso para consultar listas.
- [x] Entregar contexto, cola y hora local de reproducción y actualizar el progreso en caché.
- [x] Distinguir 204 de errores HTTP y respetar la espera por cuenta ante 429.
- [x] Enviar la frase del DJ a la Echo y explicar el rechazo.
- [x] Probar con servicios simulados y ejecutar la suite completa.

La prueba en aparatos reales queda para la integración.
