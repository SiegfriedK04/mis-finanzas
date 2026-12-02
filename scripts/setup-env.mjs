// npm run setup: crea .env (desde .env.example) con una APP_SECRET al azar, o completa la que falte. Nunca cambia una
// APP_SECRET que ya existe: con otra, la contraseña de Gmail guardada ya no se puede leer.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENV = join(ROOT, '.env');
const secret = () => randomBytes(32).toString('base64url');

if (!existsSync(ENV)) {
    const example = readFileSync(join(ROOT, '.env.example'), 'utf8');
    writeFileSync(ENV, example.replace(/^APP_SECRET=.*$/m, `APP_SECRET=${secret()}`));
    console.log('Listo: creé .env con una APP_SECRET nueva. Guarda una copia de .env junto a tus respaldos.');
} else {
    const text = readFileSync(ENV, 'utf8');
    const m = text.match(/^APP_SECRET=(.*)$/m);
    if (!m) { writeFileSync(ENV, `${text.replace(/\s*$/, '\n')}APP_SECRET=${secret()}\n`); console.log('Agregué APP_SECRET a tu .env.'); }
    else if (!m[1].trim()) { writeFileSync(ENV, text.replace(/^APP_SECRET=.*$/m, `APP_SECRET=${secret()}`)); console.log('Puse una APP_SECRET en tu .env.'); }
    else { console.log('.env ya existe: no lo toqué.'); }
}
