import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createApp } from '../src/app.js';
import { startSite, tempDatabase, testConfig } from './helpers.js';

describe('privacy (BR-57, BR-19)', () => {
  test('BR-57: the only cookie the site sets is the session cookie, and pages load nothing from other sites', async () => {
    const site = await startSite();
    try {
      const admin = await site.addUser({ isAdmin: true });
      const browser = site.browser();
      const pages = [];
      const visit = async (path) => pages.push((await browser.get(path)).html);
      await visit('/');
      await visit('/info');
      await browser.post('/theme', { theme: 'dark', returnTo: '/' });
      await browser.post('/language', { lang: 'en', returnTo: '/' });
      await browser.login(admin.kennitala, admin.code);
      for (const path of ['/teacher', '/admin', '/admin/teachers', '/no-such-page']) await visit(path);
      await browser.post('/admin/teachers', { action: 'create', name: 'Jón', email: 'jon@example.is', kennitala: '0000000042' });
      await browser.post('/logout');
      await visit('/login');

      assert.deepEqual([...browser.cookies.keys()], ['sid']);
      for (const html of pages) {
        assert.doesNotMatch(html, /(?:src|href|action)="(?:https?:)?\/\//, 'no third-party requests');
        for (const [script] of html.matchAll(/<script[^>]*>[\s\S]*?<\/script>/g)) {
          assert.match(script, /^<script src="\/js\/[\w-]+\.js" defer><\/script>$/, 'only the site\'s own script files, nothing inline');
        }
      }
      const cookie = (await site.browser().get('/login')).setCookies[0]; // BR-70: the front page sets none
      assert.match(cookie, /^sid=[^;]+; Path=\/; Expires=[^;]+; HttpOnly; SameSite=Lax$/);
    } finally {
      await site.close();
    }
  });

  test('§9 item 1: in production the session cookie is Secure and HSTS is on', async () => {
    const site = await startSite({ NODE_ENV: 'production', TRUST_PROXY: '1' });
    try {
      const overHttps = await fetch(`${site.baseUrl}/login`, { headers: { 'X-Forwarded-Proto': 'https' } });
      assert.match(overHttps.headers.getSetCookie()[0], /; Secure/);
      assert.match(overHttps.headers.get('strict-transport-security'), /max-age=\d+/);
      const overHttp = await fetch(`${site.baseUrl}/login`);
      assert.deepEqual(overHttp.headers.getSetCookie(), [], 'no cookie over plain HTTP');
    } finally {
      await site.close();
    }
  });

  test('BR-19: the database file contains no plaintext kennitala', async () => {
    const site = await startSite();
    try {
      const admin = await site.addUser({ isAdmin: true });
      const student = await site.addUser({ role: 'student' });
      const browser = site.browser();
      await browser.login(admin.kennitala, admin.code);
      await browser.post('/admin/teachers', { action: 'create', name: 'Jón', email: 'jon@example.is', kennitala: '000000-0042' });
      // A student imported from a CSV file, the way the school adds them (BR-14).
      const csv = 'kennitala;nafn;netfang;braut;afangi\n000000-0055;Gunna Nemandi;gunna@example.is;Listabraut;STÆR2BH05';
      const preview = await browser.upload('/admin/import', Buffer.from(csv));
      const token = /name="token" value="([^"]+)"/.exec(preview.html)[1];
      assert.equal((await browser.post('/admin/import', { action: 'confirm', token })).status, 303);
      // Failed logins: a teacher with no code yet, a wrong code, an unknown kennitala.
      await site.browser().login('000000-0042', '123456');
      await site.browser().login(student.kennitala, '000000');
      await site.browser().login('0000000077', '123456');

      const kennitolur = [admin.kennitala, student.kennitala, '0000000042', '0000000055', '0000000077'];
      const forms = kennitolur.flatMap((k) => [k, `${k.slice(0, 6)}-${k.slice(6)}`]);
      const search = () => {
        const files = [site.dbFile, `${site.dbFile}-wal`, `${site.dbFile}-shm`].filter((file) => fs.existsSync(file));
        assert.ok(files.length >= 1);
        for (const file of files) {
          const bytes = fs.readFileSync(file);
          for (const form of forms) assert.equal(bytes.includes(form), false, `${form} found in ${file}`);
        }
      };
      search(); // including the write-ahead log
      site.db.pragma('wal_checkpoint(TRUNCATE)');
      search(); // and once everything is in the main file

      // The values are there, encrypted.
      assert.equal(site.db.prepare('SELECT COUNT(*) FROM users').pluck().get(), 4);
      const stored = site.db.prepare('SELECT kennitala_enc FROM users WHERE kennitala_hmac = ?').pluck().get(site.kt.hmac('0000000042'));
      assert.equal(site.kt.decrypt(stored), '0000000042');
    } finally {
      await site.close();
    }
  });

  test('BR-75, BR-19, §9 item 10: after a code file is made, no code and no kennitala is in the database file or the logs', async (t) => {
    const lines = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
      t.mock.method(console, method, (...args) => lines.push(args.map(String).join(' ')));
    }
    const site = await startSite();
    try {
      const admin = await site.addUser({ isAdmin: true, email: 'stjornandi@example.is' });
      const people = [
        await site.addUser({ role: 'student', name: 'Gunna Nemandi', email: 'gunna@example.is', code: null }),
        await site.addUser({ role: 'student', name: 'Siggi Nemandi', email: 'siggi@example.is', code: '234567' }),
        await site.addUser({ name: 'Jón Kennari', email: 'jon@example.is', code: null }),
      ];
      const browser = site.browser();
      await browser.login(admin.kennitala, admin.code);
      const codes = [];
      const download = async () => {
        const text = (await browser.get('/admin/codes/file')).html;
        codes.push(...[...text.matchAll(/;(\d{6})\r\n/g)].map((m) => m[1]));
      };
      assert.equal((await browser.post('/admin/codes', { action: 'make', scope: 'without-code' })).status, 303);
      await download();
      assert.equal((await browser.post('/admin/codes', { action: 'make', scope: 'all-students', confirm: '1' })).status, 303);
      await download();
      assert.equal(codes.length, 4);
      await browser.get('/admin/codes?search=Nemandi');
      await browser.post('/admin/codes', { action: 'invalidate', id: String(people[1].id) });
      await browser.post('/admin/codes', { action: 'invalidate', id: String(admin.id) });
      await site.browser().login(people[0].kennitala, codes[0]);

      const kennitolur = [admin, ...people].map((person) => person.kennitala);
      const secrets = [...codes, ...kennitolur, ...kennitolur.map((k) => `${k.slice(0, 6)}-${k.slice(6)}`)];
      const search = () => {
        for (const file of [site.dbFile, `${site.dbFile}-wal`, `${site.dbFile}-shm`].filter((name) => fs.existsSync(name))) {
          const bytes = fs.readFileSync(file);
          for (const secret of secrets) assert.equal(bytes.includes(secret), false, `${secret} found in ${file}`);
        }
      };
      search();
      site.db.pragma('wal_checkpoint(TRUNCATE)');
      search();
      const log = lines.join('\n');
      for (const secret of [...secrets, '@example.is']) assert.ok(!log.includes(secret), `${secret} in the logs`);
    } finally {
      await site.close();
    }
  });
});

describe('the privacy notice (BR-58)', () => {
  const MAILTO = /href="mailto:([^"]*)"/g;
  // The addresses in the page itself; the footer's contact address (BR-58) is tested apart.
  const mailtos = (html) => [...html.replace(/<footer[\s\S]*<\/footer>/, '').matchAll(MAILTO)].map((m) => m[1]);
  const english = async (site) => {
    const browser = site.browser();
    await browser.post('/language', { lang: 'en', returnTo: '/' });
    return browser;
  };

  test('BR-58, BR-73: a guest can read /privacy in both languages, with both addresses, the school\'s name and how long event messages are kept', async () => {
    const site = await startSite();
    try {
      const is = (await site.browser().get('/privacy')).html;
      assert.equal((await site.browser().get('/privacy')).status, 200);
      assert.equal(is.match(/<h1[ >]/g).length, 1);
      assert.match(is, /<h1>Persónuvernd<\/h1>/);
      for (const heading of ['Ábyrgðaraðili', 'Hvaða upplýsingar eru geymdar', 'Hvaðan koma upplýsingarnar', 'Til hvers eru þær notaðar',
        'Hverjir sjá upplýsingarnar', 'Hve lengi eru þær geymdar', 'Vafrakökur', 'Réttur þinn', 'Hafa samband']) {
        assert.match(is, new RegExp(`<h2>${heading}</h2>`));
      }
      assert.match(is, /Prófunarskóli ber ábyrgð á meðferð persónuupplýsinga/);
      // BR-73: the messages posted to an event's participants are kept until the data is deleted.
      assert.match(is, /<h2>Hve lengi eru þær geymdar<\/h2>[\s\S]*?<p>Skilaboð sem þau sem sjá um viðburð birta þátttakendum á vefnum eru geymd og birt þeim sem eru skráðir á viðburðinn, þar til gögnum er eytt\.<\/p>/);
      assert.deepEqual(mailtos(is).sort(), ['personuvernd@example.is', 'sambandi@example.is']);
      assert.match(is, /<a href="https:\/\/www\.personuvernd\.is">personuvernd\.is<\/a>/);
      assert.doesNotMatch(is, /atburð/i);

      const en = (await (await english(site)).get('/privacy')).html;
      assert.match(en, /<h1>Privacy<\/h1>/);
      for (const heading of ['Who is responsible', 'What is stored', 'Where the data comes from', 'What it is used for', 'Who sees the data',
        'How long it is kept', 'Cookies', 'Your rights', 'Contact']) {
        assert.match(en, new RegExp(`<h2>${heading}</h2>`));
      }
      assert.match(en, /Prófunarskóli is responsible for how personal data is handled/);
      assert.match(en, /<p>Messages that an event&#39;s managers post to its participants on the site are kept, and shown to those signed up for the event, until the data is deleted\.<\/p>/);
      assert.deepEqual(mailtos(en).sort(), ['personuvernd@example.is', 'sambandi@example.is']);
    } finally {
      await site.close();
    }
  });

  test('BR-58, BR-74: the notice says how the login code reaches the person, and no longer that the site sends codes or notices', async () => {
    const site = await startSite();
    try {
      const is = (await site.browser().get('/privacy')).html;
      assert.match(is, /<li>Innskráningarkóðinn þinn, aðeins sem tætigildi sem ekki er hægt að lesa kóðann úr\. Þegar kóðinn er búinn til fær stjórnandi hann í skrá með nafni þínu og netfangi, og skólinn sendir þér hann í tölvupósti úr póstkerfi sínu\. Vefurinn sjálfur sendir engan tölvupóst\.<\/li>/);
      assert.match(is, /<li>Það sem þarf til innskráningar: fjöldi misheppnaðra tilrauna, tímabundin læsing eftir of margar tilraunir og innskráningarlota þín\.<\/li>/);
      assert.match(is, /að skólinn geti sent þér innskráningarkóðann þinn,/);
      assert.doesNotMatch(is, /síðast sendur|tilkynningar um viðburði|Fá nýjan kóða/);

      const en = (await (await english(site)).get('/privacy')).html;
      assert.match(en, /<li>Your login code, only as a hash that the code cannot be read from\. When the code is made, an administrator gets it in a file with your name and email address, and the school emails it to you from its own mail system\. The site itself sends no email\.<\/li>/);
      assert.match(en, /<li>What logging in needs: the number of failed attempts, a temporary lock after too many attempts, and your login session\.<\/li>/);
      assert.match(en, /so that the school can send you your login code,/);
      assert.doesNotMatch(en, /last sent|notices about events|Get a new code/);
    } finally {
      await site.close();
    }
  });

  test('BR-58: without a school name the text says "Skólinn" and "The school"', async () => {
    const site = await startSite({ SCHOOL_NAME: '' });
    try {
      assert.match((await site.browser().get('/privacy')).html, /Skólinn ber ábyrgð/);
      assert.match((await (await english(site)).get('/privacy')).html, /The school is responsible/);
    } finally {
      await site.close();
    }
  });

  test('BR-58: with both addresses empty (development) the pages still render, with no empty mailto and no placeholder', async () => {
    const site = await startSite({ NODE_ENV: 'development', CONTACT_EMAIL: '', PRIVACY_EMAIL: '' });
    try {
      for (const browser of [site.browser(), await english(site)]) {
        for (const path of ['/privacy', '/info']) {
          const res = await browser.get(path);
          assert.equal(res.status, 200);
          assert.doesNotMatch(res.html, /mailto:/);
          assert.doesNotMatch(res.html, /class="placeholder"|koma hér þegar skólinn|will be added here/);
          if (path === '/info') assert.match(res.html, /href="\/privacy"/);
          else assert.doesNotMatch(res.html, /<h2>(?:Hafa samband|Contact)<\/h2>/, 'no empty contact section');
        }
      }
    } finally {
      await site.close();
    }
  });

  test('BR-58: with only one address set, only its sentence is shown', async () => {
    const site = await startSite({ NODE_ENV: 'development', PRIVACY_EMAIL: '' });
    try {
      assert.deepEqual(mailtos((await site.browser().get('/privacy')).html), ['sambandi@example.is']);
    } finally {
      await site.close();
    }
  });

  test('BR-58: every page has the footer link to /privacy', async () => {
    const site = await startSite();
    try {
      const student = await site.addUser({ role: 'student' });
      const browser = site.browser();
      await browser.login(student.kennitala, student.code);
      const link = /<footer class="site-footer">[\s\S]*<a href="\/privacy">Persónuvernd<\/a>[\s\S]*<\/footer>/;
      for (const [who, path] of [[site.browser(), '/'], [site.browser(), '/info'], [site.browser(), '/login'], [site.browser(), '/privacy'],
        [site.browser(), '/no-such-page'], [browser, '/'], [browser, '/points']]) {
        const res = await who.get(path);
        assert.match(res.html, link, path);
      }
      assert.match((await (await english(site)).get('/')).html, /<footer[\s\S]*<a href="\/privacy">Privacy<\/a>/);
    } finally {
      await site.close();
    }
  });

  test('BR-58: the footer of every page shows the contact address under "Hafðu samband", and "Upplýsingar" no longer does', async () => {
    const site = await startSite();
    try {
      const student = await site.addUser({ role: 'student' });
      const loggedIn = site.browser();
      await loggedIn.login(student.kennitala, student.code);
      const contact = /<footer class="site-footer">[\s\S]*<p class="site-footer__heading">Hafðu samband<\/p>\s*<p>Netfang: <a href="mailto:sambandi@example\.is">sambandi@example\.is<\/a><\/p>[\s\S]*<\/footer>/;
      for (const [who, path] of [[site.browser(), '/'], [site.browser(), '/info'], [site.browser(), '/login'], [site.browser(), '/no-such-page'], [loggedIn, '/']]) {
        assert.match((await who.get(path)).html, contact, path);
      }
      const is = (await site.browser().get('/info')).html;
      assert.deepEqual(is.match(/mailto:/g), ['mailto:'], 'the footer holds the only address on the page');
      assert.doesNotMatch(is, /Sendu spurningar um Sæludaga|Svona fer vefurinn með persónuupplýsingar|class="placeholder"|koma hér þegar skólinn/);
      const en = (await (await english(site)).get('/info')).html;
      assert.match(en, /<p class="site-footer__heading">Contact<\/p>\s*<p>Email: <a href="mailto:sambandi@example\.is">/);
      assert.doesNotMatch(en, /Send questions about Sæludagar|How the site handles personal data|will be added here/);
    } finally {
      await site.close();
    }
  });

  test('BR-58: the footer has the school\'s name, the three links and the bottom line, and a site without CONTACT_EMAIL has no contact block', async () => {
    const site = await startSite({ NODE_ENV: 'development', CONTACT_EMAIL: '' });
    try {
      const html = (await site.browser().get('/')).html;
      const footer = /<footer class="site-footer">[\s\S]*<\/footer>/.exec(html)[0];
      assert.match(footer, /<p class="site-footer__heading">Prófunarskóli<\/p>/);
      assert.match(footer, /<nav aria-label="Tenglar í síðufæti">[\s\S]*<a href="\/">Heimasíða<\/a>[\s\S]*<a href="\/info">Upplýsingar<\/a>[\s\S]*<a href="\/privacy">Persónuvernd<\/a>/);
      assert.match(footer, /<p class="site-footer__bottom">Sæludagar – Prófunarskóli<\/p>/);
      assert.doesNotMatch(footer, /Hafðu samband|mailto:/);
      const plain = await startSite({ SCHOOL_NAME: '' });
      try {
        assert.match((await plain.browser().get('/')).html, /<p class="site-footer__heading">Sæludagar<\/p>/, 'no school name: the site name');
      } finally {
        await plain.close();
      }
    } finally {
      await site.close();
    }
  });

  test('BR-58, BR-70: a guest opening a page with the footer still gets no session cookie', async () => {
    const site = await startSite();
    try {
      for (const path of ['/', '/info', '/privacy', '/no-such-page']) {
        assert.deepEqual((await site.browser().get(path)).setCookies, [], path);
      }
    } finally {
      await site.close();
    }
  });

  test('BR-58: in production the site refuses to start without both valid addresses', () => {
    const database = tempDatabase();
    try {
      const start = (env) => createApp({ config: testConfig({ NODE_ENV: 'production', ...env }), db: database.db });
      const message = /^CONTACT_EMAIL and PRIVACY_EMAIL must be set to the school's addresses in production \(see docs\/run\.md, "Environment variables"\)\.$/;
      for (const env of [
        { CONTACT_EMAIL: '' }, { PRIVACY_EMAIL: '' }, { CONTACT_EMAIL: '   ' }, { CONTACT_EMAIL: 'ekki-netfang' },
        { PRIVACY_EMAIL: 'a@b' }, { PRIVACY_EMAIL: 'a b@example.is' }, { CONTACT_EMAIL: 'a@@example.is' }, { PRIVACY_EMAIL: 'a@example.' },
      ]) {
        assert.throws(() => start(env), (error) => message.test(error.message), JSON.stringify(env));
      }
      assert.doesNotThrow(() => start({}));
      assert.doesNotThrow(() => createApp({ config: testConfig({ NODE_ENV: 'development', CONTACT_EMAIL: '', PRIVACY_EMAIL: '' }), db: database.db }));
    } finally {
      database.remove();
    }
  });
});
