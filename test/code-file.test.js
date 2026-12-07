// Milestone 12: the code file (BR-75), invalidating a code (BR-76) and codes that never start with
// 0 (BR-06). Only fake people, fake kennitölur and addresses at example.is.
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CODE_FILE_HOLD_MS, codeFileCsv, codeFileName, createCodeFiles } from '../src/services/codefile.js';
import { hashCode, verifyCode } from '../src/services/codes.js';
import { kennitalaCrypto } from '../src/services/crypto.js';
import { insertUser, startSite, tempDatabase, testConfig } from './helpers.js';

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
let site;
const people = {};
const as = {};

before(async () => {
  site = await startSite();
  const accounts = {
    admin: { name: 'Adda Stjórnandi', email: 'adda@example.is', isAdmin: true },
    admin2: { name: 'Bergur Stjórnandi', email: 'bergur@example.is', isAdmin: true },
    teacher: { name: 'Kalli Kennari', email: 'kalli@example.is' },
    student: { role: 'student', name: 'Nanna Nemandi', email: 'nanna@example.is' },
  };
  for (const [key, fields] of Object.entries(accounts)) {
    people[key] = { ...await site.addUser(fields), email: fields.email };
    as[key] = site.browser();
    await as[key].login(people[key].kennitala, people[key].code);
  }
  as.guest = site.browser();
});

after(() => site.close());

// Every test starts with only the four accounts above active, each with its code. Earlier tests'
// accounts are made inactive, not deleted, so that no new account gets the id, and with it the held
// file, of an admin from an earlier test.
beforeEach(() => {
  const keep = JSON.stringify(Object.values(people).map((person) => person.id));
  site.db.prepare('DELETE FROM sessions WHERE user_id IS NOT NULL AND user_id NOT IN (SELECT value FROM json_each(?))').run(keep);
  site.db.prepare('UPDATE users SET active = 0 WHERE id NOT IN (SELECT value FROM json_each(?))').run(keep);
});

let lastKennitala = 100;
// An account with a fake kennitala; code null means no code.
async function addUser({ role = 'student', name, email, code = null, active = true, braut = null }) {
  lastKennitala += 1;
  const fields = { kennitala: String(lastKennitala).padStart(10, '0'), role, name, email: email ?? `notandi${lastKennitala}@example.is`, code, active };
  const user = await insertUser(site.db, site.kt, fields);
  if (braut) site.db.prepare('UPDATE users SET braut = ? WHERE id = ?').run(braut, user.id);
  return { ...user, name, email: fields.email };
}

// A logged-in admin who holds no file yet.
async function freshAdmin(name = 'Nýr Stjórnandi') {
  const admin = await addUser({ role: 'teacher', name, code: '987654' });
  site.db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(admin.id);
  const browser = site.browser();
  assert.equal((await browser.login(admin.kennitala, '987654')).location, '/');
  return { admin, browser };
}

const codeHash = (id) => site.db.prepare('SELECT code_hash FROM users WHERE id = ?').pluck().get(id);
const make = (browser, scope, extra = {}) => browser.post('/admin/codes', { action: 'make', scope, ...extra });
const loginWorks = async (user, code) => (await site.browser().login(user.kennitala, code)).location === '/';

// The download as the admin's browser gets it, byte for byte.
async function download(browser) {
  const cookie = [...browser.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  const res = await fetch(`${site.baseUrl}/admin/codes/file`, { headers: { cookie }, redirect: 'manual' });
  return { res, bytes: Buffer.from(await res.arrayBuffer()) };
}

// The file's rows as { name, email, code }, for names without ';' or quotes.
async function fileRows(browser) {
  const { res, bytes } = await download(browser);
  assert.equal(res.status, 200);
  const lines = bytes.subarray(BOM.length).toString('utf8').split('\r\n');
  assert.equal(lines.shift(), 'nafn;netfang;kodi');
  assert.equal(lines.pop(), '');
  return lines.map((line) => {
    const [name, email, code] = line.split(';');
    return { name, email, code };
  });
}

const codeOf = (rows, user) => rows.find((row) => row.email === user.email)?.code;

describe('codes (BR-06)', () => {
  test('BR-06: every code in a code file is 6 digits and never starts with 0', async () => {
    for (let i = 0; i < 40; i += 1) await addUser({ name: `Fjöldi ${i}` });
    assert.equal((await make(as.admin, 'without-code')).status, 303);
    const rows = await fileRows(as.admin);
    assert.equal(rows.length, 40);
    for (const row of rows) assert.match(row.code, /^[1-9]\d{5}$/);
  });
});

describe('who can use the page (BR-75, BR-76, §9)', () => {
  test('BR-75, BR-76: only an admin gets the page, the file and the two actions; a guest is sent to log in, a student or teacher gets 403', async () => {
    const without = await addUser({ name: 'Án Kóða' });
    const withCode = await addUser({ name: 'Með Kóða', code: '234567' });
    const before = codeHash(withCode.id);
    for (const path of ['/admin/codes', '/admin/codes/file']) {
      const guest = await as.guest.get(path);
      assert.deepEqual([guest.status, guest.location], [303, '/login'], `guest ${path}`);
      for (const role of ['student', 'teacher']) assert.equal((await as[role].get(path)).status, 403, `${role} ${path}`);
    }
    const forms = [
      { action: 'make', scope: 'without-code' },
      { action: 'make', scope: 'all-students', confirm: '1' },
      { action: 'invalidate', id: String(withCode.id) },
    ];
    for (const form of forms) {
      const guest = await as.guest.post('/admin/codes', form);
      assert.deepEqual([guest.status, guest.location], [303, '/login'], `guest ${form.action}`);
      for (const role of ['student', 'teacher']) {
        const res = await as[role].post('/admin/codes', form);
        assert.equal(res.status, 403, `${role} ${form.action}`);
        assert.match(res.html, /Aðgangur ekki leyfður/);
      }
    }
    assert.equal(codeHash(without.id), null, 'nobody got a code');
    assert.equal(codeHash(withCode.id), before, 'no code changed');
    assert.ok(await verifyCode(people.student.code, codeHash(people.student.id)));
    assert.equal((await as.admin.get('/admin/codes')).status, 200);
  });

  test('BR-75, BR-76, §8: both actions need the CSRF token', async () => {
    const without = await addUser({ name: 'Án Kóða' });
    const withCode = await addUser({ name: 'Með Kóða', code: '234567' });
    const before = codeHash(withCode.id);
    for (const form of [{ action: 'make', scope: 'without-code' }, { action: 'invalidate', id: String(withCode.id) }]) {
      assert.equal((await as.admin.request('POST', '/admin/codes', form)).status, 403, form.action);
      assert.equal((await as.admin.request('POST', '/admin/codes', { ...form, _csrf: 'wrong' })).status, 403, form.action);
    }
    assert.equal(codeHash(without.id), null);
    assert.equal(codeHash(withCode.id), before);
  });

  test('BR-75: an unknown action or scope is refused with 400 and changes nothing', async () => {
    const without = await addUser({ name: 'Án Kóða' });
    for (const form of [{ action: 'make', scope: 'everyone' }, { action: 'make' }, { action: 'send' }, {}]) {
      assert.equal((await as.admin.post('/admin/codes', form)).status, 400, JSON.stringify(form));
    }
    assert.equal(codeHash(without.id), null);
  });
});

describe('"Notendur án kóða" (BR-75)', () => {
  test('BR-75, BR-02: every active student and teacher without a code gets one and can log in with it; every other code still works', async () => {
    const student = await addUser({ name: 'Sigga Nemandi', email: 'sigga@example.is', braut: 'Listabraut' });
    const teacher = await addUser({ role: 'teacher', name: 'Tumi Kennari', email: 'tumi@example.is' });
    const inactive = await addUser({ name: 'Óli Óvirkur', email: 'oli@example.is', active: false });
    const hasCode = await addUser({ name: 'Gunna Með Kóða', email: 'gunna@example.is', code: '234567' });

    const res = await make(as.admin, 'without-code');
    assert.deepEqual([res.status, res.location], [303, '/admin/codes']);
    assert.match((await as.admin.get('/admin/codes')).html, /Kóðaskrá búin til\. Fjöldi kóða: 2\. Sæktu hana hér fyrir neðan\./);

    const rows = await fileRows(as.admin);
    assert.deepEqual(rows.map((row) => [row.name, row.email]), [['Sigga Nemandi', 'sigga@example.is'], ['Tumi Kennari', 'tumi@example.is']]);
    assert.ok(await loginWorks(student, codeOf(rows, student)), 'the student logs in with the code from the file (BR-02)');
    assert.ok(await loginWorks(teacher, codeOf(rows, teacher)), 'the teacher logs in with the code from the file (BR-02)');

    assert.ok(await loginWorks(hasCode, '234567'), 'an old code still works');
    for (const key of ['admin', 'admin2', 'teacher', 'student']) {
      assert.ok(await loginWorks(people[key], people[key].code), `${key} keeps their code`);
    }
    assert.equal(codeHash(inactive.id), null, 'an inactive account gets no code');
  });
});

describe('"Allir nemendur" (BR-75)', () => {
  test('BR-75: every active student gets a new code and the old one stops working; no teacher\'s code changes', async () => {
    const plain = await addUser({ name: 'Anna Nemandi', email: 'anna@example.is', code: '234567' });
    const manager = await addUser({ name: 'Bjarki Viðburðastjóri', email: 'bjarki@example.is', code: '345678' });
    site.db.prepare('UPDATE users SET is_event_manager = 1 WHERE id = ?').run(manager.id);
    const without = await addUser({ name: 'Dóra Án Kóða', email: 'dora@example.is' });
    const inactive = await addUser({ name: 'Óli Óvirkur', email: 'oli@example.is', code: '456789', active: false });
    const teacher = await addUser({ role: 'teacher', name: 'Tumi Kennari', email: 'tumi@example.is', code: '567890' });
    const inactiveHash = codeHash(inactive.id);

    const res = await make(as.admin, 'all-students', { confirm: '1' });
    assert.deepEqual([res.status, res.location], [303, '/admin/codes']);
    const rows = await fileRows(as.admin);
    assert.deepEqual(rows.map((row) => row.email), ['anna@example.is', 'bjarki@example.is', 'dora@example.is', 'nanna@example.is']);

    for (const [user, old] of [[plain, '234567'], [manager, '345678'], [people.student, people.student.code]]) {
      const code = codeOf(rows, user);
      if (code !== old) assert.equal(await loginWorks(user, old), false, `${user.email}: the old code fails`);
      assert.ok(await loginWorks(user, code), `${user.email}: the code from the file works`);
    }
    assert.ok(await loginWorks(without, codeOf(rows, without)));
    assert.equal(codeHash(inactive.id), inactiveHash, 'an inactive student is left alone');
    assert.ok(await loginWorks(teacher, '567890'), 'a teacher keeps their code');
    assert.ok(await loginWorks(people.teacher, people.teacher.code));
    assert.ok(await loginWorks(people.admin, people.admin.code));
    // Put the kept student's code back for the other tests.
    site.db.prepare('UPDATE users SET code_hash = ? WHERE id = ?').run(await hashCode(people.student.code), people.student.id);
  });

  test('BR-75: without the confirmation box the request is refused with 400 and nothing changes', async () => {
    const student = await addUser({ name: 'Anna Nemandi', code: '234567' });
    const before = codeHash(student.id);
    const { browser } = await freshAdmin();
    for (const extra of [{}, { confirm: '0' }, { confirm: '' }]) {
      const res = await make(browser, 'all-students', extra);
      assert.equal(res.status, 400);
      assert.match(res.html, /<p class="field__error" id="confirm-error">Hakaðu í reitinn til að staðfesta\.<\/p>/);
      assert.match(res.html, /<input type="radio" name="scope" value="all-students"[^>]*checked>/);
      assert.match(res.html, /<input type="checkbox" name="confirm" value="1" aria-invalid="true"/);
    }
    assert.equal(codeHash(student.id), before);
    assert.equal((await download(browser)).res.status, 303, 'no file was made');
  });

  test('BR-75: making a file leaves sessions, failed logins and a lockout as they were', async () => {
    const student = await addUser({ name: 'Anna Nemandi', code: '234567' });
    const browser = site.browser();
    assert.equal((await browser.login(student.kennitala, '234567')).location, '/');
    const locked = await addUser({ name: 'Lára Læst', code: '345678' });
    const lockedUntil = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    site.db.prepare('UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?').run(lockedUntil, locked.id);
    const counted = await addUser({ name: 'Tryggvi Talinn', code: '456789' });
    site.db.prepare('UPDATE users SET failed_logins = 3 WHERE id = ?').run(counted.id);

    await make(as.admin, 'all-students', { confirm: '1' });
    assert.equal((await browser.get('/my-events')).location, '/#mine-events', 'the student is still logged in');
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM sessions WHERE user_id = ?').pluck().get(student.id), 1);
    assert.deepEqual(site.db.prepare('SELECT failed_logins, locked_until FROM users WHERE id = ?').get(locked.id), { failed_logins: 0, locked_until: lockedUntil });
    assert.equal(site.db.prepare('SELECT failed_logins FROM users WHERE id = ?').pluck().get(counted.id), 3);
    site.db.prepare('UPDATE users SET code_hash = ? WHERE id = ?').run(await hashCode(people.student.code), people.student.id);
  });
});

describe('the file (BR-75)', () => {
  test('BR-75: the file is CSV like the office export: BOM, ";", CRLF, header nafn;netfang;kodi, Icelandic order, quoting, the formula guard, and no kennitala', async () => {
    const users = [];
    for (const [name, email] of [['Örn Prófun', 'orn@example.is'], ['Þór Prófun', 'thor@example.is'], ['Ásta Prófun', 'asta@example.is'],
      ['Anna Prófun', 'anna@example.is'], ['Zoë Prófun', 'zoe@example.is'], ['=Summa(A1)', 'summa@example.is'], ['Bára "Bjalla"; Jóns', 'bara@example.is']]) {
      users.push(await addUser({ name, email }));
    }
    await make(as.admin, 'without-code');
    const { bytes } = await download(as.admin);
    assert.deepEqual(bytes.subarray(0, 3), BOM);
    const text = bytes.subarray(3).toString('utf8');
    const pattern = new RegExp(`^${[
      'nafn;netfang;kodi',
      "'=Summa\\(A1\\);summa@example\\.is;\\d{6}",
      'Anna Prófun;anna@example\\.is;\\d{6}',
      'Ásta Prófun;asta@example\\.is;\\d{6}',
      '"Bára ""Bjalla""; Jóns";bara@example\\.is;\\d{6}',
      'Zoë Prófun;zoe@example\\.is;\\d{6}',
      'Þór Prófun;thor@example\\.is;\\d{6}',
      'Örn Prófun;orn@example\\.is;\\d{6}',
    ].join('\\r\\n')}\\r\\n$`);
    assert.match(text, pattern);
    assert.equal(text.split('\r\n').length, users.length + 2, 'one row per account');
    assert.doesNotMatch(text, /(?<!\r)\n/, 'every line ends with CRLF');
    for (const user of [...users, ...Object.values(people)]) {
      const { kennitala } = user;
      assert.ok(!text.includes(kennitala) && !text.includes(`${kennitala.slice(0, 6)}-${kennitala.slice(6)}`), 'no kennitala');
    }
  });

  test('BR-75: codeFileCsv and codeFileName on their own', () => {
    const csv = codeFileCsv([{ name: 'Þór', email: 'thor@example.is', code: '123456' }, { name: '+Anna', email: '@x@example.is', code: '234567' }]);
    assert.equal(csv, "\ufeffnafn;netfang;kodi\r\n'+Anna;'@x@example.is;234567\r\nÞór;thor@example.is;123456\r\n");
    assert.equal(codeFileName(new Date('2027-03-01T09:05:59Z')), 'saeludagar-kodar-2027-03-01-0905.csv');
    assert.equal(codeFileName(new Date('2026-12-31T23:59:00Z')), 'saeludagar-kodar-2026-12-31-2359.csv');
  });

  test('BR-75: the download has the file name from when it was made and is never cached', async () => {
    await addUser({ name: 'Anna Nemandi' });
    const before = new Date();
    await make(as.admin, 'without-code');
    const after = new Date();
    const { res } = await download(as.admin);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/csv; charset=utf-8');
    const names = [codeFileName(before), codeFileName(after)].map((name) => `attachment; filename="${name}"`);
    assert.ok(names.includes(res.headers.get('content-disposition')), res.headers.get('content-disposition'));
    assert.match(res.headers.get('content-disposition'), /^attachment; filename="saeludagar-kodar-\d{4}-\d{2}-\d{2}-\d{4}\.csv"$/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  test('BR-75: the same file downloads twice within 10 minutes, and not after', async (t) => {
    await addUser({ name: 'Anna Nemandi' });
    await make(as.admin, 'without-code');
    const first = await download(as.admin);
    const second = await download(as.admin);
    assert.equal(second.res.status, 200);
    assert.deepEqual(second.bytes, first.bytes);

    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + CODE_FILE_HOLD_MS + 1000 });
    const late = await download(as.admin);
    assert.deepEqual([late.res.status, late.res.headers.get('location')], [303, '/admin/codes']);
    const page = (await as.admin.get('/admin/codes')).html;
    assert.match(page, /Engin kóðaskrá bíður\. Skrá hverfur 10 mínútum eftir að hún er búin til\./);
    assert.doesNotMatch(page, /Sækja skrána/);
    t.mock.timers.reset();
    assert.equal((await download(as.admin)).res.status, 303, 'it is gone, not only hidden');
  });

  test('BR-75: making a new file discards the earlier one', async () => {
    await addUser({ name: 'Fyrsti Notandi', email: 'fyrsti@example.is' });
    await make(as.admin, 'without-code');
    assert.deepEqual((await fileRows(as.admin)).map((row) => row.email), ['fyrsti@example.is']);
    await addUser({ name: 'Annar Notandi', email: 'annar@example.is' });
    await make(as.admin, 'without-code');
    assert.deepEqual((await fileRows(as.admin)).map((row) => row.email), ['annar@example.is']);
  });

  test('BR-75: another admin cannot download a file they did not make', async () => {
    await addUser({ name: 'Anna Nemandi' });
    await make(as.admin, 'without-code');
    const { browser } = await freshAdmin();
    const other = await download(browser);
    assert.deepEqual([other.res.status, other.res.headers.get('location')], [303, '/admin/codes']);
    assert.doesNotMatch(other.bytes.toString('utf8'), /nafn;netfang;kodi/);
    assert.doesNotMatch((await browser.get('/admin/codes')).html, /Sækja skrána/);
    assert.equal((await download(as.admin)).res.status, 200, 'the admin who made it still has it');
  });

  test('BR-75: a second file requested while one is being made is refused and changes nothing', async () => {
    for (let i = 0; i < 40; i += 1) await addUser({ name: `Nemandi ${i}`, email: `nemandi${i}@example.is` });
    const admins = [(await freshAdmin('Fyrri Stjórnandi')).browser, (await freshAdmin('Seinni Stjórnandi')).browser];
    const tokens = [await admins[0].csrfToken('/admin/codes'), await admins[1].csrfToken('/admin/codes')];
    const [first, second] = await Promise.all(admins.map((browser, i) => browser.request('POST', '/admin/codes',
      { _csrf: tokens[i], action: 'make', scope: 'all-students', confirm: '1' })));
    assert.equal(first.status, 303);
    assert.equal(second.status, 303);
    const pages = [(await admins[0].get('/admin/codes')).html, (await admins[1].get('/admin/codes')).html];
    const made = pages.findIndex((page) => /Kóðaskrá búin til\. Fjöldi kóða: 41\./.test(page));
    assert.notEqual(made, -1);
    assert.match(pages[1 - made], /Verið er að búa til kóðaskrá\. Reyndu aftur eftir augnablik\./);
    const [maker, refused] = made === 0 ? admins : [admins[1], admins[0]];
    assert.equal((await download(refused)).res.status, 303, 'the refused admin has no file');
    // Every student's code is the one in the file that was made.
    const rows = await fileRows(maker);
    assert.equal(rows.length, 41);
    const students = site.db.prepare("SELECT email, code_hash FROM users WHERE role = 'student' AND active = 1").all();
    for (const student of students) assert.ok(await verifyCode(codeOf(rows, student), student.code_hash), student.email);
    site.db.prepare('UPDATE users SET code_hash = ? WHERE id = ?').run(await hashCode(people.student.code), people.student.id);
  });

  test('BR-75: when nobody is in the chosen scope nothing is made and the page says so', async () => {
    const { browser } = await freshAdmin();
    const res = await make(browser, 'without-code');
    assert.deepEqual([res.status, res.location], [303, '/admin/codes']);
    assert.match((await browser.get('/admin/codes')).html, /Enginn er í þessum hópi, svo engin skrá var búin til\./);
    assert.equal((await download(browser)).res.status, 303);
  });

  test('BR-75, BR-06: only the hashes reach the database', async () => {
    for (let i = 0; i < 10; i += 1) await addUser({ name: `Nemandi ${i}`, email: `nemandi${i}@example.is` });
    await make(as.admin, 'without-code');
    const rows = await fileRows(as.admin);
    assert.equal(rows.length, 10);
    const search = () => {
      for (const file of [site.dbFile, `${site.dbFile}-wal`].filter((name) => fs.existsSync(name))) {
        const bytes = fs.readFileSync(file);
        for (const row of rows) assert.equal(bytes.includes(row.code), false, `a code is in ${file}`);
      }
    };
    search();
    site.db.pragma('wal_checkpoint(TRUNCATE)');
    search();
    for (const row of rows) {
      const hash = site.db.prepare('SELECT code_hash FROM users WHERE email = ? AND active = 1').pluck().get(row.email);
      assert.match(hash, /^scrypt\$/);
    }
  });

  test('BR-75: the page shows both counts, the file held with its rows and discard time, and the notes', async () => {
    await addUser({ name: 'Anna Nemandi' });
    await addUser({ role: 'teacher', name: 'Tumi Kennari' });
    await addUser({ name: 'Óli Óvirkur', active: false });
    const { browser } = await freshAdmin();
    let page = (await browser.get('/admin/codes')).html;
    assert.match(page, /<h1>Innskráningarkóðar<\/h1>/);
    assert.match(page, /Notendur án kóða \(2\)/);
    assert.match(page, /Allir nemendur \(2\)/);
    for (const text of ['Vefurinn sendir engan póst.', 'Það getur tekið allt að mínútu að búa til skrána.',
      'Skráin er eina eintakið af kóðunum.', 'Eyddu skránni af tölvunni þegar kóðarnir hafa verið sendir.',
      'Allir virkir nemendur fá nýjan kóða og kóðinn sem hver þeirra hefur núna hættir að virka.',
      'Ég skil að núverandi kóðar allra nemenda hætta að virka.']) {
      assert.ok(page.includes(text), text);
    }
    assert.doesNotMatch(page, /Sækja skrána/);

    const before = Date.now();
    await make(browser, 'without-code');
    page = (await browser.get('/admin/codes')).html;
    const times = [before, Date.now()].map((ms) => new Date(ms + CODE_FILE_HOLD_MS).toISOString().slice(11, 16));
    const held = /Kóðaskrá er tilbúin\. Fjöldi kóða: 2\. Hún er aðgengileg hér til kl\. (\d\d:\d\d) og hverfur þá\./.exec(page);
    assert.ok(held && times.includes(held[1]), 'the time the file is discarded');
    assert.match(page, /<a class="button" href="\/admin\/codes\/file">Sækja skrána<\/a>/);
    assert.match(page, /Notendur án kóða \(0\)/);

    await browser.post('/language', { lang: 'en', returnTo: '/admin/codes' });
    page = (await browser.get('/admin/codes')).html;
    assert.match(page, /A code file is ready\. Number of codes: 2\. It is available here until \d\d:\d\d and is then discarded\./);
    assert.match(page, /Export verification codes/);
  });

  test('BR-75: the admin home card shows how many active users have no code', async () => {
    await addUser({ name: 'Anna Nemandi' });
    await addUser({ role: 'teacher', name: 'Tumi Kennari' });
    await addUser({ name: 'Óli Óvirkur', active: false });
    const page = (await as.admin.get('/admin')).html;
    const card = /<li class="bento__item bento__item--codes"><a class="bento__card" href="\/admin\/codes">([\s\S]*?)<\/a><\/li>/.exec(page);
    assert.ok(card);
    assert.match(card[1], /<span class="bento__title">Innskráningarkóðar<\/span>/);
    assert.match(card[1], /Búðu til kóðaskrá sem skólinn sendir kóðana úr\./);
    assert.match(card[1], /<span class="bento__meta"><span>Án kóða: 2<\/span><\/span>/);
  });

  test('BR-75: the import page shows how many have no code, and the button to the code file only when there are any', async () => {
    let page = (await as.admin.get('/admin/import')).html;
    assert.match(page, /<p>Virkir notendur án kóða: 0<\/p>/);
    assert.doesNotMatch(page, /href="\/admin\/codes"/);
    await addUser({ name: 'Anna Nemandi' });
    page = (await as.admin.get('/admin/import')).html;
    assert.match(page, /<p>Virkir notendur án kóða: 1<\/p>/);
    assert.match(page, /<a class="button" href="\/admin\/codes">Flytja út innskráningarkóða<\/a>/);
    await as.admin.post('/language', { lang: 'en', returnTo: '/admin/import' });
    page = (await as.admin.get('/admin/import')).html;
    assert.match(page, /<p>Active users without a code: 1<\/p>/);
    assert.match(page, /<a class="button" href="\/admin\/codes">Export verification codes<\/a>/);
    await as.admin.post('/language', { lang: 'is', returnTo: '/admin/import' });
  });
});

describe('the service on its own (BR-75, BR-76)', () => {
  let database;
  let files;
  let kt;
  let n = 0;
  const add = (fields) => {
    n += 1;
    return insertUser(database.db, kt, { kennitala: String(n).padStart(10, '0'), email: `u${n}@example.is`, ...fields });
  };

  beforeEach(() => {
    database = tempDatabase();
    kt = kennitalaCrypto(testConfig());
    files = createCodeFiles({ db: database.db });
  });

  afterEach(() => database.remove());

  test('BR-75: a held file is there until its 10 minutes are up, by the clock given', async () => {
    await add({ role: 'student', code: null });
    const madeAt = new Date('2027-03-01T09:00:00Z');
    assert.deepEqual(await files.make(1, 'without-code', madeAt), { count: 1 });
    const held = files.heldFile(1, new Date(madeAt.getTime() + CODE_FILE_HOLD_MS - 1));
    assert.equal(held.count, 1);
    assert.equal(held.fileName, 'saeludagar-kodar-2027-03-01-0900.csv');
    assert.equal(held.expiresAt, '2027-03-01T09:10:00Z');
    assert.equal(files.heldFile(1, new Date(madeAt.getTime() + CODE_FILE_HOLD_MS)), null);
    assert.equal(files.heldFile(1, madeAt), null, 'discarded, not only hidden');
  });

  test('BR-75: a held file is removed from memory when its 10 minutes are up, also when nobody asks for it', async (t) => {
    await add({ role: 'student', code: null });
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const now = new Date();
    await files.make(1, 'without-code', now);
    t.mock.timers.tick(CODE_FILE_HOLD_MS - 1);
    assert.equal(files.heldFile(1, now).count, 1);
    t.mock.timers.tick(1);
    assert.equal(files.heldFile(1, now), null);
  });

  test('BR-75: the data for the page has no codes, and the download has the file', async () => {
    await add({ role: 'student', code: null });
    const madeAt = new Date('2027-03-01T09:00:00Z');
    await files.make(1, 'without-code', madeAt);
    assert.equal('csv' in files.heldFile(1, madeAt), false);
    assert.equal(JSON.stringify(files.heldFile(1, madeAt)).includes('kodi'), false);
    const file = files.download(1, madeAt);
    assert.equal(file.fileName, 'saeludagar-kodar-2027-03-01-0900.csv');
    assert.match(file.csv, /^\ufeffnafn;netfang;kodi\r\n/);
    assert.equal(files.download(1, new Date(madeAt.getTime() + CODE_FILE_HOLD_MS)), null, 'an expired file is not served');
    assert.equal(files.download(2, madeAt), null);
  });

  test('BR-75: an account that leaves the scope while the file is being made gets no code and is not in the file', async () => {
    const left = await add({ role: 'student', name: 'Fer Út', code: null });
    const gotCode = await add({ role: 'student', name: 'Fær Kóða', code: null });
    const renamed = await add({ role: 'student', name: 'Nýtt Netfang', email: 'gamalt@example.is', code: null });
    const stays = await add({ role: 'student', name: 'Er Áfram', code: null });
    const knownHash = await hashCode('654321');
    const pending = files.make(1, 'without-code'); // the accounts are read before the first await
    database.db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(left.id);
    database.db.prepare('UPDATE users SET code_hash = ? WHERE id = ?').run(knownHash, gotCode.id);
    database.db.prepare('UPDATE users SET email = ? WHERE id = ?').run('nytt@example.is', renamed.id);
    assert.deepEqual(await pending, { count: 2 });
    const hash = (id) => database.db.prepare('SELECT code_hash FROM users WHERE id = ?').pluck().get(id);
    assert.equal(hash(left.id), null, 'the account that left got no code');
    assert.equal(hash(gotCode.id), knownHash, 'the hash that was there is unchanged');
    assert.ok(await verifyCode('654321', hash(gotCode.id)));
    assert.ok(hash(renamed.id) && hash(stays.id));
    const { csv } = files.download(1);
    assert.doesNotMatch(csv, /Fer Út|Fær Kóða/);
    assert.match(csv, /Nýtt Netfang;nytt@example\.is;\d{6}\r\n/, 'the email as it is when written');
    assert.doesNotMatch(csv, /gamalt@/, 'not the email from before');
    assert.equal(csv.split('\r\n').length, 4, 'header and two rows');
  });

  test('BR-75: for all students, an account that stops being an active student while the file is being made is skipped', async () => {
    const deactivated = await add({ role: 'student', name: 'Óvirkur Nemandi', code: '111111' });
    const promoted = await add({ role: 'student', name: 'Orðinn Kennari', code: '222222' });
    const stays = await add({ role: 'student', name: 'Áfram Nemandi', code: '333333' });
    const before = (id) => database.db.prepare('SELECT code_hash FROM users WHERE id = ?').pluck().get(id);
    const hashes = [deactivated, promoted, stays].map((user) => before(user.id));
    const pending = files.make(1, 'all-students');
    database.db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(deactivated.id);
    database.db.prepare("UPDATE users SET role = 'teacher' WHERE id = ?").run(promoted.id);
    assert.deepEqual(await pending, { count: 1 });
    assert.equal(before(deactivated.id), hashes[0]);
    assert.equal(before(promoted.id), hashes[1]);
    assert.notEqual(before(stays.id), hashes[2]);
    const { csv } = files.download(1);
    assert.match(csv, /Áfram Nemandi/);
    assert.doesNotMatch(csv, /Óvirkur Nemandi|Orðinn Kennari/);
  });

  test('BR-75: only one file is made at a time, and the flag is released also when making fails', async () => {
    for (let i = 0; i < 8; i += 1) await add({ role: 'student', code: null });
    const first = files.make(1, 'without-code');
    assert.deepEqual(await files.make(2, 'without-code'), { error: 'busy' });
    assert.deepEqual(await first, { count: 8 });
    assert.equal(files.heldFile(2), null);
    await assert.rejects(files.make(1, 'no-such-scope'));
    assert.deepEqual(await files.make(1, 'without-code'), { error: 'empty' }, 'not busy');
  });

  test('BR-76: invalidating is refused for the admin\'s own account and an inactive one, and null for an unknown id', async () => {
    const admin = await add({ isAdmin: true });
    const inactive = await add({ role: 'student', active: false });
    const student = await add({ role: 'student' });
    const hash = (id) => database.db.prepare('SELECT code_hash FROM users WHERE id = ?').pluck().get(id);
    const before = [hash(admin.id), hash(inactive.id)];
    assert.equal(files.invalidate(admin.id, admin.id).error, 'admin.codes.errors.self');
    assert.equal(files.invalidate(admin.id, inactive.id).error, 'admin.codes.errors.inactive');
    assert.deepEqual([hash(admin.id), hash(inactive.id)], before);
    assert.equal(files.invalidate(admin.id, 9999), null);
    assert.equal(files.invalidate(admin.id, student.id).error, undefined);
    assert.equal(hash(student.id), null);
  });
});

describe('"Ógilda kóða" (BR-76)', () => {
  const resultRows = (html) => [...html.matchAll(/<tr>\s*<td>([^<]*)<\/td>\s*<td>([^<]*)<\/td>\s*<td>([^<]*)<\/td>\s*<td>([^<]*)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/g)]
    .map((m) => ({ name: m[1], roleOrBraut: m[2], email: m[3], status: m[4], button: /value="invalidate"/.test(m[5]) }));

  test('BR-76: the search finds active students and teachers by a fragment of the name, with role or braut, email and code status, never an inactive account or a kennitala', async () => {
    const sigga = await addUser({ name: 'Sigríður Jónsdóttir', email: 'sigga@example.is', braut: 'Listabraut', code: '234567' });
    const jon = await addUser({ role: 'teacher', name: 'Jón Sigurðsson', email: 'jon@example.is' });
    const noBraut = await addUser({ name: 'Jónas Brautarlaus', email: 'jonas@example.is', code: '345678' });
    const inactive = await addUser({ name: 'Jóna Óvirk', email: 'jona@example.is', active: false, code: '456789' });
    const res = await as.admin.get(`/admin/codes?search=${encodeURIComponent('  JÓN ')}`);
    assert.equal(res.status, 200);
    assert.match(res.html, /<input class="field__input" id="user-search" name="search" type="search" maxlength="100" value="JÓN">/);
    assert.deepEqual(resultRows(res.html), [
      { name: 'Jón Sigurðsson', roleOrBraut: 'Kennari', email: 'jon@example.is', status: 'Án kóða', button: false },
      { name: 'Jónas Brautarlaus', roleOrBraut: '—', email: 'jonas@example.is', status: 'Með kóða', button: true },
      { name: 'Sigríður Jónsdóttir', roleOrBraut: 'Listabraut', email: 'sigga@example.is', status: 'Með kóða', button: true },
    ]);
    for (const user of [sigga, jon, noBraut, inactive]) assert.ok(!res.html.includes(user.kennitala));
    assert.doesNotMatch(res.html, /Jóna Óvirk/);

    const none = await as.admin.get('/admin/codes?search=Enginn%20svona');
    assert.match(none.html, /<td colspan="5">Enginn virkur notandi fannst\.<\/td>/);
    assert.doesNotMatch((await as.admin.get('/admin/codes')).html, /<table/, 'no table before a search');
  });

  test('BR-76: the search shows at most 20 results, sorted by name', async () => {
    for (const i of [24, 3, 17, 9, 0, 12, 21, 6, 15, 1, 19, 8, 22, 4, 13, 10, 2, 23, 7, 16, 11, 5, 20, 14, 18]) {
      await addUser({ name: `Fjöldi ${String(i).padStart(2, '0')}` });
    }
    const rows = resultRows((await as.admin.get('/admin/codes?search=fjöldi')).html);
    assert.deepEqual(rows.map((row) => row.name), Array.from({ length: 20 }, (_, i) => `Fjöldi ${String(i).padStart(2, '0')}`));
  });

  test('BR-76: invalidating a code: the old code fails, the user\'s sessions are deleted, and they are in the next file for users without a code', async () => {
    const student = await addUser({ name: 'Rósa Týndi', email: 'rosa@example.is', code: '234567' });
    const studentBrowser = site.browser();
    assert.equal((await studentBrowser.login(student.kennitala, '234567')).location, '/');
    assert.equal((await studentBrowser.get('/my-events')).location, '/#mine-events');

    const page = (await as.admin.get('/admin/codes?search=R%C3%B3sa')).html;
    const id = /name="id" value="(\d+)"/.exec(page)[1];
    assert.equal(Number(id), student.id);
    const res = await as.admin.post('/admin/codes', { action: 'invalidate', id, search: 'Rósa' });
    assert.deepEqual([res.status, res.location], [303, `/admin/codes?search=${encodeURIComponent('Rósa')}`]);
    const after = (await as.admin.get(res.location)).html;
    assert.match(after, /Kóði ógiltur: Rósa Týndi\. Notandinn er í næstu skrá fyrir notendur án kóða\./);
    assert.deepEqual(resultRows(after).map((row) => [row.status, row.button]), [['Án kóða', false]]);

    assert.equal(codeHash(student.id), null);
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM sessions WHERE user_id = ?').pluck().get(student.id), 0);
    assert.equal((await studentBrowser.get('/my-events')).location, '/login', 'the logged-in browser is logged out');
    assert.equal(await loginWorks(student, '234567'), false);

    await make(as.admin, 'without-code');
    const rows = await fileRows(as.admin);
    assert.deepEqual(rows.map((row) => row.email), ['rosa@example.is']);
    assert.ok(await loginWorks(student, rows[0].code));
  });

  test('BR-76: an admin cannot invalidate their own code and has no button for it; another admin can', async () => {
    const admin3 = await addUser({ role: 'teacher', name: 'Þriðji Stjórnandi', email: 'thridji@example.is', code: '234567' });
    site.db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(admin3.id);
    const browser = site.browser();
    await browser.login(admin3.kennitala, '234567');
    const own = resultRows((await browser.get('/admin/codes?search=%C3%9Eri%C3%B0ji')).html);
    assert.deepEqual(own, [{ name: 'Þriðji Stjórnandi (þú)', roleOrBraut: 'Kennari', email: 'thridji@example.is', status: 'Með kóða', button: false }]);
    const before = codeHash(admin3.id);
    const res = await browser.post('/admin/codes', { action: 'invalidate', id: String(admin3.id) });
    assert.deepEqual([res.status, res.location], [303, '/admin/codes']);
    assert.match((await browser.get('/admin/codes')).html, /Þú getur ekki ógilt þinn eigin kóða\. Annar stjórnandi getur það\./);
    assert.equal(codeHash(admin3.id), before);
    assert.ok(await loginWorks(admin3, '234567'));

    const other = resultRows((await as.admin.get('/admin/codes?search=%C3%9Eri%C3%B0ji')).html);
    assert.equal(other[0].button, true);
    await as.admin.post('/admin/codes', { action: 'invalidate', id: String(admin3.id) });
    assert.equal(codeHash(admin3.id), null);
    assert.equal((await browser.get('/admin')).location, '/login');
  });

  test('BR-76: an inactive account is refused and nothing changes; an unknown account is 404', async () => {
    const inactive = await addUser({ name: 'Óli Óvirkur', code: '234567', active: false });
    const before = codeHash(inactive.id);
    const res = await as.admin.post('/admin/codes', { action: 'invalidate', id: String(inactive.id) });
    assert.equal(res.status, 303);
    assert.match((await as.admin.get('/admin/codes')).html, /Aðgangurinn er óvirkur, svo kóðinn var ekki ógiltur\./);
    assert.equal(codeHash(inactive.id), before);
    for (const id of ['999999', 'abc', '']) {
      assert.equal((await as.admin.post('/admin/codes', { action: 'invalidate', id })).status, 404, id);
    }
  });

  test('BR-76: invalidating an account that has no code counts as done', async () => {
    const without = await addUser({ name: 'Engill Kóðalaus', email: 'engill@example.is' });
    const res = await as.admin.post('/admin/codes', { action: 'invalidate', id: String(without.id) });
    assert.equal(res.status, 303);
    assert.match((await as.admin.get('/admin/codes')).html, /Kóði ógiltur: Engill Kóðalaus\./);
    assert.equal(codeHash(without.id), null);
  });
});

describe('the audit log (BR-56)', () => {
  const entries = () => site.db.prepare('SELECT actor_id, action, event_id, student_id, details FROM audit_log ORDER BY id').all();
  beforeEach(() => site.db.prepare('DELETE FROM audit_log').run());

  test('BR-56: making a file writes one code-file.make entry with the scope and the number of codes, by the admin, for nobody and no event', async () => {
    await addUser({ name: 'Sigga Nemandi', email: 'sigga@example.is' });
    await addUser({ role: 'teacher', name: 'Tumi Kennari', email: 'tumi@example.is' });
    await make(as.admin, 'without-code');
    const first = await fileRows(as.admin);
    assert.equal(first.length, 2);
    assert.deepEqual(entries().map((e) => ({ ...e, details: JSON.parse(e.details) })), [
      { actor_id: people.admin.id, action: 'code-file.make', event_id: null, student_id: null, details: { scope: 'without-code', count: 2 } },
    ]);

    site.db.prepare('DELETE FROM audit_log').run();
    const res = await make(as.admin2, 'all-students', { confirm: '1' });
    assert.equal(res.status, 303);
    const second = await fileRows(as.admin2);
    assert.deepEqual(entries().map((e) => ({ ...e, details: JSON.parse(e.details) })), [
      { actor_id: people.admin2.id, action: 'code-file.make', event_id: null, student_id: null, details: { scope: 'all-students', count: second.length } },
    ]);
    // Put the kept student's code back for the other tests.
    site.db.prepare('UPDATE users SET code_hash = ? WHERE id = ?').run(await hashCode(people.student.code), people.student.id);
  });

  test('BR-56: the entry holds no code and no email address', async () => {
    await addUser({ name: 'Sigga Nemandi', email: 'sigga@example.is' });
    await addUser({ name: 'Gunnar Nemandi', email: 'gunnar@example.is' });
    await make(as.admin, 'without-code');
    const rows = await fileRows(as.admin);
    assert.equal(rows.length, 2);
    const stored = JSON.stringify(site.db.prepare('SELECT * FROM audit_log').all());
    for (const row of rows) {
      assert.ok(!stored.includes(row.code), 'no code in the log');
      assert.ok(!stored.includes(row.email), 'no email address in the log');
      assert.ok(!stored.includes(row.name), 'no name in the log');
    }
  });

  test('BR-56: nothing is written when no file is made: nobody in scope, busy, or no confirmation', async () => {
    // Nobody is without a code: the four accounts have one.
    assert.equal((await make(as.admin, 'without-code')).status, 303);
    assert.equal(entries().length, 0, 'empty scope');

    for (let i = 0; i < 6; i += 1) await addUser({ name: `Fjöldi ${i}` });
    const { browser } = await freshAdmin();
    const [first, second] = await Promise.all([make(as.admin, 'without-code'), make(browser, 'without-code')]);
    assert.deepEqual([first.status, second.status].sort(), [303, 303]);
    assert.equal(entries().length, 1, 'only the file that was made is logged, not the busy one');

    site.db.prepare('DELETE FROM audit_log').run();
    assert.equal((await make(as.admin, 'all-students')).status, 400);
    assert.equal(entries().length, 0, 'no confirmation');
    site.db.prepare('UPDATE users SET code_hash = ? WHERE id = ?').run(await hashCode(people.student.code), people.student.id);
  });

  test('BR-56: invalidating a code writes one code.invalidate entry for the account, for a student and for a teacher', async () => {
    const student = await addUser({ name: 'Rósa Nemandi', code: '234567' });
    const teacher = await addUser({ role: 'teacher', name: 'Þór Kennari', code: '345678' });
    for (const user of [student, teacher]) {
      await as.admin.post('/admin/codes', { action: 'invalidate', id: String(user.id) });
    }
    assert.deepEqual(entries(), [
      { actor_id: people.admin.id, action: 'code.invalidate', event_id: null, student_id: student.id, details: '{}' },
      { actor_id: people.admin.id, action: 'code.invalidate', event_id: null, student_id: teacher.id, details: '{}' },
    ]);
  });

  test('BR-56: a refused invalidation writes no entry: own account, inactive account, unknown account', async () => {
    const inactive = await addUser({ name: 'Óli Óvirkur', code: '234567', active: false });
    await as.admin.post('/admin/codes', { action: 'invalidate', id: String(people.admin.id) });
    await as.admin.post('/admin/codes', { action: 'invalidate', id: String(inactive.id) });
    await as.admin.post('/admin/codes', { action: 'invalidate', id: '999999' });
    assert.equal(entries().length, 0);
  });
});
