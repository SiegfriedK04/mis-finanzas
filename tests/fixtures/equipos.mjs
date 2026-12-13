// Las pruebas entran por Tailscale con un equipo ya aprobado: la cabecera sola ya no da acceso (ver household.mjs).
import { enrollDevice } from '../../server/household.mjs';

export function deviceCookies(store) {
    const saved = {};
    return who => ['owner', 'member'].includes(who)
        ? (saved[who] ??= enrollDevice(store.db, { login: who + '@example.org', profile: who }))
        : '';
}
// une la cookie de sesión local (si hay) con la del equipo
export const withDevice = (cookie, device) => [cookie, device].filter(Boolean).join('; ');
