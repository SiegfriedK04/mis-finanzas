# Outcome del proyecto

## Problema

El control personal de gastos suele quedar repartido entre correos, recibos físicos, recordatorios y anotaciones aisladas. Esto dificulta saber cuánto se ha gastado, cuánto presupuesto queda y qué pagos vencen pronto. Registrar todo manualmente también aumenta el riesgo de omisiones y duplicados.

## Resultado esperado

El usuario podrá conocer su situación financiera mensual desde una sola aplicación local, registrar un gasto en menos de 30 segundos y convertir recibos de Gmail o fotografías en borradores revisables. Ninguna interpretación de IA afectará el presupuesto sin confirmación humana.

## Usuario principal

Persona que administra sus propias finanzas en Panamá, utiliza dólares o balboas, recibe comprobantes por Gmail y desea mantener sus datos únicamente en su computadora.

## Indicadores de éxito

- Consultar gasto, presupuesto disponible y próximos pagos en una sola pantalla.
- Registrar manualmente un gasto en menos de 30 segundos.
- Detectar y presentar recibos nuevos sin volver a procesar el mismo correo.
- Mantener el 100 % de los resultados de IA como borradores hasta su revisión.
- Ejecutar la aplicación mediante doble clic en Windows.
- Mantener las credenciales y la base de datos fuera del repositorio.
- Aprobar todas las pruebas automatizadas antes de integrar cambios a `main`.

## Evolución: de Mis Finanzas a Casita Hub

Durante el desarrollo el problema creció de las finanzas de una persona al día a día de un hogar de dos. El resultado esperado se amplió así:

- Dos perfiles (Gabriel y Stephany) con información compartida y privada en la misma app.
- Un asistente que responde con datos de la casa sin enviarlos a la nube.
- El hogar en un solo lugar: agenda, compras, equipos LG, Alexa, red, música y biblioteca multimedia.
- Avisos y resumen de la mañana que cada persona activa solo si los quiere.
- Un asistente propio que entiende lo cotidiano al instante, por chat o por voz, y maneja la casa desde la conversación (HU-27, #41).

Indicadores agregados:

- Ninguna descarga entra a la biblioteca sin pasar la revisión de tipo de archivo y el análisis de Defender.
- Ningún dato de la casa llega a un modelo en la nube (ruta rápida sin contexto).
- Respaldo diario verificado, con copia cifrada fuera del disco de la PC.
- Cada aviso, sección y resumen es opcional por perfil.
- El motor propio responde las frases cotidianas sin modelo y sin inventar acciones (evaluador: 321/321 cotidianas y 85/85 frases reales).
- La voz se procesa en la PC: el audio no sale de la casa.

## Fuera de alcance

- Banca en línea, transferencias o pagos reales.
- Acceso público por internet.
- Abrir la app a personas fuera del hogar o publicarla en internet.
- Tomar decisiones financieras de forma autónoma.
