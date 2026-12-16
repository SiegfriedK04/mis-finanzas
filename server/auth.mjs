// Una cuenta (la tuya): se crea la primera vez que abres la app. Contraseña con scrypt, sesiones de 30 días en una
// cookie HttpOnly + SameSite=Strict y espera creciente por IP desde el cuarto fallo.
// Los secretos que guarda la app (la contraseña de aplicación de Gmail) se cifran con APP_SECRET (AES-256-GCM).
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const DAY = 86400e3;
export function hashPassword(pw, salt = randomBytes(16).toString('hex')) { return { salt, hash: scryptSync(String(pw), salt, 64).toString('hex') }; }
export function checkPassword(pw, { salt, hash }) {
    const a = scryptSync(String(pw), salt, 64), b = Buffer.from(hash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
}

export function auth(store, { secure = false, now = Date.now } = {}) {
    store.db.exec('CREATE TABLE IF NOT EXISTS session (token_hash TEXT PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL)');
    const sha = (t) => createHash('sha256').update(String(t)).digest('hex');
    const account = () => store.getSetting('account');
    const fails = new Map();                                 // ip -> { n, last, until }
    const cookie = (token, maxAge) => `mf_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
    function validPassword(pw) { if (String(pw || '').length < 8) { throw new Error('La contraseña necesita al menos 8 caracteres'); } }
    function newSession() {
        const token = randomBytes(32).toString('base64url');
        store.db.prepare('INSERT INTO session (token_hash, created, expires) VALUES (?, ?, ?)').run(sha(token), Date.now(), Date.now() + 30 * DAY);
        store.db.prepare('DELETE FROM session WHERE expires < ?').run(Date.now());
        return cookie(token, 30 * 86400);
    }
    function tokenOf(req) { return /(?:^|;\s*)mf_session=([\w-]{20,})/.exec(req.headers.cookie || '')?.[1] || null; }
    function signedIn(req) {
        const t = tokenOf(req);
        return !!t && !!store.db.prepare('SELECT 1 FROM session WHERE token_hash = ? AND expires > ?').get(sha(t), Date.now());
    }
    function setup({ user, password }) {
        if (account()) { throw new Error('La cuenta ya existe: inicia sesión'); }
        const u = String(user || '').trim().slice(0, 40);
        if (!u) { throw new Error('Escribe un usuario'); }
        validPassword(password);
        store.setSetting('account', { user: u, ...hashPassword(password) });
        return newSession();
    }
    function login({ user, password }, ip) {
        const f = fails.get(ip), time = now();
        if (f && f.until > time) {
            const seconds = Math.ceil((f.until - time) / 1000);
            throw new Error(`Espera ${seconds} ${seconds === 1 ? 'segundo' : 'segundos'} antes de intentar de nuevo`);
        }
        const a = account();
        if (!a || String(user || '').trim() !== a.user || !checkPassword(password, a)) {
            const n = f && time - f.last < 30 * 60e3 ? f.n + 1 : 1;
            const delay = n <= 3 ? 0 : Math.min(60, 2 ** (n - 3));
            const last = now();
            fails.set(ip, { n, last, until: last + delay * 1000 });
            throw new Error('Usuario o contraseña incorrectos');
        }
        fails.delete(ip);
        return newSession();
    }
    function logout(req) { const t = tokenOf(req); if (t) { store.db.prepare('DELETE FROM session WHERE token_hash = ?').run(sha(t)); } return cookie('x', 0); }
    function changePassword({ current, password }) {
        const a = account();
        if (!a || !checkPassword(current, a)) { throw new Error('La contraseña actual no es correcta'); }
        validPassword(password);
        store.setSetting('account', { user: a.user, ...hashPassword(password) });
        store.db.prepare('DELETE FROM session').run();                 // every other device signs in again
        return newSession();
    }
    const sessionId = req => sha('public:'+sha(tokenOf(req))).slice(0,32);
    const active = () => store.db.prepare('SELECT token_hash,created,expires FROM session WHERE expires>?').all(Date.now());
    const publicId = row => sha('public:'+row.token_hash).slice(0,32);
    function sessions(){return active().map(r=>({id:publicId(r),created:r.created,expires:r.expires}))}
    function revoke(id){
        const row=active().find(r=>publicId(r)===id);
        return row && store.db.prepare('DELETE FROM session WHERE token_hash=?').run(row.token_hash).changes;
    }
    return { sessionId, sessions, revoke, account: () => (account() ? { user: account().user } : null), signedIn, setup, login, logout, changePassword };
}

// secrets kept by the app (the Gmail app password), encrypted with APP_SECRET; without it they're stored as-is
export function sealer(secret) {
    const key = secret ? createHash('sha256').update(String(secret)).digest() : null;
    return {
        seal(text) {
            if (!key) { return { plain: String(text) }; }
            const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
            const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
            return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
        },
        open(box) {
            if (!box) { return null; }
            if (box.plain !== undefined) { return box.plain; }
            if (!key) { throw new Error('Falta APP_SECRET para leer la contraseña guardada'); }
            const d = createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
            d.setAuthTag(Buffer.from(box.tag, 'base64'));
            return Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8');
        },
    };
}
