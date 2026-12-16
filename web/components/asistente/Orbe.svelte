<script>
    // Orbe de Casita: una esfera de partículas azules que se mueve según lo que hace el asistente. Canvas 2D sin librerías.
    // estado: reposo | escuchando | pensando | respondiendo | hablando. Ocupa todo el espacio de su contenedor (cuadrado).
    import { onMount } from 'svelte';

    // nivel: volumen del micrófono (0 a 1); con el estado «escuchando» la esfera se agita con la voz
    // pausado: una hoja abierta encima lo tapa, así que no se dibuja (ahorra batería)
    let { estado = 'reposo', nivel = 0, pausado = false } = $props();
    let nivelSuave = 0;
    let canvas;
    // lo que cada estado le pide a la esfera; el orbe se acerca a estos valores poco a poco
    //   vel: giro (rad/s) · radio: tamaño relativo · amp: ondulación del borde · pulso: «respiración» · brillo · junta: cuánto se contraen al centro
    const OBJETIVO = {
        reposo:       { vel: 0.16, radio: 0.74, amp: 0.012, pulso: 0.030, ruido: 0.6, brillo: 0.60, junta: 1.00 },
        escuchando:   { vel: 0.30, radio: 0.82, amp: 0.040, pulso: 0.045, ruido: 1.0, brillo: 1.00, junta: 1.00 },
        pensando:     { vel: 1.20, radio: 0.74, amp: 0.025, pulso: 0.020, ruido: 1.4, brillo: 0.90, junta: 0.62 },
        respondiendo: { vel: 0.50, radio: 0.80, amp: 0.150, pulso: 0.020, ruido: 2.2, brillo: 0.95, junta: 1.00 },
        hablando:     { vel: 0.42, radio: 0.80, amp: 0.190, pulso: 0.025, ruido: 3.0, brillo: 1.00, junta: 1.00 }
    };
    // azul eléctrico, azul medio y cian; cuatro niveles de profundidad (las de atrás, más tenues)
    const TONOS = [[38, 92, 255], [34, 150, 255], [70, 228, 255]];
    const PROF = [0.22, 0.45, 0.72, 1];

    onMount(() => {
        const ctx = canvas.getContext('2d');
        const tactil = matchMedia('(pointer: coarse)').matches || innerWidth < 820;
        const reducir = matchMedia('(prefers-reduced-motion: reduce)');
        const N = tactil ? 900 : 1500;
        // partículas: ~80 % en la superficie y el resto un poco por dentro
        const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N), pr = new Float32Array(N), fase = new Float32Array(N), tono = new Uint8Array(N), tam = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
            px[i] = r * Math.cos(a); py[i] = u; pz[i] = r * Math.sin(a);
            pr[i] = Math.random() < 0.8 ? 0.97 + Math.random() * 0.03 : 0.5 + Math.random() * 0.45;
            fase[i] = Math.random() * 6.283; tono[i] = Math.random() < 0.45 ? 0 : Math.random() < 0.6 ? 1 : 2;
            tam[i] = 0.8 + Math.random() * 1.2;
        }
        const sx = new Float32Array(N), sy = new Float32Array(N), sb = new Uint8Array(N), ss = new Float32Array(N);
        const cur = { ...OBJETIVO.reposo };
        let ancho = 0, alto = 0, dpr = 1, giro = 0, t = 0, antes = 0, raf = 0, activos = N, lentos = 0, visible = true;

        function medir() {
            dpr = Math.min(2, devicePixelRatio || 1);
            const r = canvas.getBoundingClientRect();
            ancho = Math.max(1, Math.round(r.width * dpr)); alto = Math.max(1, Math.round(r.height * dpr));
            if (canvas.width !== ancho || canvas.height !== alto) { canvas.width = ancho; canvas.height = alto; }
        }
        const ro = new ResizeObserver(medir); ro.observe(canvas); medir();

        function dibujar(dt) {
            const obj = OBJETIVO[estado] || OBJETIVO.reposo, k = 1 - Math.exp(-dt * 3.2);   // transiciones suaves (~0,6 s)
            for (const c in obj) cur[c] += (obj[c] - cur[c]) * k;
            nivelSuave += ((estado === 'escuchando' ? nivel : 0) - nivelSuave) * Math.min(1, dt * 12);
            const quieto = reducir.matches;
            if (!quieto) giro += cur.vel * dt;
            t += dt;
            const pulso = 1 + Math.sin(t * (quieto ? 1.2 : 1.6)) * cur.pulso;
            const R = Math.min(ancho, alto) / 2 * cur.radio * pulso * (1 + nivelSuave * 0.09), cx = ancho / 2, cy = alto / 2;
            const cg = Math.cos(giro), sg = Math.sin(giro), inc = 0.42, ci = Math.cos(inc), si = Math.sin(inc), F = 2.8;
            const amp = quieto ? 0 : cur.amp + nivelSuave * 0.16, tt = t * cur.ruido;

            ctx.globalCompositeOperation = 'source-over';
            ctx.clearRect(0, 0, ancho, alto);
            // halo
            ctx.globalCompositeOperation = 'lighter';
            // el halo se apaga antes del borde del lienzo: si se cortara ahí, se vería un cuadro detrás del orbe
            const g = ctx.createRadialGradient(cx, cy, R * 0.15, cx, cy, Math.min(R * 1.55, Math.min(ancho, alto) / 2));
            // en modo claro el orbe brilla más, para que siga resaltando sobre el fondo más intenso
            const fuerza = document.documentElement.dataset.mode === 'light' ? 1.6 : 1;
            const h = 0.20 * cur.brillo * fuerza;
            g.addColorStop(0, `rgba(60,130,255,${h})`); g.addColorStop(0.55, `rgba(30,90,255,${h * 0.45})`); g.addColorStop(1, 'rgba(10,40,200,0)');
            ctx.fillStyle = g; ctx.fillRect(0, 0, ancho, alto);

            for (let i = 0; i < activos; i++) {
                const x = px[i], y = py[i], z = pz[i];
                // borde ondulado: desplazamiento a lo largo de la normal con ruido barato (suma de senos)
                let r = pr[i] * (1 - (1 - cur.junta) * (0.55 + 0.45 * Math.sin(fase[i] + t * 0.8)));
                if (amp) r *= 1 + amp * (Math.sin(x * 3.1 + tt * 1.7 + fase[i] * 0.15) + Math.sin(y * 4.2 - tt * 1.3) + Math.sin(z * 3.6 + tt * 2.1)) / 3;
                // gira sobre Y y se inclina sobre X
                const x1 = x * cg + z * sg, z1 = -x * sg + z * cg;
                const y2 = y * ci - z1 * si, z2 = y * si + z1 * ci;
                const e = F / (F + z2 * r * 0.9);
                sx[i] = cx + x1 * r * R * e; sy[i] = cy + y2 * r * R * e;
                const prof = Math.min(3, Math.max(0, Math.floor((z2 * r + 1) * 2)));   // 0 atrás … 3 frente
                sb[i] = tono[i] * 4 + (3 - prof);
                ss[i] = tam[i] * e * dpr * (0.85 + 0.35 * cur.brillo);
            }
            for (let b = 0; b < 12; b++) {
                const c = TONOS[(b / 4) | 0], a = Math.min(1, PROF[3 - (b % 4)] * (0.55 + 0.45 * cur.brillo) * fuerza);
                ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a})`;
                for (let i = 0; i < activos; i++) if (sb[i] === b) { const s = ss[i]; ctx.fillRect(sx[i] - s / 2, sy[i] - s / 2, s, s); }
            }
            // centro suave, para que se vea que brilla desde dentro
            const c2 = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.7);
            c2.addColorStop(0, `rgba(90,170,255,${0.10 * cur.brillo * fuerza})`); c2.addColorStop(1, 'rgba(40,100,255,0)');
            ctx.fillStyle = c2; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
        }

        function cuadro(ahora) {
            raf = requestAnimationFrame(cuadro);
            if (!visible || pausado) { antes = ahora; return; }
            const dt = Math.min(0.1, (ahora - antes) / 1000 || 0.016);
            // con movimiento reducido: ~12 cuadros por segundo
            if (reducir.matches && ahora - antes < 80) return;
            // en reposo, ~30 cuadros por segundo (el margen de 3 ms evita saltarse cuadros en pantallas de 60 Hz)
            if (estado === 'reposo' && ahora - antes < 30) return;
            antes = ahora;
            const ini = performance.now();
            dibujar(dt);
            // si el aparato no da abasto, se dibujan menos partículas
            if (performance.now() - ini > 14) lentos++; else lentos = Math.max(0, lentos - 1);
            if (lentos > 40 && activos > N * 0.5) { activos = Math.round(activos * 0.85); lentos = 0; }
        }
        const alCambiarVisibilidad = () => { visible = !document.hidden; antes = performance.now(); };
        document.addEventListener('visibilitychange', alCambiarVisibilidad);
        raf = requestAnimationFrame(cuadro);
        return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', alCambiarVisibilidad); };
    });
</script>

<canvas bind:this={canvas} class="orbe" data-estado={estado} aria-hidden="true"></canvas>

<style>
    .orbe { display:block; width:100%; height:100%; pointer-events:none; }
</style>
