import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { toIso } from '../src/db/index.js';
import { ROOT_DIR } from '../src/config.js';
import {
  createEvent, deleteEvent, getEvent, moveEvent, ownerCandidates, updateEvent, validateEvent,
} from '../src/services/events.js';
import {
  GPS_NUMBER, insertEvent, jpegWithMetadata, SECRET, startSite, TEST_IMAGES,
} from './helpers.js';

// The front page's "Viðburðir sem þú sérð um" section.
const managedPart = (html) => /id="managed-events"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';

const { png: PNG, jpg: JPG, webp: WEBP } = TEST_IMAGES;

let site;
const people = {};
const as = {};

before(async () => {
  site = await startSite();
  for (const [key, fields] of Object.entries({
    admin: { isAdmin: true, name: 'Anna Stjórnandi' },
    owner: { name: 'Óli Eigandi' },
    coteacher: { name: 'Sara Samkennari' },
    other: { name: 'Gunnar Annar' },
    student: { role: 'student', name: 'Jóna Nemandi' },
    student2: { role: 'student', name: 'Páll Nemandi' },
  })) {
    people[key] = await site.addUser(fields);
    as[key] = site.browser();
    await as[key].login(people[key].kennitala, people[key].code);
  }
  as.guest = site.browser();
  site.db.prepare('UPDATE users SET braut = ? WHERE id = ?').run('Rafmagnsbraut', people.student.id);
  site.db.prepare('UPDATE users SET braut = ? WHERE id = ?').run('Starfsbraut', people.student2.id);
  for (const day of ['2027-03-11', '2027-03-12']) site.db.prepare('INSERT INTO saeludagar_days (day) VALUES (?)').run(day);
});

after(() => site.close());

const fields = (overrides = {}) => ({
  title_is: 'Gönguferð', title_en: '', short_description_is: 'Stutt ganga um nágrennið.', short_description_en: '',
  description_is: 'Fyrsta lína.\nÖnnur lína.', description_en: '',
  host: 'Ferðafélag skólans', event_date: '2027-03-11', start_time: '10:00', end_time: '12:00',
  location: 'Íþróttahús', capacity: '20', fee_isk: '0', ...overrides,
});
const eventRow = (id) => site.db.prepare('SELECT * FROM events WHERE id = ?').get(id);
const imagesOf = (id) => site.db.prepare('SELECT file FROM event_images WHERE event_id = ? ORDER BY position, id').pluck().all(id);
const imageIds = (id) => site.db.prepare('SELECT id FROM event_images WHERE event_id = ? ORDER BY position, id').pluck().all(id);
const brautirOf = (id) => site.db.prepare('SELECT braut FROM event_brautir WHERE event_id = ? ORDER BY braut').pluck().all(id);
const register = (eventId, studentId, attended = 0) => site.db.prepare(`INSERT INTO registrations
  (event_id, student_id, created_at, attended) VALUES (?, ?, ?, ?)`).run(eventId, studentId, toIso(), attended);
const uploads = () => (fs.existsSync(site.config.uploadDir) ? fs.readdirSync(site.config.uploadDir) : []);
const articleOf = (html) => /<article class="event">[\s\S]*?<\/article>/.exec(html)?.[0];

async function create(browser = as.owner, overrides = {}, file) {
  const res = await browser.postForm('/teacher/events/new', fields(overrides), file);
  assert.equal(res.status, 303, res.html);
  return Number(/^\/teacher\/events\/(\d+)$/.exec(res.location)[1]);
}

const publish = (id, browser = as.owner) => browser.post(`/teacher/events/${id}`, { action: 'publish' });

describe('event form and drafts (BR-20 to BR-22)', () => {
  beforeEach(() => site.db.exec('DELETE FROM events'));

  test('BR-20, BR-22: a teacher creates an event with every field, and it starts as a draft', async () => {
    const id = await create(as.owner, {
      title_en: 'Hike', short_description_en: 'A short walk nearby.', description_en: 'In English.', fee_isk: '2500', capacity: '15',
      brautir: ['Rafmagnsbraut', 'Starfsbraut'],
    });
    const event = eventRow(id);
    assert.equal(event.status, 'draft');
    assert.equal(event.owner_id, people.owner.id);
    assert.deepEqual(
      [event.title_is, event.title_en, event.short_description_is, event.short_description_en, event.description_is, event.description_en,
        event.host, event.capacity, event.fee_isk, event.event_date, event.start_time, event.end_time, event.location, imagesOf(id).length],
      ['Gönguferð', 'Hike', 'Stutt ganga um nágrennið.', 'A short walk nearby.', 'Fyrsta lína.\nÖnnur lína.', 'In English.',
        'Ferðafélag skólans', 15, 2500, '2027-03-11', '10:00', '12:00', 'Íþróttahús', 0],
    );
    assert.deepEqual(brautirOf(id), ['Rafmagnsbraut', 'Starfsbraut']);
    assert.match((await as.owner.get(`/teacher/events/${id}`)).html, /Viðburðurinn var vistaður sem drög\./);
  });

  test('BR-20: English is optional; empty English fields are stored as NULL and the fee defaults to 0', async () => {
    const id = await create(as.owner, { fee_isk: '' });
    const event = eventRow(id);
    assert.deepEqual([event.title_en, event.short_description_en, event.description_en, event.fee_isk], [null, null, null, 0]);
  });

  test('BR-20: required fields and whole numbers are checked, and nothing is saved', async () => {
    const res = await as.owner.postForm('/teacher/events/new', fields({
      title_is: ' ', short_description_is: ' ', description_is: '', host: '', location: '', capacity: '0', fee_isk: '-5',
    }));
    assert.equal(res.status, 400);
    assert.equal(res.html.match(/Þetta þarf að fylla út/g).length, 5);
    assert.match(res.html, /Sláðu inn heila tölu, 1 eða hærri/);
    assert.match(res.html, /Sláðu inn heila krónutölu, 0 eða hærri/);
    assert.match(res.html, /Lagaðu villurnar hér fyrir neðan\./);
    for (const [name, value] of [['capacity', '1.5'], ['capacity', 'tíu'], ['fee_isk', '99.9']]) {
      assert.equal((await as.owner.postForm('/teacher/events/new', fields({ [name]: value }))).status, 400, `${name}=${value}`);
    }
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 0);
  });

  test('BR-20: the short description is required, and each is one line of at most 200 characters', async () => {
    const cases = [
      ['short_description_is', '', 'Þetta þarf að fylla út'],
      ['short_description_is', 'x'.repeat(201), 'Textinn er of langur'],
      ['short_description_is', 'Ein lína\nog önnur', 'Textinn er ekki gildur'],
      ['short_description_is', 'Stýristafur \u0007', 'Textinn er ekki gildur'],
      ['short_description_en', 'x'.repeat(201), 'Textinn er of langur'],
      ['short_description_en', 'Two\nlines', 'Textinn er ekki gildur'],
    ];
    for (const [name, value, message] of cases) {
      const res = await as.owner.postForm('/teacher/events/new', fields({ [name]: value }));
      assert.equal(res.status, 400, `${name}=${JSON.stringify(value)}`);
      assert.match(res.html, new RegExp(`id="field-${name}-error">${message}`));
    }
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 0);
    // The service checks it on its own, and 200 characters are allowed.
    const check = (input) => validateEvent({ ...fields(), ...input }, { days: ['2027-03-11'], brautir: [] }).errors;
    assert.equal(check({ short_description_is: ' ' }).short_description_is, 'events.errors.required');
    assert.deepEqual(check({ short_description_is: 'x'.repeat(200), short_description_en: 'y'.repeat(200) }), {});
    const id = await create(as.owner, { short_description_is: 'x'.repeat(200) });
    assert.equal(eventRow(id).short_description_is.length, 200);
  });

  test('BR-20: both short descriptions are saved and come back on the edit form, "Stutt lýsing" above "Nánari lýsing"', async () => {
    const id = await create(as.owner, { short_description_en: 'A short walk nearby.' });
    const form = (await as.owner.get(`/teacher/events/${id}/edit`)).html;
    assert.match(form, /for="field-short_description_is">Stutt lýsing <span[\s\S]*?name="short_description_is" type="text" value="Stutt ganga um nágrennið\."/);
    assert.match(form, /for="field-short_description_en">Stutt lýsing á ensku \(valfrjálst\)<\/label>[\s\S]*?name="short_description_en" type="text" value="A short walk nearby\."[\s\S]*?for="field-description_is">Nánari lýsing <span/);
    assert.match(form, /for="field-description_en">Nánari lýsing á ensku \(valfrjálst\)<\/label>/);
    assert.match(form, />Fyrsta lína\.\nÖnnur lína\.<\/textarea>/);
  });

  test('BR-20: an event saved without a short description must get one the next time it is saved', async () => {
    const id = insertEvent(site.db, people.owner.id, { title_is: 'Gamall viðburður' });
    assert.match((await as.owner.get(`/teacher/events/${id}/edit`)).html, /name="short_description_is" type="text" value=""/);
    const without = await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ short_description_is: '' }));
    assert.equal(without.status, 400);
    assert.match(without.html, /id="field-short_description_is-error">Þetta þarf að fylla út/);
    assert.deepEqual([eventRow(id).title_is, eventRow(id).short_description_is], ['Gamall viðburður', null], 'nothing was saved');
    assert.equal((await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ short_description_is: 'Nú með stuttri lýsingu.' }))).status, 303);
    assert.equal(eventRow(id).short_description_is, 'Nú með stuttri lýsingu.');
  });

  test('BR-21: the date must be a Sæludagar day, and the event must end after it starts', async () => {
    const wrongDay = await as.owner.postForm('/teacher/events/new', fields({ event_date: '2027-03-13' }));
    assert.equal(wrongDay.status, 400);
    assert.match(wrongDay.html, /Veldu einn af Sæludögunum/);
    for (const [start, end] of [['12:00', '12:00'], ['12:00', '10:00']]) {
      const res = await as.owner.postForm('/teacher/events/new', fields({ start_time: start, end_time: end }));
      assert.equal(res.status, 400);
      assert.match(res.html, /Viðburðinum verður að ljúka eftir að hann hefst/);
    }
    assert.equal((await as.owner.postForm('/teacher/events/new', fields({ start_time: '25:00' }))).status, 400);
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 0);
  });

  test('BR-21: a Sæludagar day with events cannot be removed', async () => {
    await create(as.owner, { event_date: '2027-03-12', title_is: 'Bíóferð' });
    const res = await as.admin.post('/admin/settings', { action: 'remove-day', day: '2027-03-12' });
    assert.equal(res.location, '/admin/settings');
    assert.match((await as.admin.get('/admin/settings')).html, /Ekki er hægt að fjarlægja 12\. mars 2027 því viðburðir eru á deginum: Bíóferð\./);
    assert.ok(site.db.prepare('SELECT 1 FROM saeludagar_days WHERE day = ?').get('2027-03-12'));
  });

  test('BR-22: only the owner, co-teachers and admins see a draft; preview, then publish', async () => {
    const id = await create();
    for (const role of ['guest', 'student']) assert.equal((await as[role].get(`/events/${id}`)).status, 404, role);
    assert.equal((await as.other.get(`/teacher/events/${id}`)).status, 403);
    assert.equal((await as.other.get(`/teacher/events/${id}/preview`)).status, 403);
    assert.doesNotMatch((await as.guest.get('/')).html, /Gönguferð/);

    const preview = await as.owner.get(`/teacher/events/${id}/preview`);
    assert.match(preview.html, /<strong>Forskoðun\.<\/strong> Svona sjá nemendur viðburðinn\./);
    assert.equal((await as.admin.get(`/teacher/events/${id}/preview`)).status, 200);

    const res = await publish(id);
    assert.equal(res.location, `/teacher/events/${id}`);
    assert.equal(eventRow(id).status, 'published');
    assert.equal((await as.guest.get(`/events/${id}`)).status, 200);
    assert.match((await as.guest.get('/')).html, /Gönguferð/);
  });

  test('§6: the preview is exactly the public event page', async () => {
    const id = await create(as.owner, { title_en: 'Hike', fee_isk: '1500', brautir: ['Starfsbraut'] });
    await publish(id);
    const previewHtml = (await as.owner.get(`/teacher/events/${id}/preview`)).html;
    const preview = articleOf(previewHtml);
    const page = articleOf((await as.student.get(`/events/${id}`)).html);
    assert.ok(preview);
    // Its way back is the banner's button, not the event page's "Til baka"; and it has no card.
    assert.match(previewHtml, /<a class="button button--secondary" href="\/teacher\/events\/\d+">Aftur í umsjón viðburðar<\/a>/);
    assert.doesNotMatch(previewHtml, /class="back-link"|>Til baka<|event-card|preview-card|Spjaldið á forsíðunni/);
    // The sign-up box differs on purpose: the preview's button cannot be pressed.
    const withoutSignup = (html) => html.replace(/<section class="signup"[\s\S]*?<\/section>/, '');
    assert.equal(withoutSignup(preview), withoutSignup(page));
    assert.match(preview, /<section class="signup"[\s\S]*?<button type="button" class="button" disabled>Skrá mig<\/button>/);
  });

  test('§9 item 3: the multipart event form needs the CSRF token', async () => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields())) form.append(name, value);
    const res = await as.owner.request('POST', '/teacher/events/new', form);
    assert.equal(res.status, 403);
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 0);
  });
});

describe('what guests and students see (BR-23 to BR-26, BR-60)', () => {
  let open;
  let electric;
  let restricted;

  before(async () => {
    site.db.exec('DELETE FROM events');
    open = await create(as.owner, { title_is: 'Opinn viðburður', start_time: '13:00', end_time: '14:00', capacity: '2' });
    electric = await create(as.owner, { title_is: 'Rafmagnsviðburður', brautir: ['Rafmagnsbraut'], start_time: '09:00', end_time: '10:00', fee_isk: '2500' });
    restricted = await create(as.owner, { title_is: 'Starfsbrautarviðburður', brautir: ['Starfsbraut'], event_date: '2027-03-12' });
    await create(as.owner, { title_is: 'Óbirt drög' });
    for (const id of [open, electric, restricted]) await publish(id);
  });

  test('BR-23: guests see only published events, by day and then start time', async () => {
    const home = (await as.guest.get('/')).html;
    assert.doesNotMatch(home, /Óbirt drög/);
    assert.match(home, /<h2 id="day-2027-03-11">11\. mars 2027<\/h2>[\s\S]*Rafmagnsviðburður[\s\S]*Opinn viðburður[\s\S]*<h2 id="day-2027-03-12">12\. mars 2027<\/h2>[\s\S]*Starfsbrautarviðburður/);
    assert.match(home, /Sæludagar: 11\. mars - 12\. mars 2027/);
  });

  test('BR-23: the event page shows the sign-up count and the maximum, and "Uppselt" when full, but never names', async () => {
    register(open, people.student.id);
    let page = (await as.guest.get(`/events/${open}`)).html;
    assert.match(page, /1 \/ 2 skráðir/);
    assert.doesNotMatch(page, /Uppselt/);
    register(open, people.student2.id);
    page = (await as.student.get(`/events/${open}`)).html;
    assert.match(page, /2 \/ 2 skráðir <span class="badge badge--full">Uppselt<\/span>/);
    assert.match((await as.guest.get('/')).html, /<li class="badge badge--full">Uppselt<\/li>/);
    // The student sees their own name in the header, but no participant's name anywhere else.
    assert.doesNotMatch(articleOf(page), /Jóna Nemandi|Páll Nemandi/);
    assert.doesNotMatch(page, /Páll Nemandi/);
    assert.doesNotMatch((await as.guest.get(`/events/${open}`)).html, /Jóna Nemandi|Páll Nemandi/);
    assert.doesNotMatch((await as.guest.get('/')).html, /Jóna Nemandi|Páll Nemandi/);
    site.db.prepare('DELETE FROM registrations').run();
  });

  test('BR-24: an event\'s brautir are shown as "Aðeins fyrir", with no separate badge; an event without brautir has none', async () => {
    const page = (await as.guest.get(`/events/${restricted}`)).html;
    assert.match(page, /<dt>Aðeins fyrir<\/dt>\s*<dd>Starfsbraut<\/dd>/);
    const tagged = (await as.guest.get(`/events/${electric}`)).html;
    assert.match(tagged, /<dt>Aðeins fyrir<\/dt>\s*<dd>Rafmagnsbraut<\/dd>/);
    assert.doesNotMatch(page + tagged, /Aðeins fyrir nemendur brautar|class="badge">Aðeins/);
    assert.doesNotMatch((await as.guest.get(`/events/${open}`)).html, /Aðeins fyrir/);
  });

  test('BR-24: only brautir from the list can be chosen, and the old restriction field is ignored', async () => {
    const flagOnly = await as.owner.postForm('/teacher/events/new', fields({ braut_restricted: '1' }));
    assert.equal(flagOnly.status, 303, 'no braut and the old field: an event for everyone');
    const flagged = Number(/(\d+)$/.exec(flagOnly.location)[1]);
    assert.deepEqual(brautirOf(flagged), []);
    site.db.prepare('DELETE FROM events WHERE id = ?').run(flagged);
    const form = (await as.owner.get('/teacher/events/new')).html;
    assert.doesNotMatch(form, /braut_restricted|Aðeins fyrir nemendur brautar/);
    assert.match(form, /Ef þú velur braut verður viðburðurinn aðeins fyrir nemendur á þeim brautum sem þú velur\. Veldu enga ef hann er fyrir alla\./);
    const unknown = await as.owner.postForm('/teacher/events/new', fields({ brautir: ['Draumabraut'] }));
    assert.equal(unknown.status, 400);
    assert.match(unknown.html, /Veldu brautir af listanum/);
  });

  test('BR-25: filtering by braut shows that braut\'s events and the events for everyone', async () => {
    const titles = (html) => [...html.matchAll(/<h3 class="event-card__title">([^<]+)<\/h3>/g)].map((m) => m[1]);
    const chosen = (html) => [...html.matchAll(/<option value="([^"]*)" selected>/g)].map((m) => m[1]);
    const all = (await as.guest.get('/')).html;
    assert.deepEqual(titles(all), ['Rafmagnsviðburður', 'Opinn viðburður', 'Starfsbrautarviðburður']);
    assert.match(all, /<option value="">Allar brautir<\/option>\s*<option value="Rafmagnsbraut">Rafmagnsbraut<\/option>/);
    assert.deepEqual(chosen(all), []);
    const electricOnly = await as.guest.get('/?braut=Rafmagnsbraut');
    assert.deepEqual(titles(electricOnly.html), ['Rafmagnsviðburður', 'Opinn viðburður']);
    assert.deepEqual(chosen(electricOnly.html), ['Rafmagnsbraut']);
    assert.deepEqual(titles((await as.guest.get('/?braut=Starfsbraut')).html), ['Opinn viðburður', 'Starfsbrautarviðburður']);
    assert.deepEqual(titles((await as.guest.get('/?braut=Engin')).html).length, 3, 'an unknown braut shows everything');
  });

  test('BR-26: the fee is shown in whole krónur, and 0 as "Ókeypis" / "Free"', async () => {
    assert.match((await as.guest.get(`/events/${electric}`)).html, /<dd>2\.500 kr\.<\/dd>/);
    assert.match((await as.guest.get(`/events/${open}`)).html, /<dd>Ókeypis<\/dd>/);
    const english = site.browser();
    await english.post('/language', { lang: 'en', returnTo: '/' });
    assert.match((await english.get(`/events/${electric}`)).html, /<dd>ISK 2,500<\/dd>/);
    assert.match((await english.get(`/events/${open}`)).html, /<dd>Free<\/dd>/);
  });

  test('BR-60: in English the English title and description are shown, or the Icelandic when missing', async () => {
    const both = await create(as.owner, { title_is: 'Skíðaferð', title_en: 'Ski trip', description_is: 'Á íslensku.', description_en: 'In English.' });
    await publish(both);
    const english = site.browser();
    await english.post('/language', { lang: 'en', returnTo: '/' });
    const page = (await english.get(`/events/${both}`)).html;
    assert.match(page, /<h1>Ski trip<\/h1>/);
    assert.match(page, /In English\./);
    assert.doesNotMatch(page, /Á íslensku\./);
    const fallback = (await english.get(`/events/${open}`)).html;
    assert.match(fallback, /<h1>Opinn viðburður<\/h1>/);
    assert.match(fallback, /Fyrsta lína\.\nÖnnur lína\./);
    assert.match((await as.guest.get(`/events/${both}`)).html, /<h1>Skíðaferð<\/h1>/);
  });

  test('BR-20, BR-60: the card shows the short description, the English one in English or else the Icelandic, and the start of the description when there is none', async () => {
    const at = { event_date: '2027-03-12', start_time: '15:00', end_time: '16:00' };
    const both = insertEvent(site.db, people.owner.id, {
      ...at, title_is: 'Með stuttri lýsingu', short_description_is: 'Stutt á íslensku.', short_description_en: 'Short in English.', description_is: 'Löng lýsing sem kortið sýnir ekki.',
    });
    const icelandic = insertEvent(site.db, people.owner.id, { ...at, title_is: 'Aðeins á íslensku', short_description_is: 'Bara íslenska.' });
    const old = insertEvent(site.db, people.owner.id, { ...at, title_is: 'Án stuttrar lýsingar', description_is: 'Fyrsta lína.\nÖnnur lína.' });
    const summaryOf = (html, title) => new RegExp(`<article class="event-card">(?:(?!</article>)[\\s\\S])*?${title}[\\s\\S]*?<p class="event-card__summary">([^<]*)</p>`).exec(html)?.[1];
    try {
      const home = (await as.guest.get('/')).html;
      assert.equal(summaryOf(home, 'Með stuttri lýsingu'), 'Stutt á íslensku.');
      assert.equal(summaryOf(home, 'Aðeins á íslensku'), 'Bara íslenska.');
      assert.equal(summaryOf(home, 'Án stuttrar lýsingar'), 'Fyrsta lína. Önnur lína.', 'the start of the description');
      assert.doesNotMatch(home, /Löng lýsing sem kortið sýnir ekki/);
      const english = site.browser();
      await english.post('/language', { lang: 'en', returnTo: '/' });
      const en = (await english.get('/')).html;
      assert.equal(summaryOf(en, 'Með stuttri lýsingu'), 'Short in English.');
      assert.equal(summaryOf(en, 'Aðeins á íslensku'), 'Bara íslenska.', 'BR-60: falls back to the Icelandic');
    } finally {
      for (const id of [both, icelandic, old]) site.db.prepare('DELETE FROM events WHERE id = ?').run(id);
    }
  });

  test('BR-61: the Icelandic event pages say "viðburður", never "atburður"', async () => {
    for (const url of ['/', `/events/${open}`]) assert.doesNotMatch((await as.guest.get(url)).html, /atburð/i, url);
    for (const url of ['/', '/teacher/events/new', `/teacher/events/${open}`, `/teacher/events/${open}/edit`]) {
      assert.doesNotMatch((await as.owner.get(url)).html, /atburð/i, url);
    }
  });
});

describe('event images (BR-27)', () => {
  beforeEach(() => site.db.exec('DELETE FROM events'));

  test('BR-27: JPG, PNG and WebP are saved under random names outside public/ and served from /uploads', async () => {
    for (const [bytes, type] of [[PNG, 'image/png'], [JPG, 'image/jpeg'], [WEBP, 'image/webp']]) {
      const id = await create(as.owner, {}, { bytes, name: 'mynd.bin' });
      const [file] = imagesOf(id);
      assert.match(file, /^[0-9a-f-]{36}\.(png|jpg|webp)$/);
      assert.ok(fs.existsSync(path.join(site.config.uploadDir, file)));
      assert.ok(!path.resolve(site.config.uploadDir).startsWith(path.join(ROOT_DIR, 'public')));
      const res = await fetch(`${site.baseUrl}/uploads/${file}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), type);
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
    }
    assert.equal((await fetch(`${site.baseUrl}/uploads/..%2F..%2Fpackage.json`)).status, 404);
    assert.equal((await fetch(`${site.baseUrl}/uploads/not-a-uuid.png`)).status, 404);
  });

  test('BR-27: a file that is not an image, or an image over 2 MB, is refused', async () => {
    const before = uploads().length;
    const text = await as.owner.postForm('/teacher/events/new', fields(), { bytes: Buffer.from('<svg onload="x"></svg>'), name: 'mynd.png', type: 'image/png' });
    assert.equal(text.status, 400);
    assert.match(text.html, /<p class="field__error" id="event-images-error">Myndin verður að vera JPG, PNG eða WebP\.<\/p>/);
    const big = await as.owner.postForm('/teacher/events/new', fields(), { bytes: Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]) });
    assert.equal(big.status, 400);
    assert.match(big.html, /<p class="field__error" id="event-images-error">Myndin er of stór\. Hámarkið er 2 MB\.<\/p>/);
    assert.equal(uploads().length, before);
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 0);
  });

  test('BR-27: without an image the default image is shown; images are added after the saved ones, and a removed one is deleted', async () => {
    const id = await create();
    await publish(id);
    const page = async () => (await as.guest.get(`/events/${id}`)).html;
    assert.match(await page(), /<img class="gallery__image" src="\/img\/default-event\.svg" alt="Gönguferð">/);
    assert.doesNotMatch(await page(), /data-gallery/, 'nothing to step through');
    assert.equal((await fetch(`${site.baseUrl}/img/default-event.svg`)).status, 200);

    await as.owner.postForm(`/teacher/events/${id}/edit`, fields(), { bytes: PNG });
    const [first] = imagesOf(id);
    assert.match(await page(), new RegExp(`<img class="gallery__image" src="/uploads/${first}" alt="Gönguferð">`));
    assert.doesNotMatch(await page(), /data-gallery/, 'one image has no arrows');

    await as.owner.postForm(`/teacher/events/${id}/edit`, fields(), { bytes: JPG });
    const [, second] = imagesOf(id);
    assert.deepEqual(imagesOf(id), [first, second], 'a new image goes after the saved one');
    assert.ok(uploads().includes(first) && uploads().includes(second));

    await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ remove_images: String(imageIds(id)[0]) }));
    assert.deepEqual(imagesOf(id), [second]);
    assert.ok(!uploads().includes(first), 'the removed image is deleted');
    assert.ok(uploads().includes(second));

    await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ title_is: 'Nýtt heiti' }));
    assert.deepEqual(imagesOf(id), [second], 'saving without touching the images keeps them');
  });

  test('BR-27: an event has up to 5 images; a sixth is refused, by upload and by adding to saved ones', async () => {
    const five = Array.from({ length: 5 }, (_, n) => ({ bytes: PNG, name: `mynd-${n + 1}.png` }));
    const id = await create(as.owner, {}, five);
    assert.equal(imagesOf(id).length, 5);
    assert.equal(new Set(imagesOf(id)).size, 5, 'each under its own name');
    const before = uploads().length;

    const sixth = await as.owner.postForm(`/teacher/events/${id}/edit`, fields(), { bytes: JPG });
    assert.equal(sixth.status, 400);
    assert.match(sixth.html, /<p class="field__error" id="event-images-error">Viðburður má mest hafa 5 myndir\. Fjarlægðu mynd til að bæta annarri við\.<\/p>/);
    assert.equal(imagesOf(id).length, 5);
    assert.equal(uploads().length, before, 'the refused file is not kept');

    const six = await as.owner.postForm('/teacher/events/new', fields({ title_is: 'Sex myndir' }), [...five, { bytes: JPG }]);
    assert.equal(six.status, 400);
    assert.match(six.html, /Viðburður má mest hafa 5 myndir\./);
    assert.equal(site.db.prepare("SELECT COUNT(*) FROM events WHERE title_is = 'Sex myndir'").pluck().get(), 0);
    assert.equal(uploads().length, before);

    // Removing one and adding one in the same save stays at five.
    const swapped = await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ remove_images: String(imageIds(id)[4]) }), { bytes: WEBP });
    assert.equal(swapped.status, 303);
    assert.equal(imagesOf(id).length, 5);
    assert.match(imagesOf(id)[4], /\.webp$/);
    assert.equal(uploads().length, before);
  });

  test('BR-27: a remove box naming another event\'s image does nothing to it', async () => {
    const mine = await create(as.owner, { title_is: 'Minn' }, { bytes: PNG });
    const theirs = await create(as.owner, { title_is: 'Hinn' }, { bytes: JPG });
    const res = await as.owner.postForm(`/teacher/events/${mine}/edit`, fields({ title_is: 'Minn' }), undefined)
      .then(() => as.owner.postForm(`/teacher/events/${mine}/edit`, fields({ title_is: 'Minn', remove_images: String(imageIds(theirs)[0]) })));
    assert.equal(res.status, 303);
    assert.equal(imagesOf(theirs).length, 1, 'the other event keeps its image');
    assert.equal(imagesOf(mine).length, 1);
    assert.ok(uploads().includes(imagesOf(theirs)[0]), 'and its file');
  });

  test('BR-27: the first image is the one on the card, and the event page steps through them all', async () => {
    const id = await create(as.owner, {}, [{ bytes: PNG }, { bytes: JPG }, { bytes: WEBP }]);
    await publish(id);
    const [first, second, third] = imagesOf(id);
    assert.match((await as.guest.get('/')).html, new RegExp(`<img class="event-card__image" src="/uploads/${first}" alt="Gönguferð"`));

    const html = (await as.guest.get(`/events/${id}`)).html;
    const gallery = /<section class="event-box gallery[\s\S]*?<\/section>/.exec(html)[0];
    assert.match(gallery, /class="event-box gallery gallery--many" data-gallery>/);
    assert.deepEqual([...gallery.matchAll(/<img class="gallery__image" src="\/uploads\/([^"]+)" alt="([^"]+)"/g)].map((m) => [m[1], m[2]]), [
      [first, 'Gönguferð, mynd 1 af 3'], [second, 'Gönguferð, mynd 2 af 3'], [third, 'Gönguferð, mynd 3 af 3'],
    ]);
    // The arrows are there for the script to show; without it the strip scrolls and takes focus.
    assert.match(gallery, /<ul class="gallery__strip" tabindex="0" aria-label="Myndir af viðburðinum" data-gallery-strip>/);
    assert.match(gallery, /data-gallery-previous hidden>[\s\S]*?Fyrri mynd[\s\S]*?data-gallery-next hidden>[\s\S]*?Næsta mynd/);
    assert.match(gallery, /data-gallery-count data-label="Mynd \{n\} af 3">3 myndir<\/p>/);
    assert.match(html, /<script src="\/js\/gallery\.js" defer><\/script>/);
    // The edit form lists the saved images, each with its own remove box.
    const form = (await as.owner.get(`/teacher/events/${id}/edit`)).html;
    assert.equal([...form.matchAll(/name="remove_images" value="\d+" data-saved-image/g)].length, 3);
    assert.match(form, /name="images" type="file" multiple accept="image\/jpeg,image\/png,image\/webp"/);
  });

  test('BR-27: the arrows go round with copies the script adds, so the server sends each image once', async () => {
    const id = await create(as.owner, {}, [{ bytes: PNG }, { bytes: JPG }, { bytes: WEBP }]);
    await publish(id);
    const html = (await as.guest.get(`/events/${id}`)).html;
    const gallery = /<section class="event-box gallery[\s\S]*?<\/section>/.exec(html)[0];
    // The server sends each image once; the copies that let the arrows go round come from the
    // script, which hides them from screen readers and focus and never counts them.
    assert.equal(gallery.match(/<li class="gallery__slide">/g).length, 3);
    assert.doesNotMatch(gallery, /aria-hidden="true"><img|data-gallery-copy|inert/);
    const script = fs.readFileSync(new URL('../public/js/gallery.js', import.meta.url), 'utf8');
    for (const part of ["setAttribute('aria-hidden', 'true')", 'copy.inert = true', "image.alt = ''", 'prefers-reduced-motion: reduce', "addEventListener('scrollend'", 'setTimeout(settled']) {
      assert.ok(script.includes(part), part);
    }

  });
});

describe('event images without metadata (BR-71)', () => {
  beforeEach(() => site.db.exec('DELETE FROM events'));

  // Whether a file still holds anything the test put in: a SECRET text or the GPS position.
  const leaks = (bytes) => {
    const gps = Buffer.alloc(4);
    gps.writeUInt32LE(GPS_NUMBER);
    return bytes.includes(SECRET) || bytes.includes(gps);
  };
  const photo = () => jpegWithMetadata(JPG, { orientation: 6 }).bytes;
  const unreadable = () => JPG.subarray(0, JPG.length - 10); // cut off in the image data
  const stored = (file) => fs.readFileSync(path.join(site.config.uploadDir, file));

  test('BR-71: an image with GPS metadata is stored and served without it', async () => {
    assert.ok(leaks(photo()), 'the test photo carries the metadata');
    const id = await create(as.owner, {}, { bytes: photo(), name: 'IMG_0001.jpg', type: 'image/jpeg' });
    const [file] = imagesOf(id);
    assert.ok(!leaks(stored(file)), 'the stored file');
    assert.deepEqual([...stored(file).subarray(0, 2), ...stored(file).subarray(-2)], [0xff, 0xd8, 0xff, 0xd9]);
    assert.ok(stored(file).includes(Buffer.from('Exif\0\0', 'latin1')), 'the orientation is kept');
    const res = await fetch(`${site.baseUrl}/uploads/${file}`);
    assert.equal(res.status, 200);
    const served = Buffer.from(await res.arrayBuffer());
    assert.ok(!leaks(served), 'the served file');
    assert.deepEqual(served, stored(file));
  });

  test('BR-71: an image that cannot be read is refused in both languages, and nothing is saved', async () => {
    const before = uploads().length;
    const res = await as.owner.postForm('/teacher/events/new', fields(), { bytes: unreadable(), name: 'mynd.jpg', type: 'image/jpeg' });
    assert.equal(res.status, 400);
    assert.match(res.html, /<p class="field__error" id="event-images-error">Ekki tókst að lesa myndina\. Vistaðu hana aftur sem JPG, PNG eða WebP og reyndu á ný\.<\/p>/);

    const english = site.browser();
    await english.login(people.owner.kennitala, people.owner.code);
    await english.post('/language', { lang: 'en', returnTo: '/' });
    const inEnglish = await english.postForm('/teacher/events/new', fields(), [{ bytes: PNG }, { bytes: unreadable() }]);
    assert.equal(inEnglish.status, 400);
    assert.match(inEnglish.html, /<p class="field__error" id="event-images-error">The image could not be read\. Save it again as JPG, PNG or WebP and try once more\.<\/p>/);
    assert.equal(uploads().length, before, 'no file is left in the upload folder, not even the good one');
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 0);
  });

  test('BR-71: the edit form stores added images without metadata and refuses an unreadable one', async () => {
    const id = await create();
    const added = await as.owner.postForm(`/teacher/events/${id}/edit`, fields(), { bytes: photo(), name: 'IMG_0002.jpg' });
    assert.equal(added.status, 303, added.html);
    const [file] = imagesOf(id);
    assert.ok(!leaks(stored(file)));

    const before = uploads().length;
    const refused = await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ title_is: 'Ekki vistað' }), { bytes: unreadable() });
    assert.equal(refused.status, 400);
    assert.match(refused.html, /<p class="field__error" id="event-images-error">Ekki tókst að lesa myndina\./);
    assert.equal(uploads().length, before);
    assert.deepEqual(imagesOf(id), [file]);
    assert.equal(eventRow(id).title_is, 'Gönguferð');
  });
});

describe('editing and deleting (BR-28 to BR-30)', () => {
  beforeEach(() => site.db.exec('DELETE FROM events; DELETE FROM email_outbox; DELETE FROM audit_log'));

  test('BR-28: a published event can be edited, but the maximum cannot go below the sign-ups', async () => {
    const id = await create(as.owner, { capacity: '5' });
    await publish(id);
    register(id, people.student.id);
    register(id, people.student2.id);
    const tooLow = await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ capacity: '1' }));
    assert.equal(tooLow.status, 400);
    assert.match(tooLow.html, /Hámarkið má ekki vera lægra en fjöldi skráðra/);
    const ok = await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ capacity: '2', title_is: 'Breytt heiti' }));
    assert.equal(ok.location, `/teacher/events/${id}`);
    assert.deepEqual([eventRow(id).capacity, eventRow(id).title_is, eventRow(id).status], [2, 'Breytt heiti', 'published']);
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM email_outbox').pluck().get(), 0, 'a new title emails nobody');
  });

  test('BR-28, BR-21: the save checks the sign-ups and the day again, in case they changed while the form was read', async () => {
    const id = await create(as.owner, { capacity: '5' });
    const event = getEvent(site.db, id); // read before the form, with 0 sign-ups
    const days = ['2027-03-11', '2027-03-12', '2027-03-20'];
    const { values, errors } = validateEvent(fields({ capacity: '1' }), { days, brautir: [], signups: event.signups });
    assert.deepEqual(errors, {});
    register(id, people.student.id); // two sign-ups land meanwhile
    register(id, people.student2.id);
    assert.deepEqual(updateEvent(site.db, event, values), { field: 'capacity', error: 'events.errors.capacityBelowSignups' });
    assert.equal(eventRow(id).capacity, 5);

    site.db.prepare('INSERT INTO saeludagar_days (day) VALUES (?)').run('2027-03-20');
    const later = validateEvent(fields({ event_date: '2027-03-20' }), { days, brautir: [] });
    site.db.prepare('DELETE FROM saeludagar_days WHERE day = ?').run('2027-03-20'); // the admin removes the day meanwhile
    assert.deepEqual(createEvent(site.db, people.owner.id, later.values, null), { field: 'event_date', error: 'events.errors.date' });
    assert.equal(site.db.prepare("SELECT COUNT(*) FROM events WHERE event_date = '2027-03-20'").pluck().get(), 0);
  });

  test('BR-28: changing the date, times or location emails every student signed up', async () => {
    const id = await create(as.owner, { title_en: 'Hike' });
    await publish(id);
    register(id, people.student.id);
    register(id, people.student2.id);
    await as.owner.postForm(`/teacher/events/${id}/edit`, fields({ title_en: 'Hike', event_date: '2027-03-12', location: 'Fjallið' }));
    const queued = site.db.prepare('SELECT kind, priority, user_id FROM email_outbox ORDER BY user_id').all();
    assert.deepEqual(queued, [
      { kind: 'event_changed', priority: 1, user_id: people.student.id },
      { kind: 'event_changed', priority: 1, user_id: people.student2.id },
    ]);
    const [email] = await site.sendEmails();
    assert.equal(email.subject, 'Breyting á viðburði: Gönguferð / Event changed: Hike');
    const is = email.text.indexOf('Breyting hefur orðið á viðburðinum Gönguferð sem þú skráðir þig á.');
    const en = email.text.indexOf('The event Hike that you signed up for has changed.');
    assert.ok(is >= 0 && en > is, 'Icelandic first, then English (BR-52)');
    assert.match(email.text, /Nú:\n {2}12\. mars 2027, kl\. 10:00–12:00\n {2}Fjallið\n\nÁður:\n {2}11\. mars 2027, kl\. 10:00–12:00\n {2}Íþróttahús/);
    assert.match(email.text, /Now:\n {2}12 March 2027, 10:00–12:00/);
    assert.match(email.text, new RegExp(`/events/${id}$`, 'm'));
  });

  test('BR-29: the owner deletes an event after confirming; students get an email and their sign-ups go', async () => {
    const id = await create(as.owner, {}, [{ bytes: PNG }, { bytes: JPG }]);
    await publish(id);
    register(id, people.student.id);
    const images = imagesOf(id);

    const unconfirmed = await as.owner.post(`/teacher/events/${id}`, { action: 'delete' });
    assert.equal(unconfirmed.location, `/teacher/events/${id}`);
    assert.ok(eventRow(id));

    const res = await as.owner.post(`/teacher/events/${id}`, { action: 'delete', confirm: '1' });
    assert.equal(res.location, '/#managed-events');
    assert.match((await as.owner.get('/')).html, /Viðburðinum var eytt: Gönguferð/);
    assert.equal(eventRow(id), undefined);
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM registrations WHERE event_id = ?').pluck().get(id), 0);
    assert.equal(images.length, 2);
    assert.ok(images.every((image) => !uploads().includes(image)), 'the image files are deleted');
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM event_images').pluck().get(), 0);
    assert.deepEqual(site.db.prepare('SELECT actor_id, action, event_id, student_id FROM audit_log').all(), [
      { actor_id: people.owner.id, action: 'signup.delete', event_id: id, student_id: people.student.id },
    ]);
    const [email] = await site.sendEmails();
    assert.equal(email.subject, 'Viðburði aflýst: Gönguferð / Event cancelled: Gönguferð');
    assert.match(email.text, /hefur verið aflýst:\n\n {2}Gönguferð\n {2}11\. mars 2027, kl\. 10:00–12:00/);
  });

  test('BR-29: deleting an event that is already gone does not throw and returns no images', async () => {
    const id = await create();
    const event = getEvent(site.db, id);
    register(id, people.student.id);
    assert.deepEqual(deleteEvent(site.db, event, people.owner.id).images, []);
    const emails = site.db.prepare('SELECT COUNT(*) FROM email_outbox').pluck().get();
    const audits = site.db.prepare('SELECT COUNT(*) FROM audit_log').pluck().get();
    assert.deepEqual(deleteEvent(site.db, event, people.owner.id), { images: [] });
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM email_outbox').pluck().get(), emails);
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM audit_log').pluck().get(), audits);
  });

  test('BR-29: a co-teacher cannot delete; nobody can once attendance is marked; an admin can delete any event', async () => {
    const id = await create();
    site.db.prepare('INSERT INTO event_coteachers (event_id, teacher_id) VALUES (?, ?)').run(id, people.coteacher.id);
    assert.equal((await as.coteacher.post(`/teacher/events/${id}`, { action: 'delete', confirm: '1' })).status, 403);
    assert.doesNotMatch((await as.coteacher.get(`/teacher/events/${id}`)).html, /Eyða viðburði/);

    register(id, people.student.id, 1);
    const page = (await as.owner.get(`/teacher/events/${id}`)).html;
    assert.match(page, /Ekki er hægt að eyða viðburðinum því mæting hefur verið skráð\./);
    assert.match(page, /<button type="button" class="button button--secondary" disabled>Eyða viðburði<\/button>/);
    await as.owner.post(`/teacher/events/${id}`, { action: 'delete', confirm: '1' });
    assert.ok(eventRow(id), 'still there');

    site.db.prepare('UPDATE registrations SET attended = 0').run();
    const byAdmin = await as.admin.post(`/teacher/events/${id}`, { action: 'delete', confirm: '1' });
    assert.equal(byAdmin.location, '/#managed-events');
    assert.equal(eventRow(id), undefined);
  });

  test('BR-30: special and trip events follow the same rules as any other event', async () => {
    const trip = await create(as.owner, { title_is: 'Skíðaferð í Bláfjöll', fee_isk: '5000', capacity: '30' });
    assert.equal(eventRow(trip).status, 'draft');
    const offDay = await as.owner.postForm('/teacher/events/new', fields({ title_is: 'Sérviðburður', event_date: '2027-04-01' }));
    assert.equal(offDay.status, 400);
  });
});

describe('"Breyta" in the dialog on the management page (§6, BR-28)', () => {
  beforeEach(() => site.db.exec('DELETE FROM events; DELETE FROM email_outbox'));

  // Saves the way public/js/event-dialog.js does: multipart, the token in a field and a header, asking for JSON.
  async function saveFromDialog(browser, id, values, { files = [], token } = {}) {
    const csrf = token === undefined ? await browser.csrfToken('/') : token;
    const form = new FormData();
    if (csrf) form.append('_csrf', csrf);
    for (const [name, value] of Object.entries(values)) {
      for (const item of [].concat(value)) form.append(name, String(item));
    }
    for (const file of files) form.append('images', new Blob([file.bytes], { type: file.type }), file.name);
    const res = await browser.request('POST', `/teacher/events/${id}/edit`, form, { Accept: 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) });
    return { status: res.status, location: res.location, body: res.html.startsWith('{') ? JSON.parse(res.html) : null };
  }
  const dialogOf = (html) => /<dialog class="modal" id="edit-event-dialog"[\s\S]*?<\/dialog>/.exec(html)?.[0];
  const eventCount = () => site.db.prepare('SELECT COUNT(*) FROM events').pluck().get();
  const full = () => fields({
    title_is: 'Gönguferð', title_en: 'Hike', short_description_is: 'Stutt ganga.', short_description_en: 'A short walk.',
    description_is: 'Fyrsta lína.\nÖnnur lína.', description_en: 'In English.', host: 'Ferðafélagið', event_date: '2027-03-12',
    start_time: '13:00', end_time: '15:30', location: 'Esjan', capacity: '12', fee_isk: '1500', brautir: ['Starfsbraut'],
  });

  test('§6, BR-20: the management page holds the dialog with every saved value and the saved images, for the owner, a co-teacher and an admin', async () => {
    const id = await create(as.owner, full(), [{ bytes: PNG, type: 'image/png' }, { bytes: JPG, type: 'image/jpeg', name: 'mynd.jpg' }]);
    site.db.prepare('INSERT INTO event_coteachers (event_id, teacher_id) VALUES (?, ?)').run(id, people.coteacher.id);
    const [first, second] = imageIds(id);
    const [firstFile, secondFile] = imagesOf(id);
    for (const browser of [as.owner, as.coteacher, as.admin]) {
      const page = (await browser.get(`/teacher/events/${id}`)).html;
      // Without JavaScript "Breyta" is still the link to the edit page.
      assert.match(page, new RegExp(`<a class="button button--secondary" href="/teacher/events/${id}/edit" data-open-event-dialog="edit">Breyta</a>`));
      const dialog = dialogOf(page);
      assert.ok(dialog, 'the dialog is on the page');
      assert.match(dialog, /data-event-dialog="edit"/);
      assert.match(dialog, new RegExp(`<form class="modal__form" method="post" action="/teacher/events/${id}/edit" enctype="multipart/form-data"`));
      assert.match(dialog, /<h2 id="edit-event-heading">Breyta viðburði<\/h2>/);
      for (const [name, value] of [['title_is', 'Gönguferð'], ['title_en', 'Hike'], ['short_description_is', 'Stutt ganga.'],
        ['short_description_en', 'A short walk.'], ['host', 'Ferðafélagið'], ['start_time', '13:00'], ['end_time', '15:30'],
        ['location', 'Esjan'], ['capacity', '12'], ['fee_isk', '1500']]) {
        assert.match(dialog, new RegExp(`name="${name}" type="[a-z]+" value="${value}"`), name);
      }
      assert.match(dialog, /name="description_is"[^>]*>Fyrsta lína\.\nÖnnur lína\.<\/textarea>/);
      assert.match(dialog, /name="description_en"[^>]*>In English\.<\/textarea>/);
      assert.match(dialog, /<option value="2027-03-12" selected>/);
      assert.doesNotMatch(dialog, /<option value="2027-03-11" selected>/);
      assert.match(dialog, /value="Starfsbraut" checked>/);
      assert.doesNotMatch(dialog, /value="Rafmagnsbraut" checked>/);
      assert.match(dialog, new RegExp(`<img class="image-list__thumb" src="/uploads/${firstFile}"[\\s\\S]*name="remove_images" value="${first}" data-saved-image>`));
      assert.match(dialog, new RegExp(`<img class="image-list__thumb" src="/uploads/${secondFile}"[\\s\\S]*name="remove_images" value="${second}" data-saved-image>`));
      assert.match(dialog, /data-image-picker data-max="5"/);
      assert.match(dialog, /<button type="submit" autocomplete="off" class="button" data-save>Vista<\/button>/);
      assert.match(page, /<script src="\/js\/image-preview\.js" defer><\/script>\s*<script src="\/js\/event-dialog\.js" defer><\/script>/);
    }
    assert.equal((await as.other.get(`/teacher/events/${id}`)).status, 403, 'nobody else gets the page or its dialog');
    assert.equal((await as.student.get(`/teacher/events/${id}`)).status, 403);
  });

  test('§6: with no Sæludagar days there is no dialog, and "Breyta" goes to the edit page', async () => {
    const id = await create();
    const days = site.db.prepare('SELECT day FROM saeludagar_days').pluck().all();
    site.db.prepare('DELETE FROM saeludagar_days').run();
    try {
      const page = (await as.owner.get(`/teacher/events/${id}`)).html;
      assert.match(page, new RegExp(`<a class="button button--secondary" href="/teacher/events/${id}/edit">Breyta</a>`));
      assert.doesNotMatch(page, /<dialog|data-open-event-dialog|event-dialog\.js/);
    } finally {
      for (const day of days) site.db.prepare('INSERT INTO saeludagar_days (day) VALUES (?)').run(day);
    }
  });

  test('BR-28, §6: saving from the dialog changes that event, creates no other, and the page then shows the new values', async () => {
    const id = await create(as.owner, full(), [{ bytes: PNG, type: 'image/png' }, { bytes: JPG, type: 'image/jpeg', name: 'mynd.jpg' }]);
    await publish(id);
    register(id, people.student2.id);
    const [kept, removed] = imageIds(id);
    const [keptFile, removedFile] = imagesOf(id);
    const count = eventCount();

    const res = await saveFromDialog(as.owner, id, { ...full(), title_is: 'Breytt ganga', short_description_is: 'Ný stutt lýsing.', fee_isk: '2000', location: 'Úlfarsfell', remove_images: String(removed) },
      { files: [{ bytes: WEBP, type: 'image/webp', name: 'ny.webp' }] });
    assert.deepEqual([res.status, res.body], [200, { ok: true }]);
    assert.equal(eventCount(), count, 'no new event');
    const row = eventRow(id);
    assert.deepEqual([row.title_is, row.short_description_is, row.fee_isk, row.location, row.status], ['Breytt ganga', 'Ný stutt lýsing.', 2000, 'Úlfarsfell', 'published']);
    assert.deepEqual(imageIds(id).slice(0, 1), [kept]);
    const files = imagesOf(id);
    assert.equal(files.length, 2);
    assert.equal(files[0], keptFile);
    assert.match(files[1], /\.webp$/);
    assert.ok(!uploads().includes(removedFile), 'the removed image file is deleted');
    // BR-28: a new location queues the change email to everyone signed up.
    assert.deepEqual(site.db.prepare('SELECT kind, user_id FROM email_outbox').all(), [{ kind: 'event_changed', user_id: people.student2.id }]);

    const page = (await as.owner.get(`/teacher/events/${id}`)).html;
    assert.match(page, /Breytingarnar voru vistaðar\./);
    assert.match(page, /<h1>Breytt ganga<\/h1>/);
    assert.match(page, /<dd>Úlfarsfell<\/dd>/);
    assert.match(dialogOf(page), /name="title_is" type="text" value="Breytt ganga"/);
    assert.match(dialogOf(page), /name="fee_isk" type="number" value="2000"/);
  });

  test('BR-28, §6: with an invalid field the dialog gets the errors, and nothing is saved', async () => {
    const id = await create(as.owner, full(), [{ bytes: PNG, type: 'image/png' }]);
    await publish(id);
    register(id, people.student.id);
    register(id, people.student2.id);
    const before = eventRow(id);
    const files = uploads().length;
    const res = await saveFromDialog(as.owner, id, { ...full(), title_is: '', capacity: '1' }, { files: [{ bytes: WEBP, type: 'image/webp', name: 'ny.webp' }] });
    assert.equal(res.status, 400);
    assert.equal(res.body.ok, false);
    assert.deepEqual(Object.keys(res.body.errors).sort(), ['capacity', 'title_is']);
    assert.match(res.body.errors.capacity, /Hámarkið má ekki vera lægra en fjöldi skráðra/);
    assert.deepEqual(eventRow(id), before, 'nothing changed');
    assert.equal(uploads().length, files, 'no image was saved');
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM email_outbox').pluck().get(), 0);
  });

  test('§9 items 3 and 8: the dialog\'s save needs the CSRF token and the right to edit the event', async () => {
    const id = await create(as.owner, full());
    const before = eventRow(id);
    const noToken = await saveFromDialog(as.owner, id, { ...full(), title_is: 'Án tókans' }, { token: null });
    assert.equal(noToken.status, 403);
    for (const browser of [as.other, as.student]) {
      assert.equal((await saveFromDialog(browser, id, { ...full(), title_is: 'Stolið' })).status, 403);
    }
    assert.deepEqual(eventRow(id), before);
    // The plain form, without JavaScript, still saves and goes back to the management page.
    const plain = await as.owner.postForm(`/teacher/events/${id}/edit`, full());
    assert.deepEqual([plain.status, plain.location], [303, `/teacher/events/${id}`]);
  });
});

describe('co-teachers and who manages what (§3, §6, §8)', () => {
  let id;

  before(async () => {
    site.db.exec('DELETE FROM events');
    id = await create(as.owner, { title_is: 'Sameiginlegur viðburður' });
    await create(as.other, { title_is: 'Viðburður annars' });
  });

  test('§6: the owner adds and removes co-teachers on the management page, chosen from the active teachers', async () => {
    const manage = (await as.owner.get(`/teacher/events/${id}`)).html;
    assert.match(manage, /<section id="coteachers" class="panel" aria-labelledby="coteachers-heading">/);
    const options = [...manage.matchAll(/<option value="(\d+)">([^<]+)<\/option>/g)].map((m) => m[2]);
    assert.ok(options.includes('Sara Samkennari') && options.includes('Anna Stjórnandi'));
    assert.ok(!options.includes('Óli Eigandi'), 'not the owner');
    assert.ok(!options.includes('Jóna Nemandi'), 'not students');

    const res = await as.owner.post(`/teacher/events/${id}`, { action: 'add-coteacher', teacher: String(people.coteacher.id) });
    assert.equal(res.location, `/teacher/events/${id}#coteachers`);
    assert.match((await as.owner.get(`/teacher/events/${id}`)).html, /Meðviðburðastjóra bætt við\.[\s\S]*<span>Sara Samkennari<\/span>/);
    assert.equal((await as.owner.post(`/teacher/events/${id}`, { action: 'add-coteacher', teacher: String(people.student.id) })).status, 303);
    assert.deepEqual(site.db.prepare('SELECT teacher_id FROM event_coteachers WHERE event_id = ?').pluck().all(id), [people.coteacher.id]);
  });

  test('§3: a co-teacher edits, previews and publishes, but cannot delete or manage co-teachers', async () => {
    assert.match(managedPart((await as.coteacher.get('/')).html), /Sameiginlegur viðburður/, 'in the co-teacher\'s section of the front page');
    const edit = await as.coteacher.get(`/teacher/events/${id}/edit`);
    assert.equal(edit.status, 200);
    assert.doesNotMatch(edit.html, /id="coteachers"/);
    const manage = await as.coteacher.get(`/teacher/events/${id}`);
    assert.equal(manage.status, 200);
    assert.doesNotMatch(manage.html, /id="coteachers"|add-coteacher|remove-coteacher/);
    assert.equal((await as.coteacher.postForm(`/teacher/events/${id}/edit`, fields({ title_is: 'Sameiginlegur viðburður', location: 'Salur' }))).location, `/teacher/events/${id}`);
    assert.equal((await as.coteacher.get(`/teacher/events/${id}/preview`)).status, 200);
    await publish(id, as.coteacher);
    assert.equal(eventRow(id).status, 'published');
    for (const action of ['add-coteacher', 'remove-coteacher']) {
      const res = await as.coteacher.post(`/teacher/events/${id}`, { action, teacher: String(people.other.id) });
      assert.equal(res.status, 403, action);
    }
  });

  test('§8: other teachers cannot see or change the event; students and guests cannot open teacher pages', async () => {
    for (const url of ['', '/edit', '/preview', '/attendance', '/print', '/message']) {
      assert.equal((await as.other.get(`/teacher/events/${id}${url}`)).status, 403, url);
    }
    assert.equal((await as.other.postForm(`/teacher/events/${id}/edit`, fields({ title_is: 'Stolið' }))).status, 403);
    assert.equal(eventRow(id).title_is, 'Sameiginlegur viðburður');
    assert.doesNotMatch(managedPart((await as.other.get('/')).html), /Sameiginlegur viðburður/);
    assert.equal((await as.student.get(`/teacher/events/${id}`)).status, 403);
    assert.equal((await as.guest.get(`/teacher/events/${id}`)).location, '/login');
    assert.equal((await as.owner.get('/teacher/events/99999')).status, 404);
  });

  test('§6: the admin manages every event and sees them all on Allir viðburðir', async () => {
    const page = (await as.admin.get('/admin/events')).html;
    assert.match(page, /Sameiginlegur viðburður<\/a><\/td>\s*<td>Óli Eigandi<\/td>/);
    assert.match(page, /Viðburður annars<\/a><\/td>\s*<td>Gunnar Annar<\/td>/);
    assert.match(page, /<td>Birtur<\/td>/);
    assert.match(page, /<td>Drög<\/td>/);
    assert.equal((await as.admin.get(`/teacher/events/${id}/edit`)).status, 200);
    assert.match((await as.admin.get(`/teacher/events/${id}`)).html, /id="coteachers"/);
    await as.admin.post(`/teacher/events/${id}`, { action: 'remove-coteacher', teacher: String(people.coteacher.id) });
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM event_coteachers WHERE event_id = ?').pluck().get(id), 0);
    assert.equal((await as.coteacher.get(`/teacher/events/${id}`)).status, 403, 'removed co-teachers lose access');
  });
});

describe('moving an event to another event manager (BR-72)', () => {
  beforeEach(() => site.db.exec('DELETE FROM email_outbox'));
  // Each test makes its own accounts and event, so it passes alone.
  let n = 0;
  async function setup() {
    n += 1;
    const owner = await site.addUser({ name: `Fyrri Eigandi ${n}`, email: `fyrri${n}@example.is` });
    const target = await site.addUser({ name: `Nýr Eigandi ${n}`, email: `nyr${n}@example.is` });
    const ownerBrowser = site.browser();
    await ownerBrowser.login(owner.kennitala, owner.code);
    const id = insertEvent(site.db, owner.id, { title_is: `Færður viðburður ${n}` });
    register(id, people.student.id);
    return { owner, target, ownerBrowser, id };
  }
  const move = (browser, id, ownerId) => browser.post(`/teacher/events/${id}`, { action: 'move-event', owner: String(ownerId) });

  test('BR-72: an admin moves an event; the event page and the front page then show the new owner, and the old owner loses access', async () => {
    const { owner, target, ownerBrowser, id } = await setup();
    const before = { ...eventRow(id), registrations: site.db.prepare('SELECT * FROM registrations WHERE event_id = ?').all(id) };
    const res = await move(as.admin, id, target.id);
    assert.deepEqual([res.status, res.location], [303, `/teacher/events/${id}#owner`]);
    assert.match((await as.admin.get(`/teacher/events/${id}`)).html, new RegExp(`Umsjón viðburðarins var færð til Nýr Eigandi ${n}\\.`));
    assert.equal(eventRow(id).owner_id, target.id);
    assert.deepEqual({ ...eventRow(id), owner_id: owner.id, registrations: site.db.prepare('SELECT * FROM registrations WHERE event_id = ?').all(id) },
      before, 'nothing else about the event or its sign-ups changes');
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM email_outbox').pluck().get(), 0, 'nobody is emailed');

    const page = (await as.student.get(`/events/${id}`)).html;
    assert.match(page, new RegExp(`Nýr Eigandi ${n}`));
    assert.doesNotMatch(page, new RegExp(`Fyrri Eigandi ${n}`));
    const targetBrowser = site.browser();
    await targetBrowser.login(target.kennitala, target.code);
    assert.match(managedPart((await targetBrowser.get('/')).html), new RegExp(`Færður viðburður ${n}`));
    assert.doesNotMatch(managedPart((await ownerBrowser.get('/')).html), new RegExp(`Færður viðburður ${n}`));
    assert.equal((await targetBrowser.get(`/teacher/events/${id}`)).status, 200);
    assert.equal((await ownerBrowser.get(`/teacher/events/${id}`)).status, 403);
  });

  test('BR-72: a co-teacher who becomes the owner is no longer listed as a co-teacher', async () => {
    const { target, id } = await setup();
    site.db.prepare('INSERT INTO event_coteachers (event_id, teacher_id) VALUES (?, ?)').run(id, target.id);
    assert.equal((await move(as.admin, id, target.id)).status, 303);
    assert.equal(eventRow(id).owner_id, target.id);
    assert.deepEqual(getEvent(site.db, id).coteachers, []);
    assert.doesNotMatch((await as.admin.get(`/teacher/events/${id}`)).html, new RegExp(`<span>Nýr Eigandi ${n}</span>`));
  });

  test('BR-72: only an admin can move an event; the owner and a co-teacher get 403', async () => {
    const { owner, target, ownerBrowser, id } = await setup();
    site.db.prepare('INSERT INTO event_coteachers (event_id, teacher_id) VALUES (?, ?)').run(id, people.coteacher.id);
    assert.equal((await move(ownerBrowser, id, target.id)).status, 403);
    assert.equal((await move(as.coteacher, id, target.id)).status, 403);
    assert.equal(eventRow(id).owner_id, owner.id);
  });

  test('BR-72: an inactive account, a student without the role and the current owner are refused', async () => {
    const { owner, target, id } = await setup();
    site.db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(target.id);
    for (const refused of [target.id, people.student.id, owner.id]) {
      assert.deepEqual(moveEvent(site.db, getEvent(site.db, id), refused), { error: 'events.transfer.errors.notCandidate' });
      assert.equal((await move(as.admin, id, refused)).status, 303);
      assert.match((await as.admin.get(`/teacher/events/${id}`)).html, /Aðeins er hægt að færa umsjón til annars virks viðburðastjóra\./);
      assert.equal(eventRow(id).owner_id, owner.id);
    }
    const candidates = ownerCandidates(site.db, getEvent(site.db, id)).map((user) => user.id);
    assert.ok(!candidates.includes(target.id) && !candidates.includes(people.student.id) && !candidates.includes(owner.id));
    assert.ok(candidates.includes(people.admin.id) && candidates.includes(people.coteacher.id));
  });

  test('BR-72: the management page shows the section to an admin, not to the owner', async () => {
    const { target, ownerBrowser, id } = await setup();
    const adminPage = (await as.admin.get(`/teacher/events/${id}`)).html;
    assert.match(adminPage, /<section id="owner"/);
    assert.match(adminPage, /<button type="submit" class="button">Færa umsjón<\/button>/);
    assert.match(adminPage, new RegExp(`<option value="${target.id}">Nýr Eigandi ${n}</option>`));
    assert.match(adminPage, /name="action" value="move-event"/);
    const owner = await ownerBrowser.get(`/teacher/events/${id}`);
    assert.equal(owner.status, 200);
    assert.doesNotMatch(owner.html, /id="owner"|move-event|Færa umsjón/);
  });

  test('BR-72, §6: the edit page no longer has the co-teachers or "Færa umsjón"', async () => {
    const { id } = await setup();
    const editPage = await as.admin.get(`/teacher/events/${id}/edit`);
    assert.equal(editPage.status, 200);
    assert.match(editPage.html, /<h1>Breyta viðburði<\/h1>/);
    assert.doesNotMatch(editPage.html, /id="owner"|id="coteachers"|move-event|add-coteacher|Færa umsjón|Meðviðburðastjórar/);
  });
});

describe('participant management (BR-37, BR-56)', () => {
  beforeEach(() => {
    site.db.exec('DELETE FROM registrations; DELETE FROM event_brautir; DELETE FROM events; DELETE FROM audit_log');
  });

  test('BR-37: teachers see participants (name, braut, email), search by name and never see kennitala', async () => {
    const id = await create(as.owner, { capacity: '10', brautir: ['Rafmagnsbraut'] });
    await publish(id);
    register(id, people.student.id);

    const page = (await as.owner.get(`/teacher/events/${id}?search=Nemandi`)).html;
    assert.match(page, /<h2 class="panel__title" id="participants-heading">Þátttakendur<\/h2>/);
    assert.match(page, /Jóna Nemandi/);
    assert.match(page, /Rafmagnsbraut/);
    assert.match(page, /profun@example\.is/);
    assert.match(page, /Leitarniðurstöður[\s\S]*Páll Nemandi[\s\S]*Starfsbraut/);
    assert.doesNotMatch(page, new RegExp(people.student.kennitala));
    assert.doesNotMatch(page, /Kennitala/);
  });

  test('BR-37: manual add may bypass event limits but not 4-event and overlap student limits; BR-56 audit log', async () => {
    const target = await create(as.owner, {
      title_is: 'Takmarkaður viðburður',
      capacity: '1',
      brautir: ['Starfsbraut'],
    });
    await publish(target);
    register(target, people.student2.id);
    const add = await as.owner.post(`/teacher/events/${target}`, { action: 'add-student', student: String(people.student.id), search: 'Jóna' });
    assert.equal(add.location, `/teacher/events/${target}?search=J%C3%B3na`);
    const targetRows = site.db.prepare('SELECT student_id, added_by FROM registrations WHERE event_id = ? ORDER BY student_id').all(target);
    assert.deepEqual(targetRows, [
      { student_id: people.student.id, added_by: people.owner.id },
      { student_id: people.student2.id, added_by: null },
    ]);
    assert.match((await as.owner.get(`/teacher/events/${target}`)).html, /2 \/ 1 skráðir/);

    const limited = await site.addUser({ role: 'student', name: 'Lína Hámark', email: 'limit@example.is' });
    const overlap = await site.addUser({ role: 'student', name: 'Óli Skörun', email: 'overlap@example.is' });
    site.db.prepare('UPDATE users SET braut = ? WHERE id IN (?, ?)').run('Rafmagnsbraut', limited.id, overlap.id);
    for (let i = 0; i < 4; i += 1) {
      const day = `2027-03-${String(20 + i).padStart(2, '0')}`;
      const eventId = insertEvent(site.db, people.owner.id, { event_date: day, start_time: '08:00', end_time: '09:00' });
      register(eventId, limited.id);
    }
    const clash = insertEvent(site.db, people.owner.id, {
      title_is: 'Skarast',
      event_date: '2027-03-11',
      start_time: '11:00',
      end_time: '13:00',
    });
    register(clash, overlap.id);

    await as.owner.post(`/teacher/events/${target}`, { action: 'add-student', student: String(limited.id), search: 'Lína' });
    assert.match((await as.owner.get(`/teacher/events/${target}?search=L%C3%ADna`)).html, /Nemandinn er þegar skráður á 4 viðburði, sem er hámarkið\./);
    await as.owner.post(`/teacher/events/${target}`, { action: 'add-student', student: String(overlap.id), search: 'Óli' });
    assert.match((await as.owner.get(`/teacher/events/${target}?search=%C3%93li`)).html, /Viðburðurinn skarast á við Skarast/);

    const audit = site.db.prepare('SELECT actor_id, action, event_id, student_id, details FROM audit_log').all();
    assert.deepEqual(audit, [{
      actor_id: people.owner.id,
      action: 'signup.create',
      event_id: target,
      student_id: people.student.id,
      details: '{"by":"event_manager"}',
    }]);
  });

  test('BR-37: owner/co-teacher/admin can remove students when allowed; removal is audited', async () => {
    const id = await create(as.owner, { title_is: 'Fjarlægjanlegur viðburður' });
    site.db.prepare('INSERT INTO event_coteachers (event_id, teacher_id) VALUES (?, ?)').run(id, people.coteacher.id);
    register(id, people.student.id);
    register(id, people.student2.id, 1);

    const blocked = await as.coteacher.post(`/teacher/events/${id}`, { action: 'remove-student', student: String(people.student2.id) });
    assert.equal(blocked.location, `/teacher/events/${id}`);
    assert.match((await as.coteacher.get(`/teacher/events/${id}`)).html, /Ekki er hægt að fjarlægja nemanda eftir að mæting hefur verið skráð\./);

    const byCoteacher = await as.coteacher.post(`/teacher/events/${id}`, { action: 'remove-student', student: String(people.student.id) });
    assert.equal(byCoteacher.location, `/teacher/events/${id}`);
    assert.equal(site.db.prepare('SELECT COUNT(*) FROM registrations WHERE event_id = ? AND student_id = ?').pluck().get(id, people.student.id), 0);

    const added = await site.addUser({ role: 'student', name: 'Arna Ný', email: 'arna@example.is' });
    register(id, added.id);
    const byAdmin = await as.admin.post(`/teacher/events/${id}`, { action: 'remove-student', student: String(added.id) });
    assert.equal(byAdmin.location, `/teacher/events/${id}`);

    const audit = site.db.prepare("SELECT actor_id, action, student_id FROM audit_log WHERE action = 'signup.delete' ORDER BY id").all();
    assert.deepEqual(audit, [
      { actor_id: people.coteacher.id, action: 'signup.delete', student_id: people.student.id },
      { actor_id: people.admin.id, action: 'signup.delete', student_id: added.id },
    ]);
  });
});
