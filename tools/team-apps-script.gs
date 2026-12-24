/**
 * Marvels — لوحة تاسكات التيم (الباك إند على Google Sheet)
 * ---------------------------------------------------------
 * 1. اعمل Google Sheet جديد (مثلاً «Marvels — تاسكات التيم») ← Extensions ← Apps Script
 *    وامسح اللي في المحرر والصق الملف ده كله.
 * 2. غيّر TEAM_KEY لكلمة سر التيم، وOWNER_KEY لكلمة سرك إنت (هي اللي بتفتح صفحة «عملاء جدد»).
 *    خليهم طوال ومختلفين، ومتحطهمش في أي مكان عام.
 *    من Project Settings فعّل «Show appsscript.json» وحط فيه نفس محتوى MANIFEST اللي تحت
 *    (صلاحيات محدودة: الشيت ده بس + الملفات اللي السكريبت بيعملها — جوجل بيمنع الصلاحيات الكاملة).
 * 3. من فوق اختار الدالة importInitialData ← Run مرة واحدة، ووافق على الصلاحيات (Sheets + Drive).
 *    دي بتدخّل التيم والتاسكات الحالية.
 * 4. Deploy ← New deployment ← Web app:
 *      Execute as: Me      Who has access: Anyone
 *    وانسخ لينك الـWeb app (بيبدأ بـ https://script.google.com/macros/s/…).
 * 5. حطه في لوحة تحكم الموقع ← التواصل والإعدادات ← «لينك لوحة التيم».
 *
 * اللوحة على: marvels-digital.com/admin/team.html  (مش متلينكة في الموقع، ومخفية عن جوجل، ومقفولة بكلمة السر).
 * لو غيّرت الكود بعد كده: Deploy ← Manage deployments ← Edit ← Version: New version.
 */
const TEAM_KEY = 'CHANGE-ME-team-password';
const OWNER_KEY = 'CHANGE-ME-owner-password';
const MAX_UPLOAD_MB = 25;
const FOLDER_NAME = 'Marvels — مرفقات التاسكات';

const SCHEMA = {
  members:   { sheet: 'التيم',     cols: ['id', 'name', 'role', 'created'] },
  tasks:     { sheet: 'التاسكات',  cols: ['id', 'title', 'assignee', 'client', 'priority', 'due', 'status', 'notes', 'refLink', 'contentLink', 'visualLink', 'files', 'edits', 'created', 'doneAt', 'updated'] },
  prospects: { sheet: 'عملاء جدد', cols: ['id', 'name', 'stage', 'contact', 'notes', 'tasks', 'created', 'updated'], owner: true },
};
const LABELS = {
  id: 'ID', name: 'الاسم', role: 'الدور', created: 'اتعمل', title: 'التاسك', assignee: 'المسؤول (ID)', client: 'العميل',
  priority: 'الأولوية', due: 'التسليم', status: 'الحالة', notes: 'التفاصيل', refLink: 'لينك الريفرنس', contentLink: 'لينك الكونتنت',
  visualLink: 'لينك الشغل الخلصان', files: 'المرفقات', edits: 'التعديلات', doneAt: 'خلص في', updated: 'آخر تعديل',
  stage: 'المرحلة', contact: 'التواصل', tasks: 'التاسكات',
};
const JSON_COLS = ['files', 'edits', 'tasks'];
const NUM_COLS = ['created', 'doneAt', 'updated'];

function role_(k) {
  k = String(k || '');
  if (!k) return null;
  if (OWNER_KEY.indexOf('CHANGE-ME') !== 0 && k === OWNER_KEY) return 'owner';
  if (TEAM_KEY.indexOf('CHANGE-ME') !== 0 && k === TEAM_KEY) return 'team';
  return null;
}

function sheet_(name) {
  const s = SCHEMA[name];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(s.sheet);
  if (!sh) {
    sh = ss.insertSheet(s.sheet);
    sh.appendRow(s.cols.map(c => LABELS[c] || c));
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, s.cols.length).setFontWeight('bold').setBackground('#12324A').setFontColor('#ffffff');
    sh.setRightToLeft(true);
  }
  return sh;
}

function cell_(c, v) {
  if (JSON_COLS.indexOf(c) >= 0) return "'" + JSON.stringify(Array.isArray(v) ? v : []).slice(0, 45000);
  if (v === null || v === undefined || v === '') return '';
  if (NUM_COLS.indexOf(c) >= 0) return Number(v) || '';
  return "'" + String(v).slice(0, 5000);   // يمنع تنفيذ الصيغ ويخلي التواريخ نص
}

function read_(name) {
  const s = SCHEMA[name], sh = sheet_(name), n = sh.getLastRow();
  if (n < 2) return [];
  const vals = sh.getRange(2, 1, n - 1, s.cols.length).getValues();
  const out = [];
  vals.forEach(r => {
    if (r[0] === '' || r[0] === null) return;
    const o = {};
    s.cols.forEach((c, i) => {
      let x = r[i];
      if (x instanceof Date) x = Utilities.formatDate(x, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      if (JSON_COLS.indexOf(c) >= 0) { try { x = x ? JSON.parse(x) : []; } catch (e) { x = []; } }
      else if (NUM_COLS.indexOf(c) >= 0) x = x === '' ? null : Number(x);
      else x = x === null ? '' : String(x);
      o[c] = x;
    });
    out.push(o);
  });
  return out;
}

function rowOf_(sh, id) {
  const n = sh.getLastRow();
  if (n < 2) return -1;
  const ids = sh.getRange(2, 1, n - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === id) return i + 2;
  return -1;
}

function write_(name, id, data) {
  const s = SCHEMA[name], sh = sheet_(name);
  const row = s.cols.map(c => c === 'id' ? "'" + id : c === 'updated' ? Date.now() : cell_(c, data[c]));
  const r = rowOf_(sh, id);
  if (r > 0) sh.getRange(r, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
}

function del_(name, id) {
  const sh = sheet_(name), r = rowOf_(sh, id);
  if (r > 0) sh.deleteRow(r);
}

function folderId_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { Drive.Files.get(id, { fields: 'id,trashed' }); return id; } catch (e) {} }
  const f = Drive.Files.create({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }, null, { fields: 'id' });
  props.setProperty('FOLDER_ID', f.id);
  return f.id;
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'bad_request' }); }
  let role = role_(b.key);
  if (!role) { const c = clientByKey_(b.key); if (c) { role = 'client'; b._client = c.client; } }
  if (!role) return json_({ ok: false, error: 'unauthorized' });
  const a = b.action;
  if (role === 'client' && a !== 'ads_load') return json_({ ok: false, error: 'unauthorized' });
  if (String(a).indexOf('ads_') === 0) return adsHandle_(b, role);

  if (a === 'load') {
    const out = { ok: true, role: role, members: read_('members'), tasks: read_('tasks') };
    if (role === 'owner') out.prospects = read_('prospects');
    return json_(out);
  }

  if (a === 'set' || a === 'del') {
    const s = SCHEMA[b.col];
    if (!s) return json_({ ok: false, error: 'bad_request' });
    if (s.owner && role !== 'owner') return json_({ ok: false, error: 'unauthorized' });
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(b.id || ''))) return json_({ ok: false, error: 'bad_request' });
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      if (a === 'set') write_(b.col, String(b.id), b.data || {});
      else del_(b.col, String(b.id));
    } finally { lock.releaseLock(); }
    return json_({ ok: true });
  }

  if (a === 'upload') {
    const bytes = Utilities.base64Decode(String(b.data || ''));
    if (!bytes.length) return json_({ ok: false, error: 'bad_request' });
    if (bytes.length > MAX_UPLOAD_MB * 1024 * 1024) return json_({ ok: false, error: 'too_big' });
    const name = String(b.name || 'file').replace(/[\\/]/g, '-').slice(0, 120);
    const mime = String(b.mime || 'application/octet-stream');
    const f = Drive.Files.create({ name: name, parents: [folderId_()], mimeType: mime }, Utilities.newBlob(bytes, mime, name), { fields: 'id,name,mimeType,webViewLink' });
    try { Drive.Permissions.create({ role: 'reader', type: 'anyone' }, f.id); } catch (x) {}
    return json_({ ok: true, url: f.webViewLink || ('https://drive.google.com/file/d/' + f.id + '/view'), name: f.name, mime: f.mimeType });
  }

  return json_({ ok: false, error: 'bad_request' });
}

function doGet() {
  return json_({ ok: true, service: 'marvels-team-tasks' });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** شغّلها مرة واحدة بس — بتدخّل التيم والتاسكات الحالية لو الشيت فاضي. */
function setupFolder() { Logger.log('فولدر المرفقات: https://drive.google.com/drive/folders/' + folderId_()); }

function importInitialData() {
  if (read_('members').length || read_('tasks').length) { Logger.log('الشيت فيه بيانات بالفعل — ما دخلتش حاجة.'); return; }
  SEED_MEMBERS.forEach(m => write_('members', m.id, m));
  SEED_TASKS.forEach(t => write_('tasks', t.id, t));
  sheet_('prospects');
  folderId_();
  Logger.log('تمام: ' + SEED_MEMBERS.length + ' أعضاء و' + SEED_TASKS.length + ' تاسك.');
}

/* MANIFEST (appsscript.json):
{
  "timeZone": "Africa/Cairo",
  "dependencies": { "enabledAdvancedServices": [{ "userSymbol": "Drive", "serviceId": "drive", "version": "v3" }] },
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "oauthScopes": ["https://www.googleapis.com/auth/spreadsheets.currentonly", "https://www.googleapis.com/auth/drive.file"],
  "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" }
}
*/

const SEED_MEMBERS = [{"id": "m-ayed","name": "عايد","role": "Team lead","created": 1796464800001},{"id": "m-habiba","name": "حبيبة","role": "كونتنت كريتور","created": 1796464800002},{"id": "m-abdelrahman","name": "عبد الرحمن","role": "ديزاينر","created": 1796464800003},{"id": "m-islam","name": "إسلام","role": "ميديا باير","created": 1796464800004},{"id": "m-video","name": "فيديو إيديتور","role": "لسه هيتعين","created": 1796464800005},{"id": "m-social","name": "سوشيال ميديا","role": "لسه هيتعين","created": 1796464800006}];
const SEED_TASKS = [
 {
  "id": "c1",
  "assignee": "m-habiba",
  "client": "داون تاون",
  "created": 1796464800000,
  "doneAt": 1796896800000,
  "due": "2026-12-10",
  "status": "done",
  "notes": "قسم: كونتنت · نوع: كالندر · اللينك: Down Town Clinics Dec. 2026 Calendar",
  "priority": "mid",
  "title": "خطة محتوى داون تاون (كالندر ديسمبر)"
 },
 {
  "id": "c2",
  "assignee": "m-habiba",
  "client": "داون تاون",
  "created": 1796724000000,
  "doneAt": null,
  "due": "2026-12-13",
  "status": "todo",
  "notes": "قسم: كونتنت · نوع: كالندر",
  "priority": "mid",
  "title": "خطة الستوريز"
 },
 {
  "id": "c3",
  "assignee": "m-habiba",
  "client": "داون تاون",
  "created": 1796896800000,
  "doneAt": null,
  "due": "2026-12-17",
  "status": "todo",
  "notes": "قسم: كونتنت · نوع: كالندر",
  "priority": "mid",
  "title": "خطة التصوير بالديراكشن لشهر 1"
 },
 {
  "id": "v1",
  "assignee": "m-abdelrahman",
  "client": "داون تاون",
  "created": 1796637600000,
  "doneAt": 1796724000000,
  "due": "2026-12-08",
  "status": "done",
  "notes": "قسم: فيجوالز · Moodboard",
  "priority": "mid",
  "title": "Moodboard عيادات داون تاون"
 },
 {
  "id": "v2",
  "assignee": "m-abdelrahman",
  "client": "داون تاون",
  "created": 1796637600000,
  "doneAt": 1796724000000,
  "due": "2026-12-08",
  "status": "done",
  "notes": "قسم: فيجوالز · Static · التخصص: Gyne doctors · لينك الفيجوال: doctors",
  "priority": "mid",
  "title": "تصميمات التابلت — دكاترة النسا"
 },
 {
  "id": "v3",
  "assignee": "m-abdelrahman",
  "client": "داون تاون",
  "created": 1796724000000,
  "doneAt": 1796724000000,
  "due": "2026-12-08",
  "status": "done",
  "notes": "قسم: فيجوالز · Thumbnail · لينك الفيجوال: thumbnails",
  "priority": "mid",
  "title": "ثامبنيلز الأسنان"
 },
 {
  "id": "v4",
  "assignee": "m-abdelrahman",
  "client": "درة القاضي",
  "created": 1796810400000,
  "doneAt": null,
  "due": "2026-12-10",
  "status": "todo",
  "notes": "قسم: فيجوالز · Static",
  "priority": "mid",
  "title": "تمبلت عرض رأس السنة"
 },
 {
  "id": "v5",
  "assignee": "m-abdelrahman",
  "client": "داون تاون",
  "created": 1796896800000,
  "doneAt": null,
  "due": "2026-12-12",
  "status": "todo",
  "notes": "قسم: فيجوالز · Static · Derma & Dental",
  "priority": "mid",
  "title": "تمبلت صور قبل وبعد للتجميل والأسنان (للاعتماد وبعدها باقي الصور)"
 },
 {
  "id": "v6",
  "assignee": "m-abdelrahman",
  "client": "داون تاون",
  "created": 1796896800000,
  "doneAt": null,
  "due": "2026-12-12",
  "status": "todo",
  "notes": "قسم: فيجوالز · Static",
  "priority": "mid",
  "title": "ديزاين الشاشة لتوزيع الأدوار بالأقسام"
 },
 {
  "id": "v7",
  "assignee": "m-abdelrahman",
  "client": "داون تاون",
  "created": 1796896800000,
  "doneAt": null,
  "due": "2026-12-12",
  "status": "todo",
  "notes": "قسم: فيجوالز · المرجع: Downtown Clinic Dec 2026 Statics · الكونتنت: Down Town Clinics Dec. 2026 Calendar",
  "priority": "mid",
  "title": "تصميم الكونتنت بلان (Static، كاروسيل، ثامبنيل)"
 },
 {
  "id": "e1",
  "assignee": "m-video",
  "client": "داون تاون",
  "created": 1796896800000,
  "doneAt": null,
  "due": "",
  "status": "todo",
  "notes": "قسم: فيديو إيديتنج",
  "priority": "mid",
  "title": "فيديو قسم النسا والتوليد: الفريق والتخصصات والخدمات وقوة الفريق"
 },
 {
  "id": "e2",
  "assignee": "m-video",
  "client": "داون تاون",
  "created": 1796896800000,
  "doneAt": null,
  "due": "",
  "status": "todo",
  "notes": "قسم: فيديو إيديتنج",
  "priority": "mid",
  "title": "فيديو قسم تعديل السلوك مع الجلسات والأطفال"
 },
 {
  "id": "s1",
  "assignee": "m-social",
  "client": "داون تاون",
  "created": 1796896800000,
  "doneAt": null,
  "due": "",
  "status": "todo",
  "notes": "قسم: سوشيال ميديا · Video selection from drive",
  "priority": "mid",
  "title": "قائمة فيديوهات لشاشات أماكن الانتظار (الأسنان والتجميل)"
 },
 {
  "id": "s2",
  "assignee": "m-social",
  "client": "",
  "created": 1796896800000,
  "doneAt": null,
  "due": "",
  "status": "todo",
  "notes": "قسم: سوشيال ميديا",
  "priority": "mid",
  "title": "مراجعة الأكونتات (هايلايتس، ستوريز، بايو، ديسبلاي)"
 }
];

/* ================= بيرفورمانس الميديا باينج =================
 * Meta بيتسحب من متصفح صاحب الحساب وهو فاتح صفحة الداشبورد (admin/ads.html)، والتوكن متخزن في متصفحه بس.
 * شغّل seedAdsAccounts مرة واحدة.
 * TikTok / Snapchat / Google: إدخال يدوي من الصفحة.
 */
SCHEMA.adsAccounts = { sheet: 'الأكاونتات', cols: ['id', 'name', 'client', 'platform', 'type', 'adAccountId', 'currency', 'active', 'created', 'backfilled'], owner: true };
SCHEMA.adsPerf = { sheet: 'الأداء', cols: ['id', 'date', 'platform', 'accountId', 'campaign', 'adset', 'ad', 'spend', 'messages', 'leads', 'orders', 'revenue', 'source', 'updated'] };
SCHEMA.adsClients = { sheet: 'دخول العملاء', cols: ['id', 'client', 'key', 'active', 'created'], owner: true };
function clientByKey_(k) {
  k = String(k || '').trim();
  if (k.length < 6) return null;
  return read_('adsClients').find(c => c.key === k && c.active !== 'no') || null;
}
SCHEMA.adsBookings = { sheet: 'الحجوزات', cols: ['id', 'date', 'accountId', 'campaign', 'bookings', 'attended', 'note', 'updated'] };
['spend', 'messages', 'leads', 'orders', 'revenue', 'bookings', 'attended'].forEach(c => NUM_COLS.push(c));
SCHEMA.adsPlans = { sheet: 'خطة الميديا', cols: ['id', 'accountId', 'month', 'budget', 'cpl', 'cpm', 'rate', 'roas', 'warn', 'crit', 'defaultCap', 'services', 'caps', 'updated', 'by', 'leadsTarget'] };
['budget', 'cpl', 'cpm', 'rate', 'roas', 'warn', 'crit', 'defaultCap', 'leadsTarget'].forEach(c => NUM_COLS.push(c));
['services', 'caps'].forEach(c => JSON_COLS.push(c));
Object.assign(LABELS, { platform: 'المنصة', type: 'النوع', adAccountId: 'Ad Account ID', currency: 'العملة', active: 'شغال', date: 'التاريخ',
  accountId: 'الأكاونت (ID)', campaign: 'الكامبين', adset: 'الأدسيت', ad: 'الإعلان', spend: 'السبند', messages: 'مسدجات', leads: 'ليدز',
  orders: 'أوردرات', revenue: 'المبيعات', source: 'المصدر', bookings: 'حجوزات', attended: 'حضور', note: 'ملاحظة' });


function adsHandle_(b, role) {
  const a = b.action, p = PropertiesService.getScriptProperties();
  if (a === 'ads_load') {
    const from = String(b.from || '0000-00-00'), to = String(b.to || '9999-99-99');
    const inR = r => r.date >= from && r.date <= to;
    const sb = sheetBookings_();
    let accts = read_('adsAccounts'), keep = () => true;
    if (role === 'client') { accts = accts.filter(x => x.client === b._client && x.active !== 'no'); const ids = {}; accts.forEach(x => { ids[x.id] = 1; }); keep = r => !!ids[r.accountId]; }
    return json_({ ok: true, role: role, plans: role === 'client' ? [] : read_('adsPlans'), metaToken: role === 'client' ? undefined : (p.getProperty('META_TOKEN') || ''), client: b._client || '', clients: role === 'owner' ? read_('adsClients') : [], accounts: accts, perf: read_('adsPerf').filter(r => inR(r) && keep(r)).concat(sb.perf.filter(r => inR(r) && keep(r))), bookings: read_('adsBookings').filter(r => inR(r) && keep(r)).concat(sb.bookings.filter(r => inR(r) && keep(r))), sources: role === 'client' ? {} : sb.status,
      meta: { last: JSON.parse(p.getProperty('META_LAST_SYNC') || 'null') } });
  }
  if (a === 'ads_refresh') { CacheService.getScriptCache().remove('sheet_bookings_v2'); return json_({ ok: true }); }
  if (a === 'ads_token') {
    if (role !== 'owner') return json_({ ok: false, error: 'unauthorized' });
    const tk = String(b.token || '').trim();
    if (tk) p.setProperty('META_TOKEN', tk); else p.deleteProperty('META_TOKEN');
    return json_({ ok: true });
  }
  if (a === 'ads_filled') {
    if (role !== 'owner' && role !== 'team') return json_({ ok: false, error: 'unauthorized' });
    const ids = {}; (Array.isArray(b.ids) ? b.ids : []).forEach(x => { ids[String(x)] = 1; });
    read_('adsAccounts').filter(x => ids[x.id]).forEach(x => { const v = Object.assign({}, x, { backfilled: 'yes' }); delete v.id; write_('adsAccounts', x.id, v); });
    return json_({ ok: true });
  }
  if (a === 'ads_bulk') {
    if (role !== 'owner' && role !== 'team') return json_({ ok: false, error: 'unauthorized' });
    const rows = (Array.isArray(b.rows) ? b.rows : []).filter(r => r && /^[A-Za-z0-9_-]{1,60}$/.test(String(r.id || '')));
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { bulkUpsert_('adsPerf', rows); } finally { lock.releaseLock(); }
    if (b.done) p.setProperty('META_LAST_SYNC', JSON.stringify({ at: Date.now(), rows: Number(b.total) || rows.length, errors: (Array.isArray(b.errors) ? b.errors : []).slice(0, 20).map(String) }));
    return json_({ ok: true, n: rows.length });
  }
  return json_({ ok: false, error: 'bad_request' });
}

function bulkUpsert_(name, rows) {
  if (!rows.length) return;
  const s = SCHEMA[name], sh = sheet_(name), n = sh.getLastRow(), W = s.cols.length;
  const all = n >= 2 ? sh.getRange(2, 1, n - 1, W).getValues().map(r => s.cols.map((c, i) => c === 'id' ? "'" + r[i] : cell_(c, r[i]))) : [];
  const idx = {};
  all.forEach((r, i) => { idx[String(r[0]).replace(/^'/, '')] = i; });
  rows.forEach(d => {
    const row = s.cols.map(c => c === 'id' ? "'" + d.id : c === 'updated' ? Date.now() : cell_(c, d[c]));
    if (idx[d.id] !== undefined) all[idx[d.id]] = row; else { idx[d.id] = all.length; all.push(row); }
  });
  sh.getRange(2, 1, all.length, W).setValues(all);
}

/** شغّلها مرة واحدة: بتدخّل أكاونتات Meta المقترحة (تتعدل بعد كده من صفحة الإعدادات). */
function seedAdsAccounts() {
  if (read_('adsAccounts').length) { Logger.log('الأكاونتات موجودة بالفعل.'); return; }
  const t = Date.now();
  SEED_ADS_ACCOUNTS.forEach((x, i) => write_('adsAccounts', x.id, Object.assign({ active: 'yes', currency: '', created: t + i }, x)));
  sheet_('adsPerf'); sheet_('adsBookings');
  Logger.log('تمام: ' + SEED_ADS_ACCOUNTS.length + ' أكاونت.');
}

const SEED_ADS_ACCOUNTS = [
  { id: 'a-salam1', name: 'السلام الدولي — الأساسي', client: 'السلام الدولي', platform: 'meta', type: 'service', adAccountId: 'act_1060719861546488' },
  { id: 'a-salam2', name: 'السلام الدولي — الثانوي', client: 'السلام الدولي', platform: 'meta', type: 'service', adAccountId: 'act_689226289704636' },
  { id: 'a-dt1', name: 'داون تاون — Downtown Clinics', client: 'داون تاون', platform: 'meta', type: 'service', adAccountId: 'act_679784647833540' },
  { id: 'a-dt2', name: 'داون تاون — Downtown Ads', client: 'داون تاون', platform: 'meta', type: 'service', adAccountId: 'act_1378594146482071' },
  { id: 'a-newyou', name: 'نيويو 24', client: 'نيويو', platform: 'meta', type: 'service', adAccountId: 'act_748332610291810' },
  { id: 'a-alkadi', name: 'درة القاضي — Alkadi Group', client: 'درة القاضي', platform: 'meta', type: 'service', adAccountId: 'act_1063386644868199' },
  { id: 'a-link', name: 'لينك سوليوشن', client: 'لينك سوليوشن', platform: 'meta', type: 'service', adAccountId: 'act_820338117296123' },
  { id: 'a-kleen3', name: 'كلين 3', client: 'كلين', platform: 'meta', type: 'ecom', adAccountId: 'act_2135974360399283' },
  { id: 'a-pinkme', name: 'بينك مي', client: 'بينك مي', platform: 'meta', type: 'ecom', adAccountId: 'act_1463866085746414' },
  { id: 'a-effendi', name: 'محمود أفندي', client: 'محمود أفندي', platform: 'meta', type: 'ecom', adAccountId: 'act_996094009660923' },
];

/* ================= حجوزات من شيتات الكول سنتر =================
 * شيت الداشبورد بيقرا شيتات العملاء بـ IMPORTRANGE في تابات اسمها src_… (ما بيعدّلش فيهم أي حاجة).
 * شغّل setupBookingSources مرة واحدة، وبعدين افتح كل تاب src_ ودوس «Allow access».
 */
const BOOK_SOURCES = [
  { tab: 'src_salam1', account: 'a-salam1', file: '1ec1i5zqcziiOX82-CbOOJzs-MU_DySwA11W9PS2pR4o', cols: ['Sheet1!A:A', 'Sheet1!F:F', 'Sheet1!J:J', 'Sheet1!E:E'], match: /^\s*booking\s*$/i },
  { tab: 'src_salam2', account: 'a-salam2', file: '1opCfxKEVpP8fZabc37wPOOxmoPXzo_tT_0xnJ-JIr_w', cols: ['Sheet2!A:A', 'Sheet2!C:C', 'Sheet2!H:H'], match: /^\s*booking\s*$/i },
  { tab: 'src_downtown', account: 'a-dt1', file: '1_8ihrFsD4YLF67wFjA3uDVCxZglfz2KvTHX1-_DAepk', cols: ['Digital!A:A', '', 'Digital!AG:AG'], match: /^\s*booked\s*$/i },
  { tab: 'src_alkadi', account: 'a-alkadi', file: '19N3zqBRf_qh-_HJpitAHNMNjySm6hk3hfhhHmXQNIfw', cols: ['Leads!A:A', '', 'Leads!I:I'], match: /^\s*booked\s*$/i },
  { tab: 'src_eatright', account: 'amxi41kxlzpb06f', file: '1XC8T9QgoXdV9puo8yxi9LFBUgRIJx1l6qEWDECZW6Jw', daily: true },
];
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

const MONFULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function erCandidates_(t) {
  const a = MON3[t.m], f = MONFULL[t.m], y = t.y, out = [];
  [a, f, f.slice(0, 3), a.toUpperCase(), f.toUpperCase(), f.slice(0, 3).toUpperCase()].forEach(n => { [n + ' ' + y, n + ' ' + y + ' ', n].forEach(x => { if (out.indexOf(x) < 0) out.push(x); }); });
  return out;
}
/** بيجرب أسماء التاب المحتملة للشهر لحد ما يلاقي اللي موجود فعلاً في شيت إيت رايت. */
function setErFormula_(sh, file, t, col) {
  const cands = erCandidates_(t);
  for (let i = 0; i < cands.length; i++) {
    const cell = sh.getRange(1, col);
    cell.setFormula('=IMPORTRANGE("' + file + '","' + cands[i] + '!A1:F40")');
    SpreadsheetApp.flush();
    let v = '';
    for (let k = 0; k < 6; k++) { Utilities.sleep(700); v = String(cell.getDisplayValue()); if (v && v.indexOf('Loading') < 0) break; }
    if (v && v.indexOf('#') !== 0 && v.indexOf('Loading') < 0) { t.name = cands[i]; return true; }
  }
  t.name = cands[0];
  sh.getRange(1, col).setFormula('=IMPORTRANGE("' + file + '","' + t.name + '!A1:F40")');
  return false;
}
function srcSheet_(tab) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(tab) || ss.insertSheet(tab);
}
function eatRightTabs_() {
  const d = new Date(), out = [];
  for (let k = 0; k < 2; k++) { const x = new Date(d.getFullYear(), d.getMonth() - k, 1); out.push({ name: MON3[x.getMonth()] + ' ' + x.getFullYear(), y: x.getFullYear(), m: x.getMonth() }); }
  return out;
}
function setupBookingSources() {
  BOOK_SOURCES.forEach(s => {
    const sh = srcSheet_(s.tab);
    if (s.daily) {
      const ts = eatRightTabs_(); ts.forEach((t, i) => setErFormula_(sh, s.file, t, 1 + i * 8));
      sh.getRange(1, 17).setValue(JSON.stringify(ts));
    } else {
      s.cols.forEach((c, i) => { if (c) sh.getRange(1, 1 + i).setFormula('=IMPORTRANGE("' + s.file + '","' + c + '")'); });
    }
  });
  Logger.log('تمام: افتح تابات src_ ودوس Allow access في كل واحد.');
}
function ymd_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, 'Africa/Cairo', 'yyyy-MM-dd');
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2); }
  return '';
}
/** بيرجّع { bookings:[…], perf:[…], status:{tab:'ok'|'رسالة'} } من تابات src_ — بيتخزن 10 دقايق. */
function sheetBookings_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('sheet_bookings_v2');
  if (hit) return JSON.parse(hit);
  const ss = SpreadsheetApp.getActiveSpreadsheet(), out = { bookings: [], perf: [], status: {} };
  BOOK_SOURCES.forEach(s => {
    const sh = ss.getSheetByName(s.tab);
    if (!sh) { out.status[s.tab] = 'مش متجهز'; return; }
    try {
      const vals = sh.getDataRange().getValues();
      if (!vals.length || (!s.daily && String(vals[0][0]).indexOf('#') === 0)) { out.status[s.tab] = 'محتاج Allow access'; return; }
      if (s.daily) {
        let tabs = []; try { tabs = JSON.parse(sh.getRange(1, 17).getValue() || '[]'); } catch (e) {}
        const want = eatRightTabs_();
        const broken = String(vals[0][0]).indexOf('#') === 0, lastTry = Number(sh.getRange(1, 18).getValue()) || 0;
        if (JSON.stringify(tabs.map(t => t.y + '-' + t.m)) !== JSON.stringify(want.map(t => t.y + '-' + t.m)) || (broken && Date.now() - lastTry > 6 * 3600e3)) {
          sh.getRange(1, 18).setValue(Date.now());
          want.forEach((t, i) => setErFormula_(sh, s.file, t, 1 + i * 8));
          sh.getRange(1, 17).setValue(JSON.stringify(want)); tabs = want;
        }
        tabs.forEach((t, i) => {
          const c0 = i * 8;
          for (let r = 1; r < vals.length; r++) {
            const a = vals[r][c0]; if (a === '' || a === null) continue;
            let date = a instanceof Date ? ymd_(a) : '';
            if (!date) { const dm = String(a).match(/(\d{1,2})/); if (!dm) continue; date = t.y + '-' + ('0' + (t.m + 1)).slice(-2) + '-' + ('0' + dm[1]).slice(-2); }
            const n = x => Number(String(x).replace(/[^\d.]/g, '')) || 0;
            const msgs = n(vals[r][c0 + 1]), leads = n(vals[r][c0 + 2]), closed = n(vals[r][c0 + 3]), spend = n(vals[r][c0 + 5]);
            if (!msgs && !leads && !closed && !spend) continue;
            if (closed) out.bookings.push({ id: 'sb_er_' + date, date: date, accountId: s.account, campaign: '', bookings: closed, attended: 0, note: 'من شيت إيت رايت', auto: true });
          }
        });
      } else {
        // عمود اسم الإعلان (لو الشيت فيه): بيتضاف لوحده أول مرة
        if (s.cols[3] && !sh.getRange(1, 4).getFormula()) { sh.getRange(1, 4).setFormula('=IMPORTRANGE("' + s.file + '","' + s.cols[3] + '")'); SpreadsheetApp.flush(); }
        const agg = {}, SEP = '\u0001';
        for (let r = 1; r < vals.length; r++) {
          const st = String(vals[r][2] || '');
          if (!s.match.test(st)) continue;
          const date = ymd_(vals[r][0]); if (!date) continue;
          const camp = s.cols[1] ? String(vals[r][1] || '').trim() : '';
          const ad = s.cols[3] ? String(vals[r][3] || '').replace(/[\u200e\u200f]/g, '').trim() : '';
          const k = [date, camp, ad].join(SEP); agg[k] = (agg[k] || 0) + 1;
        }
        Object.keys(agg).forEach((k, i) => { const p = k.split(SEP); const o = { id: 'sb_' + s.tab + '_' + i, date: p[0], accountId: s.account, campaign: p[1], bookings: agg[k], attended: 0, note: 'من شيت الكول سنتر', auto: true }; if (s.cols[3]) o.ad = p[2]; out.bookings.push(o); });
      }
      out.status[s.tab] = 'ok';
    } catch (e) { out.status[s.tab] = String(e.message || e); }
  });
  if (Object.keys(out.status).every(k => out.status[k] === 'ok')) { try { cache.put('sheet_bookings_v2', JSON.stringify(out), 600); } catch (e) {} }
  return out;
}
