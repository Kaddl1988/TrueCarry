// Demo-Backend ohne Server: Konten, Rollen und Cloud-Daten liegen im Browser (localStorage).
// Bildet die benötigten Teile der Supabase-API nach, damit Oberfläche und Sync unverändert bleiben
// und später einfach auf Supabase umgestellt werden kann.
//
// ACHTUNG: Nur zum Testen und Entwickeln. Alles liegt auf dem Gerät – es gibt keinen echten Schutz
// gegen jemanden, der dieses Gerät benutzt, und keine E-Mails.
import { DEMO_ACCOUNTS } from './demo-accounts.js';

const DB_KEY = 'truecarry.demo-auth';
const SESSION_KEY = 'truecarry-auth';
const ROLES = ['member', 'admin'];
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(16)}-${newSalt()}`);

/** Passwort-Hash (PBKDF2-SHA256) – auch lokal wird kein Passwort im Klartext gespeichert. */
async function hash(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return hex(bits);
}

async function makeUser({ email, password, firstName, lastName, role = 'member' }) {
  const salt = newSalt();
  return {
    id: newId(),
    email: email.trim().toLowerCase(),
    salt,
    pw: await hash(password, salt),
    meta: { first_name: firstName ?? '', last_name: lastName ?? '' },
    role: ROLES.includes(role) ? role : 'member',
    disabled: false,
    createdAt: Date.now(),
    lastLogin: null,
  };
}

function readDb() { try { return JSON.parse(localStorage.getItem(DB_KEY)); } catch { return null; } }
function writeDb(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }

let seeding = null;
/** Datenbank laden; beim allerersten Mal mit den Test-Konten befüllen. */
async function db() {
  const existing = readDb();
  if (existing) return existing;
  seeding ??= (async () => {
    const fresh = { users: [], data: {}, recovery: null };
    for (const a of DEMO_ACCOUNTS) fresh.users.push(await makeUser(a));
    writeDb(fresh);
    return fresh;
  })();
  const seeded = await seeding;
  seeding = null;
  return readDb() ?? seeded;
}

const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  user_metadata: { ...u.meta },
  // Rolle wie bei Supabase in app_metadata – die kann der Nutzer selbst nicht ändern.
  app_metadata: { role: u.role },
  created_at: new Date(u.createdAt).toISOString(),
});
const fail = (message) => ({ data: null, error: { message } });
const adminCount = (d) => d.users.filter((u) => u.role === 'admin' && !u.disabled).length;

export function createLocalClient() {
  const subs = new Set();
  const emit = (event, session) => subs.forEach((fn) => { try { fn(event, session); } catch { /* ignore */ } });
  const sessionUserId = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY))?.userId ?? null; } catch { return null; } };
  const setSession = (u) => { if (u) localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: u.id, demo: true })); else localStorage.removeItem(SESSION_KEY); };

  async function current() {
    const d = await db();
    const id = sessionUserId();
    const u = id ? d.users.find((x) => x.id === id && !x.disabled) ?? null : null;
    return { d, u };
  }
  async function session() {
    const { u } = await current();
    return u ? { access_token: 'demo', token_type: 'demo', user: publicUser(u) } : null;
  }
  async function requireAdmin() {
    const { d, u } = await current();
    if (!u || u.role !== 'admin') throw new Error('Nur für Admins.');
    return { d, me: u };
  }
  const findUser = (d, id) => {
    const u = d.users.find((x) => x.id === id);
    if (!u) throw new Error('Konto nicht gefunden.');
    return u;
  };

  return {
    demo: true,
    auth: {
      getSession: async () => ({ data: { session: await session() }, error: null }),
      onAuthStateChange(fn) { subs.add(fn); return { data: { subscription: { unsubscribe: () => subs.delete(fn) } } }; },

      async signUp({ email, password, options }) {
        const d = await db();
        if (d.users.some((u) => u.email === email.trim().toLowerCase())) return fail('User already registered');
        const u = await makeUser({ email, password, firstName: options?.data?.first_name, lastName: options?.data?.last_name });
        u.lastLogin = Date.now();
        d.users.push(u);
        writeDb(d);
        setSession(u);
        const s = await session();
        emit('SIGNED_IN', s);
        return { data: { user: s.user, session: s }, error: null }; // Demo: keine Bestätigungs-E-Mail nötig
      },

      async signInWithPassword({ email, password }) {
        const d = await db();
        const u = d.users.find((x) => x.email === email.trim().toLowerCase());
        if (!u || (await hash(password, u.salt)) !== u.pw) return fail('Invalid login credentials');
        if (u.disabled) return fail('Account disabled');
        u.lastLogin = Date.now();
        writeDb(d);
        setSession(u);
        const s = await session();
        emit('SIGNED_IN', s);
        return { data: { user: s.user, session: s }, error: null };
      },

      async signOut() { setSession(null); emit('SIGNED_OUT', null); return { error: null }; },

      async resetPasswordForEmail(email) {
        const d = await db();
        const u = d.users.find((x) => x.email === email.trim().toLowerCase() && !x.disabled);
        d.recovery = u ? { userId: u.id, exp: Date.now() + 3600e3 } : null;
        writeDb(d);
        return { data: {}, error: null }; // verrät nicht, ob es das Konto gibt
      },

      async updateUser({ password, data }) {
        const { d, u } = await current();
        if (!u) return fail('Nicht angemeldet');
        if (password) {
          if ((await hash(password, u.salt)) === u.pw) return fail('New password should be different from the old password.');
          u.salt = newSalt();
          u.pw = await hash(password, u.salt);
        }
        if (data) u.meta = { ...u.meta, ...data };
        writeDb(d);
        const s = await session();
        emit('USER_UPDATED', s);
        return { data: { user: s.user }, error: null };
      },
    },

    from(table) {
      if (table !== 'user_data') throw new Error(`Unbekannte Tabelle ${table}`);
      return {
        select: () => ({
          eq: (_col, id) => ({
            maybeSingle: async () => {
              const { d, u } = await current();
              if (!u || (u.id !== id && u.role !== 'admin')) return fail('permission denied');
              return { data: d.data[id] ?? null, error: null };
            },
          }),
        }),
        async upsert(row) {
          const { d, u } = await current();
          if (!u || u.id !== row.user_id) return fail('permission denied'); // wie Row Level Security
          d.data[row.user_id] = { data: row.data, updated_at: row.updated_at };
          writeDb(d);
          return { error: null };
        },
      };
    },

    async rpc(name) {
      if (name !== 'delete_own_account') return fail(`Unbekannte Funktion ${name}`);
      const { d, u } = await current();
      if (!u) return fail('Nicht angemeldet');
      if (u.role === 'admin' && adminCount(d) <= 1) return fail('Der letzte Admin kann nicht gelöscht werden. Ernenne zuerst einen anderen Admin.');
      d.users = d.users.filter((x) => x.id !== u.id);
      delete d.data[u.id];
      writeDb(d);
      return { data: null, error: null };
    },

    /** Demo-Ersatz für den Link in der „Passwort vergessen“-E-Mail. */
    async openRecovery(email) {
      const d = await db();
      const u = d.users.find((x) => x.email === email.trim().toLowerCase());
      if (!d.recovery || !u || d.recovery.userId !== u.id || d.recovery.exp < Date.now()) return fail('Email link is invalid or has expired');
      d.recovery = null;
      writeDb(d);
      setSession(u);
      const s = await session();
      emit('PASSWORD_RECOVERY', s);
      return { data: { session: s }, error: null };
    },

    /** Verwaltung – nur für Admins. */
    admin: {
      async listUsers() {
        const { d } = await requireAdmin();
        return d.users.map((u) => ({
          ...publicUser(u),
          role: u.role,
          disabled: u.disabled,
          createdAt: u.createdAt,
          lastLogin: u.lastLogin,
          sessions: d.data[u.id]?.data?.sessions?.length ?? 0,
          clubs: d.data[u.id]?.data?.clubs?.length ?? 0,
          lastSync: d.data[u.id]?.updated_at ?? null,
        })).sort((a, b) => a.createdAt - b.createdAt);
      },
      async createUser({ firstName, lastName, email, password, role }) {
        const { d } = await requireAdmin();
        if (d.users.some((u) => u.email === email.trim().toLowerCase())) throw new Error('Für diese E-Mail gibt es schon ein Konto.');
        d.users.push(await makeUser({ email, password, firstName, lastName, role }));
        writeDb(d);
      },
      async setRole(id, role) {
        const { d } = await requireAdmin();
        if (!ROLES.includes(role)) throw new Error('Unbekannte Rolle.');
        const u = findUser(d, id);
        if (u.role === 'admin' && role !== 'admin' && adminCount(d) <= 1) throw new Error('Es muss mindestens ein Admin bleiben.');
        u.role = role;
        writeDb(d);
        emit('USER_UPDATED', await session());
      },
      async setDisabled(id, disabled) {
        const { d, me } = await requireAdmin();
        if (id === me.id) throw new Error('Du kannst dein eigenes Konto nicht sperren.');
        const u = findUser(d, id);
        if (disabled && u.role === 'admin' && adminCount(d) <= 1) throw new Error('Es muss mindestens ein Admin bleiben.');
        u.disabled = Boolean(disabled);
        writeDb(d);
      },
      async resetPassword(id, password) {
        const { d } = await requireAdmin();
        const u = findUser(d, id);
        u.salt = newSalt();
        u.pw = await hash(password, u.salt);
        writeDb(d);
      },
      async deleteUser(id) {
        const { d, me } = await requireAdmin();
        if (id === me.id) throw new Error('Dein eigenes Konto löschst du im Profil.');
        const u = findUser(d, id);
        if (u.role === 'admin' && adminCount(d) <= 1) throw new Error('Es muss mindestens ein Admin bleiben.');
        d.users = d.users.filter((x) => x.id !== id);
        delete d.data[id];
        writeDb(d);
      },
    },
  };
}
