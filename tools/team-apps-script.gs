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
  const role = role_(b.key);
  if (!role) return json_({ ok: false, error: 'unauthorized' });
  const a = b.action;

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
