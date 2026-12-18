/* Copa Madeiras — código compartilhado entre o site (index.html) e o overlay (overlay.html).
   Scripts clássicos: tudo aqui fica no escopo global da página. */
const ROUNDS = [1, 2, 3, 4];
const ROUND_NAMES = { 1: 'Oitavas', 2: 'Quartas', 3: 'Semifinal', 4: 'Final' };
const MATCHES_IN = { 1: 8, 2: 4, 3: 2, 4: 1 };
const STATUS = {
  pendente: { label: 'Em análise', cls: 'wait' },
  aprovado: { label: 'Confirmado', cls: 'ok' },
  reserva:  { label: 'Reserva', cls: 'res' },
  recusado: { label: 'Recusado', cls: 'no' },
  ausente:  { label: 'Ausente', cls: 'gray' },
};
const DEFAULT_SETTINGS = {
  name: 'Primeira Copa Madeiras 1v1',
  host: 'Raphael Madeiras',
  date: '2026-12-19',
  checkin: '19:00',
  checkinEnd: '19:45',
  start: '20:00',
  firstTo: 7,
  maxPlayers: 16,
  registrationsOpen: true,
  liveTiktok: '',
  liveYoutube: '',
  liveTwitch: 'https://www.twitch.tv/professormadeiras',
  discordInvite: 'https://discord.gg/czscH9uZS',   // servidor do Discord onde o campeonato acontece
  prizes: [
    { place: '1º lugar', prize: 'Skin de 1.500 V-Bucks' },
  ],
  rules: [
    'Check-in das 19h às 19h45: entre no site e toque em “Confirmar presença”. Quem não confirmar até 19h45 perde a vaga para o primeiro reserva online.',
    'As batalhas começam às 20h, na ordem da chave.',
    'Cada confronto é jogado num mapa privado de 1v1 com código fixo. Vence quem chegar primeiro a 7 vitórias.',
    'O Raphael cria a sala e convida os dois jogadores pelo nick do Fortnite, entrando como espectador para transmitir ao vivo. Confira se o seu nick está certo e fique de olho no convite.',
    'Mata-mata: quem perde está fora. Não tem disputa de 3º lugar.',
    'Ausência na hora do confronto = W.O. para o adversário. Na primeira rodada, a vaga pode ir para um reserva.',
    'Uma inscrição por pessoa. A organização pode recusar inscrições suspeitas.',
    'Os resultados são acompanhados ao vivo pela organização, e as decisões dela são finais. Respeito acima de tudo.',
  ],
};
const ft = (st) => Number(st?.firstTo) || 7;
const fmtLabel = (st) => `Primeiro a ${ft(st)} vitórias`;
const liveLinks = (st) => [
  ['TikTok', safeUrl(st.liveTiktok || st.live)],
  ['YouTube', safeUrl(st.liveYoutube)],
  ['Twitch', safeUrl(st.liveTwitch)],
].filter(([, u]) => u);
function checkinWindow(st) {
  if (!st.date) return null;
  return { open: new Date(`${st.date}T${st.checkin || '19:00'}:00`), close: new Date(`${st.date}T${st.checkinEnd || '19:45'}:00`), start: new Date(`${st.date}T${st.start || '20:00'}:00`) };
}

/* ------------------------------ helpers ------------------------------ */
const $ = (s, el = document) => el.querySelector(s);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const clean = (s, max = 40) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const handle = (s) => clean(s, 40).replace(/^@+/, '').replace(/[^A-Za-z0-9._]/g, '');
const initials = (n) => (String(n || '?').replace(/[^A-Za-zÀ-ÿ0-9]/g, '').slice(0, 2) || '?').toUpperCase();
const safeUrl = (u) => (/^https:\/\/[^\s]+$/i.test(String(u || '')) ? u : '');
const nextOf = (m) => m.round >= 4 ? null : { id: `r${m.round + 1}m${Math.ceil(m.slot / 2)}`, field: m.slot % 2 ? 'p1' : 'p2' };
// const avatarColor = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return ['#ee8a2a','#f6c24a','#45a565','#5aa9d6','#e0705a','#c79a5b'][x % 6]; };
function emptyMatches() {
  const list = [];
  for (const r of ROUNDS) for (let s = 1; s <= MATCHES_IN[r]; s++)
    list.push({ id: `r${r}m${s}`, round: r, slot: s, p1: null, p2: null, s1: null, s2: null, winner: null, wo: false, status: 'aguardando' });
  return list;
}
function uid() { return (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36)); }

function friendly(err) {
  const msg = String(err?.message || err || '');
  if (err?.code === '23505' || /duplicate key/i.test(msg)) {
    if (/user_id/i.test(msg)) return new Error('Você já tem uma inscrição — é uma por pessoa.');
    if (/nick/i.test(msg)) return new Error('Esse nick já está inscrito no campeonato.');
    return new Error('Esse registro já existe.');
  }
  if (err?.code === '42501' || /row-level security|permission/i.test(msg)) return new Error('Sem permissão para isso (as inscrições podem estar fechadas).');
  return new Error(msg || 'Erro inesperado.');
}


/* =========================================================================
   BACKEND 1 — MODO DEMONSTRAÇÃO (localStorage, um navegador só)
   ========================================================================= */
function makeDemoApi() {
  const KEY = 'copaMadeiras.demo.v4';
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* preview sem storage */ } },
  };
  const seedNames = ['ALEXANDRE PNEUS','AUGFALL','LUANA VITÓRIA','AIFFENER','MANDARIM','DARLLYSON','GOMES','FN.PEDRIN013','JOTAZIN','NATHAN','PACOTINHO','MATHEUS 1001','BEEFITINGBEE3325','FIRE MUSIC JR','FERNANDO999'];
  function seed() {
    const t0 = Date.now() - 86400000;
    const players = seedNames.map((n, i) => ({ id: 'p' + (i + 1), user_id: null, nick: n, tiktok: '', status: 'aprovado', checked_in: false, queue_pos: null, created_at: new Date(t0 + i * 60000).toISOString() }));
    players.push({ id: 'p16', user_id: 'demo-fan', nick: 'TOCO_DE_PINHO', tiktok: 'tocodepinho', status: 'pendente', checked_in: false, queue_pos: null, created_at: new Date().toISOString() });
    players.push({ id: 'p17', user_id: 'demo-fan2', nick: 'SERRAELETRICA', tiktok: '', status: 'reserva', checked_in: false, queue_pos: 1, created_at: new Date().toISOString() });
    players.push({ id: 'p18', user_id: 'demo-fan3', nick: 'LASCA.FN', tiktok: 'lasca.fn', status: 'reserva', checked_in: false, queue_pos: 2, created_at: new Date().toISOString() });
    const matches = emptyMatches();
    const r1 = matches.filter((m) => m.round === 1);
    seedNames.forEach((_, i) => { r1[Math.floor(i / 2)][i % 2 ? 'p2' : 'p1'] = 'p' + (i + 1); });
    return { settings: { ...DEFAULT_SETTINGS }, players, matches, contacts: { p16: { player_id: 'p16', discord: 'tocodepinho' } }, session: null };
  }
  let db = store.get() || seed();
  const listeners = new Set();
  const commit = () => { store.set(db); listeners.forEach((f) => f()); };
  // sincroniza abas do mesmo navegador (ex.: site + overlay na demo)
  addEventListener('storage', (e) => { if (e.key === KEY) { db = store.get() || db; listeners.forEach((f) => f()); } });
  const me = () => db.session;
  const requireAdmin = () => { if (!me()?.isAdmin) throw new Error('Só o admin pode fazer isso.'); };
  const isMod = () => !!me() && (db.moderators || []).some((m) => m.user_id === me().userId);
  const requireStaff = () => { if (!me()?.isAdmin && !isMod()) throw new Error('Só admin ou moderador pode fazer isso.'); };
  if (!db.moderators) db.moderators = [];
  const clone = (x) => JSON.parse(JSON.stringify(x));

  return {
    mode: 'demo',
    onChange(f) { listeners.add(f); },
    async getState() {
      const s = me();
      const visible = db.players.filter((p) => s?.isAdmin || ['aprovado', 'reserva', 'ausente'].includes(p.status) || (s && p.user_id === s.userId));
      return clone({
        settings: { ...DEFAULT_SETTINGS, ...db.settings },
        players: visible,
        matches: db.matches,
        contacts: s?.isAdmin ? db.contacts : {},
        me: { signedIn: !!s, userId: s?.userId || null, label: s?.label || '', isAdmin: !!s?.isAdmin, isModerator: !!s && (db.moderators || []).some((m) => m.user_id === s.userId), player: s ? db.players.find((p) => p.user_id === s.userId) || null : null },
      });
    },
    loginOptions() {
      return [
        { label: 'Entrar como admin (Rapha)', cls: '', go: () => { db.session = { userId: 'demo-admin', label: 'Rapha (admin)', isAdmin: true }; commit(); } },
        { label: 'Entrar como moderador', cls: 'dark', go: () => { db.session = { userId: 'demo-mod', label: 'Moderador', isAdmin: false }; if (!(db.moderators || []).some((m) => m.user_id === 'demo-mod')) (db.moderators = db.moderators || []).push({ user_id: 'demo-mod', email: 'moderador@exemplo.com' }); commit(); } },
        { label: 'Entrar como jogador A', cls: 'dark', go: () => { db.session = { userId: 'demo-user-a', label: 'Jogador A', isAdmin: false }; commit(); } },
        { label: 'Entrar como jogador B', cls: 'dark', go: () => { db.session = { userId: 'demo-user-b', label: 'Jogador B', isAdmin: false }; commit(); } },
      ];
    },
    async signOut() { db.session = null; commit(); },
    async register({ nick, tiktok, discord }) {
      const s = me(); if (!s) throw new Error('Faça login para se inscrever.');
      if (!db.settings.registrationsOpen && !s.isAdmin) throw new Error('As inscrições estão fechadas.');
      if (db.players.some((p) => p.user_id === s.userId)) throw new Error('Você já tem uma inscrição — é uma por pessoa.');
      if (db.players.some((p) => p.nick.toLowerCase() === nick.toLowerCase())) throw new Error('Esse nick já está inscrito no campeonato.');
      const p = { id: uid(), user_id: s.userId, nick, tiktok, status: 'pendente', checked_in: false, queue_pos: null, created_at: new Date().toISOString() };
      db.players.push(p); if (discord) db.contacts[p.id] = { player_id: p.id, discord };
      commit();
    },
    async checkIn() {
      const s = me(); const p = db.players.find((x) => x.user_id === s?.userId);
      if (!p || !['aprovado', 'reserva'].includes(p.status)) throw new Error('Só jogadores confirmados ou reservas fazem check-in.');
      const w = checkinWindow({ ...DEFAULT_SETTINGS, ...db.settings }), now = new Date();
      if (!w || now < w.open || now > w.close) throw new Error('O check-in só abre no dia do campeonato, na janela definida.');
      p.checked_in = true; commit();
    },
    async cancelRegistration(id) {
      const s = me(); const p = db.players.find((x) => x.id === id);
      if (!p || (!s?.isAdmin && (p.user_id !== s?.userId || p.status !== 'pendente'))) throw new Error('Não foi possível cancelar.');
      db.players = db.players.filter((x) => x.id !== id); delete db.contacts[id]; commit();
    },
    async addPlayer({ nick, tiktok, status, discord }) {
      requireAdmin();
      if (db.players.some((p) => p.nick.toLowerCase() === nick.toLowerCase())) throw new Error('Esse nick já está inscrito no campeonato.');
      const p = { id: uid(), user_id: null, nick, tiktok, status, checked_in: false, queue_pos: status === 'reserva' ? (Math.max(0, ...db.players.map((x) => x.queue_pos || 0)) + 1) : null, created_at: new Date().toISOString() };
      db.players.push(p); if (discord) db.contacts[p.id] = { player_id: p.id, discord }; commit();
    },
    async updatePlayers(patches) {
      requireStaff();
      for (const { id, ...patch } of patches) { const p = db.players.find((x) => x.id === id); if (p) Object.assign(p, patch); }
      commit();
    },
    async deletePlayer(id) {
      requireAdmin();
      db.players = db.players.filter((x) => x.id !== id); delete db.contacts[id];
      for (const m of db.matches) { for (const f of ['p1', 'p2', 'winner']) if (m[f] === id) m[f] = null; }
      commit();
    },
    async saveMatches(list) {
      requireStaff();
      for (const m of list) { const i = db.matches.findIndex((x) => x.id === m.id); if (i >= 0) db.matches[i] = { ...m }; }
      commit();
    },
    async saveSettings(data) { requireAdmin(); db.settings = { ...data }; commit(); },
    async resetDemo() { db = seed(); commit(); },
    async listModerators() { requireAdmin(); return clone(db.moderators || []); },
    async createInvite(playerId) {
      requireAdmin(); const p = db.players.find((x) => x.id === playerId);
      if (!p) throw new Error('Jogador não encontrado.'); if (p.user_id) throw new Error('Esse jogador já tem uma conta ligada.');
      const code = uid().replace(/-/g, '').slice(0, 32); db.invites = { ...(db.invites || {}), [code]: playerId };
      for (const [c, pid] of Object.entries(db.invites)) if (pid === playerId && c !== code) delete db.invites[c];
      commit(); return code;
    },
    async inviteInfo(code) { const pid = (db.invites || {})[code]; const p = pid && db.players.find((x) => x.id === pid && !x.user_id); return p ? { nick: p.nick } : null; },
    async claimInvite(code) {
      const s = me(); if (!s) throw new Error('Entre com sua conta para aceitar o convite.');
      const pid = (db.invites || {})[code]; const p = pid && db.players.find((x) => x.id === pid && !x.user_id);
      if (!p) throw new Error('Convite inválido ou já usado. Peça um novo para a organização.');
      if (db.players.some((x) => x.user_id === s.userId)) throw new Error('Sua conta já está ligada a outro jogador.');
      p.user_id = s.userId; delete db.invites[code]; commit(); return p.nick;
    },
    async addModerator(email) {
      requireAdmin(); const e = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Informe um e-mail válido.');
      if (!(db.moderators || []).some((m) => m.email === e)) (db.moderators = db.moderators || []).push({ user_id: 'demo-' + e, email: e });
      commit();
    },
    async removeModerator(id) { requireAdmin(); db.moderators = (db.moderators || []).filter((m) => m.user_id !== id); commit(); },
  };
}

/* =========================================================================
   BACKEND 2 — NEON (Data API + Managed Better Auth)
   Sem tempo real nativo: a página consulta o banco de tempos em tempos.
   No dia do campeonato a consulta é rápida; fora dele é bem espaçada,
   para o banco poder "dormir" (scale to zero) e não gastar a cota grátis.
   ========================================================================= */
const LIVE_MODE = !!(CONFIG.neonDataApiUrl && CONFIG.neonAuthUrl);
async function makeApi() { return LIVE_MODE ? makeNeonApi() : makeDemoApi(); }
const NEON_SDK = 'https://esm.sh/@neon/neon-js@0.10.2/supabase';
async function makeNeonApi() {
  const { createClient } = await import(NEON_SDK);
  const sb = createClient({
    auth: { url: CONFIG.neonAuthUrl, allowAnonymous: true },
    dataApi: { url: CONFIG.neonDataApiUrl },
  });
  const listeners = new Set(); let t, lastSettings = null, lastUserId = null, recheckT;
  const ping = () => { clearTimeout(t); t = setTimeout(() => listeners.forEach((f) => f()), 150); };
  const isOverlay = typeof IS_OVERLAY !== 'undefined' && IS_OVERLAY;
  function pollMs() {
    const w = checkinWindow({ ...DEFAULT_SETTINGS, ...(lastSettings || {}) }), now = Date.now();
    const eventTime = !!w && now > +w.open - 3600e3 && now < +w.start + 6 * 3600e3;
    if (isOverlay) return eventTime ? 2000 : 10000;          // overlay só fica aberto durante a live
    if (document.hidden) return 0;                           // aba escondida: pausa
    if (typeof IS_CONTROL !== 'undefined' && IS_CONTROL) return eventTime ? 3000 : 15000;  // mesa de controle
    return eventTime ? 5000 : 6 * 60e3;                      // site: 5 s no dia, 6 min fora dele
  }
  (function loop() { const ms = pollMs(); setTimeout(() => { if (pollMs()) ping(); loop(); }, ms || 5000); })();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
  sb.auth.onAuthStateChange(() => ping());
  const must = ({ data, error }) => { if (error) throw friendly(error); return data; };
  const currentUser = async () => { try { return (await sb.auth.getSession()).data?.session?.user || null; } catch { return null; } };
  const providerLabel = { discord: 'Entrar com Discord', google: 'Entrar com Google', github: 'Entrar com GitHub' };
  const providerCls = { discord: 'discord', google: 'google', github: 'dark' };
  const done = (x) => { ping(); return x; };

  return {
    mode: 'live',
    onChange(f) { listeners.add(f); },
    async getState() {
      const user = await currentUser();
      const [s, p, m] = await Promise.all([
        sb.from('settings').select('data').eq('id', 1).maybeSingle(),
        sb.from('players').select('*').order('created_at'),
        sb.from('matches').select('*'),
      ]);
      const players = must(p) || [];
      let isAdmin = false, isModerator = false; const contacts = {};
      if (user) {
        const [r, rm] = await Promise.all([sb.rpc('is_admin'), sb.rpc('is_moderator')]);
        if (r.error) console.warn('[copa] is_admin falhou:', r.error);
        isAdmin = r.data === true; isModerator = rm.data === true;
        const c = await sb.from('player_contacts').select('*');
        (c.data || []).forEach((x) => (contacts[x.player_id] = x));
      }
      lastSettings = must(s)?.data || {};
      // Logo após carregar/entrar, o token do login pode ainda não ter chegado ao Data API
      // (o banco responde como visitante). Confere de novo em instantes, uma vez por login.
      if (user && user.id !== lastUserId) { lastUserId = user.id; clearTimeout(recheckT); recheckT = setTimeout(ping, 1500); setTimeout(ping, 5000); }
      if (!user) lastUserId = null;
      const meta = user?.user_metadata || {};
      const ms = must(m) || [];
      return {
        settings: { ...DEFAULT_SETTINGS, ...lastSettings },
        players,
        matches: ms.length ? ms : emptyMatches(),
        contacts,
        me: { signedIn: !!user, userId: user?.id || null, label: meta.displayName || meta.full_name || meta.name || user?.email || 'Você', isAdmin, isModerator, player: user ? players.find((x) => x.user_id === user.id) || null : null },
      };
    },
    loginOptions() {
      return CONFIG.loginProviders.map((pv) => ({
        label: providerLabel[pv] || pv, cls: providerCls[pv] || 'dark',
        go: () => sb.auth.signInWithOAuth({ provider: pv, options: { redirectTo: location.href.split('#')[0] } }),
      }));
    },
    async signOut() { await sb.auth.signOut(); ping(); },
    // Diagnóstico: no console do navegador, rode  await api.debug()
    async debug() {
      const ses = (await sb.auth.getSession()).data?.session || null;
      let jwt = null; try { jwt = JSON.parse(atob(String(ses?.access_token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch {}
      const adm = await sb.rpc('is_admin');
      const mine = ses ? await sb.from('admins').select('*') : null;
      return { logado: !!ses, userId: ses?.user?.id || null, email: ses?.user?.email || null, jwtSub: jwt?.sub ?? null, jwtRole: jwt?.role ?? null, jwtExp: jwt?.exp ?? null,
        is_admin: { data: adm.data, error: adm.error }, admins_visiveis: mine && { data: mine.data, error: mine.error } };
    },
    async register({ nick, tiktok, discord }) {
      const user = await currentUser(); if (!user) throw new Error('Faça login para se inscrever.');
      const p = must(await sb.from('players').insert({ user_id: user.id, nick, tiktok }).select().single());
      if (discord) must(await sb.from('player_contacts').insert({ player_id: p.id, user_id: user.id, discord }));
      done();
    },
    async cancelRegistration(id) { done(must(await sb.from('players').delete().eq('id', id))); },
    async checkIn() { done(must(await sb.rpc('self_checkin'))); },
    async addPlayer({ nick, tiktok, status, discord }) {
      const all = must(await sb.from('players').select('queue_pos'));
      const queue_pos = status === 'reserva' ? Math.max(0, ...all.map((x) => x.queue_pos || 0)) + 1 : null;
      const p = must(await sb.from('players').insert({ nick, tiktok, status, queue_pos }).select().single());
      if (discord) must(await sb.from('player_contacts').insert({ player_id: p.id, discord }));
      done();
    },
    async updatePlayers(patches) {
      for (const { id, ...patch } of patches) must(await sb.from('players').update(patch).eq('id', id));
      done();
    },
    async deletePlayer(id) {
      const ms = must(await sb.from('matches').select('*').or(`p1.eq.${id},p2.eq.${id},winner.eq.${id}`));
      for (const m of ms) for (const f of ['p1', 'p2', 'winner']) if (m[f] === id) m[f] = null;
      for (const m of ms) must(await sb.from('matches').update({ p1: m.p1, p2: m.p2, winner: m.winner }).eq('id', m.id));
      done(must(await sb.from('players').delete().eq('id', id)));
    },
    // update linha a linha (o moderador pode atualizar, mas não inserir)
    async saveMatches(list) {
      for (const { id, ...m } of list) must(await sb.from('matches').update({ p1: m.p1, p2: m.p2, s1: m.s1, s2: m.s2, winner: m.winner, wo: !!m.wo, status: m.status }).eq('id', id));
      done();
    },
    async listModerators() { return must(await sb.rpc('list_moderators')) || []; },
    async createInvite(playerId) { return must(await sb.rpc('create_invite', { p_player_id: playerId })); },
    async inviteInfo(code) { const r = await sb.rpc('invite_info', { p_code: code }); return (r.data || [])[0] || null; },
    async claimInvite(code) { const n = must(await sb.rpc('claim_invite', { p_code: code })); done(); return n; },
    async addModerator(email) { must(await sb.rpc('add_moderator', { p_email: String(email || '').trim() })); done(); },
    async removeModerator(id) { must(await sb.rpc('remove_moderator', { p_user_id: id })); done(); },
    async saveSettings(data) { done(must(await sb.from('settings').upsert({ id: 1, data }))); },
  };
}

/* =========================================================================
   ESTADO + LÓGICA DO CHAVEAMENTO
   ========================================================================= */
let api, S = null;
const byId = () => Object.fromEntries((S?.players || []).map((p) => [p.id, p]));
const approved = () => S.players.filter((p) => p.status === 'aprovado');
const reserves = () => S.players.filter((p) => p.status === 'reserva').sort((a, b) => (a.queue_pos ?? 1e9) - (b.queue_pos ?? 1e9) || a.created_at.localeCompare(b.created_at));
const pending = () => S.players.filter((p) => p.status === 'pendente').sort((a, b) => a.created_at.localeCompare(b.created_at));
const nextQueuePos = () => Math.max(0, ...S.players.map((p) => p.queue_pos || 0)) + 1;

/* Edita um mapa de partidas em memória e devolve só as que mudaram. */
function bracketEditor() {
  const map = Object.fromEntries(S.matches.map((m) => [m.id, { ...m }]));
  const changed = new Set();
  function setSlot(id, field, playerId) {
    const m = map[id]; if (!m || m[field] === (playerId || null)) return;
    m[field] = playerId || null; changed.add(id);
    if (m.winner || m.s1 != null || m.s2 != null || m.status === 'finalizada') {
      const had = m.winner;
      Object.assign(m, { winner: null, s1: null, s2: null, wo: false, status: 'aguardando' });
      const n = nextOf(m); if (n && had) setSlot(n.id, n.field, null);
    }
  }
  function setWinner(id, winnerId, wo = false) {
    const m = map[id]; m.winner = winnerId || null; m.wo = !!(winnerId && wo);
    m.status = winnerId ? 'finalizada' : 'aguardando'; changed.add(id);
    const n = nextOf(m); if (n) setSlot(n.id, n.field, winnerId || null);
  }
  function patch(id, p) { Object.assign(map[id], p); changed.add(id); }
  function reset() { for (const id in map) { if (map[id].round > 1) Object.assign(map[id], { p1: null, p2: null }); Object.assign(map[id], { s1: null, s2: null, winner: null, wo: false, status: 'aguardando' }); changed.add(id); } }
  const list = () => [...changed].map((id) => map[id]);
  return { map, setSlot, setWinner, patch, reset, list };
}

const matchOrder = (a, b) => a.round - b.round || a.slot - b.slot;
const isStaff = () => !!(S?.me?.isAdmin || S?.me?.isModerator);
const nextReserve = () => reserves().find((p) => p.checked_in) || reserves()[0];
function upcoming(n = 2) {
  return S.matches.filter((m) => !m.winner && m.status !== 'ao_vivo' && m.p1 && m.p2).sort(matchOrder).slice(0, n);
}
async function refresh() {
  try { S = await api.getState(); render(); }
  catch (e) { console.error(e); toast('Não consegui carregar os dados: ' + (e?.message || e), true); }
}


