import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { toIso } from '../src/db/index.js';
import { formatDays } from '../src/i18n/index.js';
import { normalizeKennitala } from '../src/services/crypto.js';
import { browseEvents, excerpt, searchTerm, sortOrder } from '../src/services/events.js';
import { insertEvent, startSite } from './helpers.js';

const HOUR = 60 * 60 * 1000;

// Card titles in page order, whatever their heading level.
const titles = (html) => [...html.matchAll(/<h(\d) class="event-card__title">([^<]+)<\/h\1>/g)].map((m) => m[2]);
// The active choices shown under a list's controls (BR-63).
const chips = (html) => [...html.matchAll(/<li class="chip"><span>([^<]+)<\/span>/g)].map((m) => m[1]);
// A student's front page split into its two sections (BR-64).
const sections = (html) => {
  const mine = html.indexOf('id="mine-events"');
  const others = html.indexOf('id="other-events"');
  assert.ok(mine > 0 && others > mine, 'Þínir viðburðir comes before Aðrir viðburðir');
  return { mine: html.slice(mine, others), others: html.slice(others) };
};

describe('search and sort (BR-63)', () => {
  // Plain objects, as publishedEvents returns them.
  const events = [
    { id: 1, title_is: 'Gönguferð', title_en: 'A walk', event_date: '2027-03-11', start_time: '10:00', fee_isk: 0 },
    { id: 2, title_is: 'Bíóferð', title_en: 'Cinema trip', event_date: '2027-03-11', start_time: '13:00', fee_isk: 1500 },
    { id: 3, title_is: 'Ástarbréf', title_en: null, event_date: '2027-03-12', start_time: '09:00', fee_isk: 500 },
    { id: 4, title_is: 'Ökuskóli', title_en: null, event_date: '2027-03-12', start_time: '11:00', fee_isk: 2500 },
    { id: 5, title_is: 'Andlitsmálun', title_en: null, event_date: '2027-03-12', start_time: '13:00', fee_isk: 500 },
  ];
  const ids = (options) => browseEvents(events, options).map((event) => event.id);

  test('BR-63: the search matches the Icelandic or English title, ignoring case', () => {
    assert.deepEqual(ids({ search: 'GÖNGU' }), [1]);
    assert.deepEqual(ids({ search: 'cinema' }), [2], 'an English title is found from the Icelandic page');
    assert.deepEqual(ids({ search: 'ferð' }), [1, 2]);
    assert.deepEqual(ids({ search: 'ekkert slíkt' }), []);
    assert.deepEqual(ids({}), [1, 2, 3, 4, 5]);
  });

  test('BR-63: the six sort orders, with ties kept in date and time order', () => {
    assert.deepEqual(ids({ sort: 'date' }), [1, 2, 3, 4, 5]);
    assert.deepEqual(ids({ sort: 'date-desc' }), [5, 4, 3, 2, 1]);
    assert.deepEqual(ids({ sort: 'fee' }), [1, 3, 5, 2, 4]);
    assert.deepEqual(ids({ sort: 'fee-desc' }), [4, 2, 3, 5, 1]);
    assert.deepEqual(ids({ sort: 'name' }), [5, 3, 2, 1, 4], 'Icelandic order: A, Á, B, G, Ö');
    assert.deepEqual(ids({ sort: 'name-desc' }), [4, 1, 2, 3, 5]);
  });

  test('BR-63, BR-60: in English, names sort by the English title where there is one', () => {
    assert.deepEqual(ids({ sort: 'name', lang: 'en' }), [1, 5, 3, 2, 4], 'A walk, Andlitsmálun, Ástarbréf, Cinema trip, Ökuskóli');
  });

  test('BR-63: the query values are checked: text only, at most 100 characters, and a known order', () => {
    assert.equal(searchTerm('  ferð  '), 'ferð');
    assert.equal(searchTerm(['a', 'b']), '');
    assert.equal(searchTerm(undefined), '');
    assert.equal(searchTerm('x'.repeat(500)).length, 100);
    assert.equal(sortOrder('fee-desc'), 'fee-desc');
    assert.equal(sortOrder('DROP TABLE'), 'date');
    assert.equal(sortOrder(undefined), 'date');
  });

  test('§6: a card shows a short description, cut at a word', () => {
    assert.equal(excerpt('Stutt lýsing.'), 'Stutt lýsing.');
    assert.equal(excerpt('Fyrsta lína.\n\nÖnnur lína.'), 'Fyrsta lína. Önnur lína.');
    const long = excerpt(`${'orð '.repeat(60)}endir`);
    assert.ok(long.length <= 141, long);
    assert.match(long, /orð…$/);
  });
});

describe('the front page and the new pages (BR-62 to BR-64, §6)', () => {
  let site;
  let teacher;
  const students = {};
  const as = {};
  const ev = {};

  before(async () => {
    site = await startSite();
    teacher = await site.addUser({ name: 'Kennari' });
    as.teacher = site.browser();
    await as.teacher.login(teacher.kennitala, teacher.code);
    for (const key of ['jona', 'sara']) {
      students[key] = await site.addUser({ role: 'student', name: `Nemandi ${key}` });
      site.db.prepare('UPDATE users SET braut = ? WHERE id = ?').run('Rafmagnsbraut', students[key].id);
      as[key] = site.browser();
      await as[key].login(students[key].kennitala, students[key].code);
    }
    as.guest = site.browser();
    const event = (fields) => insertEvent(site.db, teacher.id, fields);
    ev.walk = event({ title_is: 'Gönguferð', title_en: 'A walk', start_time: '10:00', end_time: '12:00' });
    ev.cinema = event({ title_is: 'Bíóferð', start_time: '13:00', end_time: '15:00', fee_isk: 1500, brautir: ['Rafmagnsbraut'] });
    ev.letters = event({ title_is: 'Ástarbréf', event_date: '2027-03-12', start_time: '09:00', end_time: '10:00', fee_isk: 500 });
    ev.driving = event({ title_is: 'Ökuskóli', event_date: '2027-03-12', start_time: '11:00', end_time: '12:00', fee_isk: 2500, brautir: ['Starfsbraut'] });
    ev.faces = event({ title_is: 'Andlitsmálun', event_date: '2027-03-12', start_time: '13:00', end_time: '14:00', fee_isk: 500 });
    event({ title_is: 'Óbirt drög', status: 'draft' });
  });

  after(() => site.close());

  beforeEach(() => {
    site.db.exec('DELETE FROM registrations');
    const at = (ms) => toIso(new Date(Date.now() + ms));
    site.db.prepare('UPDATE settings SET signup_opens_at = ?, signup_closes_at = ?').run(at(-HOUR), at(HOUR));
  });

  const register = (studentId, ...eventIds) => {
    for (const eventId of eventIds) {
      site.db.prepare('INSERT INTO registrations (event_id, student_id, created_at) VALUES (?, ?, ?)').run(eventId, studentId, toIso());
    }
  };

  test('BR-63: a guest searches by name; empty days are hidden, and the page says when nothing matches', async () => {
    const found = (await as.guest.get('/?q=ferð')).html;
    assert.deepEqual(titles(found), ['Gönguferð', 'Bíóferð']);
    assert.match(found, /<h2 id="day-2027-03-11">/);
    assert.doesNotMatch(found, /id="day-2027-03-12"/, 'a day with no match is left out');
    assert.match(found, /<input class="field__input browse__search" id="events-search" type="search" name="q" value="ferð"/);
    const none = (await as.guest.get('/?q=ekkert')).html;
    assert.deepEqual(titles(none), []);
    assert.match(none, /Enginn viðburður passar við leitina\./);
    assert.doesNotMatch(none, /Óbirt drög/);
  });

  test('BR-63: sorted by date the events are grouped by day; any other order is one list', async () => {
    const byDate = (await as.guest.get('/')).html;
    assert.match(byDate, /<h2 id="day-2027-03-11">[\s\S]*Gönguferð[\s\S]*Bíóferð[\s\S]*<h2 id="day-2027-03-12">[\s\S]*Ástarbréf/);
    const latest = (await as.guest.get('/?sort=date-desc')).html;
    assert.deepEqual(titles(latest), ['Andlitsmálun', 'Ökuskóli', 'Ástarbréf', 'Bíóferð', 'Gönguferð']);
    assert.ok(latest.indexOf('id="day-2027-03-12"') < latest.indexOf('id="day-2027-03-11"'));
    const byFee = (await as.guest.get('/?sort=fee')).html;
    assert.deepEqual(titles(byFee), ['Gönguferð', 'Ástarbréf', 'Andlitsmálun', 'Bíóferð', 'Ökuskóli']);
    assert.doesNotMatch(byFee, /id="day-/);
    assert.deepEqual(titles((await as.guest.get('/?sort=name-desc')).html), ['Ökuskóli', 'Gönguferð', 'Bíóferð', 'Ástarbréf', 'Andlitsmálun']);
  });

  test('BR-63: search, sort and the braut filter work together, and the form keeps all three', async () => {
    const html = (await as.guest.get('/?q=ferð&sort=name-desc&braut=Rafmagnsbraut')).html;
    assert.deepEqual(titles(html), ['Gönguferð', 'Bíóferð'], 'the braut\'s events and those for everyone, matching "ferð"');
    assert.match(html, /name="q" value="ferð"/);
    assert.match(html, /<input type="radio" name="sort" value="name-desc" checked>/);
    assert.match(html, /<option value="Rafmagnsbraut" selected>Rafmagnsbraut<\/option>/);
    assert.deepEqual(chips(html), ['Leit: „ferð“', 'Braut: Rafmagnsbraut', 'Röðun: Stafrófsröð, Ö til A']);
    assert.match(html, /<li><a href="\/">Hreinsa allt<\/a><\/li>/);
    assert.deepEqual(chips((await as.guest.get('/?sort=fee')).html), ['Röðun: Verð, lægst fyrst']);
    assert.doesNotMatch((await as.guest.get('/')).html, /class="chips"/, 'nothing to show when nothing is chosen');
  });

  test('BR-63: unknown or repeated query values are ignored', async () => {
    const html = (await as.guest.get('/?q=a&q=b&sort=DROP&braut=Engin')).html;
    assert.deepEqual(titles(html), ['Gönguferð', 'Bíóferð', 'Ástarbréf', 'Ökuskóli', 'Andlitsmálun']);
    assert.match(html, /<input type="radio" name="sort" value="date" checked>/);
  });

  test('BR-63, BR-60: in English the controls are translated and names sort by the English title', async () => {
    const english = site.browser();
    await english.post('/language', { lang: 'en', returnTo: '/' });
    const html = (await english.get('/?sort=name')).html;
    assert.deepEqual(titles(html), ['A walk', 'Andlitsmálun', 'Ástarbréf', 'Bíóferð', 'Ökuskóli']);
    assert.match(html, />Search<\/button>/);
    assert.match(html, />Filter<\/summary>/);
    assert.match(html, /Alphabetical, A to Z/);
  });

  test('BR-64: a student sees Þínir viðburðir above Aðrir viðburðir, and signing up or cancelling moves the event', async () => {
    let page = sections((await as.jona.get('/')).html);
    assert.deepEqual(titles(page.mine), []);
    assert.ok(titles(page.others).includes('Gönguferð'));

    assert.equal((await as.jona.post(`/events/${ev.walk}`, { action: 'signup' })).status, 303);
    page = sections((await as.jona.get('/')).html);
    assert.deepEqual(titles(page.mine), ['Gönguferð']);
    assert.ok(!titles(page.others).includes('Gönguferð'), 'not in both lists');

    assert.equal((await as.jona.post(`/events/${ev.walk}`, { action: 'cancel' })).status, 303);
    page = sections((await as.jona.get('/')).html);
    assert.deepEqual(titles(page.mine), []);
    assert.ok(titles(page.others).includes('Gönguferð'));
  });

  test('BR-64: with no sign-ups the student is told so and pointed to the other events', async () => {
    const { mine } = sections((await as.sara.get('/')).html);
    assert.match(mine, /<h2 id="mine-heading">Þínir viðburðir <span class="home-counter">0\/4/);
    assert.match(mine, /Þú hefur ekki skráð þig á neina viðburði ennþá\./);
    assert.match(mine, /<a class="button button--secondary" href="#other-events">Skoða aðra viðburði<\/a>/);
    assert.doesNotMatch(mine, /id="mine-search"/, 'no search for an empty list');
  });

  test('BR-64: own events sort by date and time by default, and each list has its own search and sort', async () => {
    register(students.jona.id, ev.letters, ev.cinema, ev.walk);
    let page = sections((await as.jona.get('/')).html);
    assert.deepEqual(titles(page.mine), ['Gönguferð', 'Bíóferð', 'Ástarbréf']);
    assert.deepEqual(titles(page.others), ['Ökuskóli', 'Andlitsmálun']);

    page = sections((await as.jona.get('/?msort=name')).html);
    assert.deepEqual(titles(page.mine), ['Ástarbréf', 'Bíóferð', 'Gönguferð']);
    assert.deepEqual(titles(page.others), ['Ökuskóli', 'Andlitsmálun'], 'the other list keeps its order');

    page = sections((await as.jona.get('/?mq=bíó&q=öku&sort=fee-desc')).html);
    assert.deepEqual(titles(page.mine), ['Bíóferð']);
    assert.deepEqual(titles(page.others), ['Ökuskóli']);
    // Each form carries the other list's choices, so using one keeps the other.
    assert.match(page.mine, /<form class="browse" method="get" action="\/#mine-events"[^>]*>\s*<div class="browse__kept" data-browse-kept>\s*<input type="hidden" name="q" value="öku">\s*<input type="hidden" name="sort" value="fee-desc">/);
    assert.match(page.others, /<form class="browse" method="get" action="\/#other-events"[^>]*>\s*<div class="browse__kept" data-browse-kept>\s*<input type="hidden" name="mq" value="bíó">/);
    assert.match(page.mine, /<a class="chip__clear" href="\/\?q=%C3%B6ku&amp;sort=fee-desc#mine-events">/, 'clearing own search keeps the other list\'s');
    assert.match(page.others, /<a href="\/\?mq=b%C3%AD%C3%B3#other-events">Hreinsa allt<\/a>/);

    const empty = sections((await as.jona.get('/?mq=ekkert')).html);
    assert.match(empty.mine, /Enginn viðburður passar við leitina\./);
  });

  test('BR-64: teachers and guests see one list, without the two sections', async () => {
    for (const browser of [as.teacher, as.guest]) {
      const html = (await browser.get('/')).html;
      assert.doesNotMatch(html, /id="mine-events"|Þínir viðburðir/);
      assert.equal(titles(html).length, 5);
    }
  });

  test('BR-62: the light/dark choice is kept in the session, through login and logout, with no new cookie', async () => {
    const browser = site.browser();
    let html = (await browser.get('/')).html;
    assert.match(html, /<html lang="is">/, 'no choice: no data-theme');
    assert.match(html, /name="theme" value="light" aria-pressed="true"/, 'light mode by default');
    assert.match(html, /name="theme" value="dark" aria-pressed="false"/);

    const res = await browser.post('/theme', { theme: 'dark', returnTo: '/info' });
    assert.deepEqual([res.status, res.location], [303, '/info']);
    html = (await browser.get('/info')).html;
    assert.match(html, /<html lang="is" data-theme="dark">/);
    assert.match(html, /name="theme" value="dark" aria-pressed="true"/);
    assert.match(html, /name="theme" value="light" aria-pressed="false"/);

    await browser.post('/theme', { theme: 'blue', returnTo: '/' });
    assert.match((await browser.get('/')).html, /data-theme="dark"/, 'an unknown value changes nothing');

    await browser.login(students.sara.kennitala, students.sara.code);
    assert.match((await browser.get('/')).html, /<html lang="is" data-theme="dark">/, 'kept through login');
    await browser.post('/theme', { theme: 'light', returnTo: '/' });
    await browser.post('/logout');
    assert.match((await browser.get('/')).html, /<html lang="is" data-theme="light">/, 'kept through logout');
    assert.deepEqual([...browser.cookies.keys()], ['sid'], 'BR-57: still only the session cookie');
  });

  test('BR-62, BR-70: a logged-in user\'s theme switch needs the CSRF token and returns only to this site', async () => {
    const browser = site.browser();
    await browser.login(students.sara.kennitala, students.sara.code);
    const noToken = await browser.request('POST', '/theme', { theme: 'dark', returnTo: '/' });
    assert.equal(noToken.status, 403);
    const offSite = await browser.post('/theme', { theme: 'dark', returnTo: 'https://example.com/' });
    assert.equal(offSite.location, '/');
  });

  test('§6: the header has the logo, the links in the bar and in the drawer, and marks the current page', async () => {
    const html = (await as.jona.get('/info')).html;
    assert.match(html, /<a class="site-logo" href="\/"><img src="\/img\/logo.svg" alt="Merki skólans – heimasíða"/);
    assert.match(html, /<a class="site-title" href="\/">Sæludagar<span class="visually-hidden"> – <\/span><span class="site-title__school">Prófunarskóli<\/span><\/a>/);
    assert.equal(html.match(/<a class="nav-links__link" href="\/info" aria-current="page">Upplýsingar<\/a>/g).length, 2, 'bar and drawer');
    assert.equal(html.match(/<a class="nav-links__link" href="\/">Heimasíða<\/a>/g).length, 2);
    assert.doesNotMatch(html, /href="\/my-events"|href="\/teacher"/, 'those pages moved to the front page');
    assert.equal(html.match(/<span>Skráð inn: Nemandi jona<\/span>/g).length, 2);
    assert.match(html, /<details class="menu">\s*<summary class="menu__toggle">[\s\S]*Opna valmynd[\s\S]*Loka valmynd[\s\S]*<\/summary>/);
    assert.match(html, /<script src="\/js\/menu.js" defer><\/script>/);
    const guest = (await as.guest.get('/')).html;
    assert.match(guest, /<a class="nav-links__link" href="\/" aria-current="page">Heimasíða<\/a>/);
    assert.match(guest, /<a class="button button--small" href="\/login">Innskráning<\/a>/);
  });

  test('§6: the header is as wide as the window, and its actions are in the order login, language, theme', async () => {
    for (const browser of [as.jona, as.guest]) {
      const html = (await browser.get('/info')).html;
      assert.match(html, /<div class="site-header__inner">/, 'no container class: the bar spans the window');
      assert.doesNotMatch(html, /class="container site-header__inner"/);
      const bar = /<div class="site-header__actions">([\s\S]*?)<details class="menu">/.exec(html)[1];
      const order = [bar.search(/Útskráning|Innskráning/), bar.search(/action="\/language"/), bar.search(/action="\/theme"/)];
      assert.ok(order.every((at) => at >= 0) && order[0] < order[1] && order[1] < order[2], JSON.stringify(order));
    }
  });

  test('§6: the logo and the menu script are served from the site, and the logo holds no script', async () => {
    const logo = await fetch(`${site.baseUrl}/img/logo.svg`);
    assert.equal(logo.status, 200);
    assert.match(logo.headers.get('content-type'), /^image\/svg\+xml/);
    const svg = await logo.text();
    assert.doesNotMatch(svg, /<script|\son\w+=|<foreignObject|href="(?!#)/i);
    assert.equal((await fetch(`${site.baseUrl}/js/menu.js`)).status, 200);
  });

  test('§6: Upplýsingar has the two columns with their landmarks and headings, and the four dates', async () => {
    site.db.prepare('UPDATE settings SET signup_opens_at = ?, signup_closes_at = ?, choice_deadline_at = ?')
      .run('2027-02-15T12:00:00Z', '2027-03-08T16:00:00Z', '2027-03-20T16:00:00Z');
    const html = (await as.guest.get('/info')).html;
    assert.match(html, /<h1>Upplýsingar<\/h1>/);
    assert.match(html, /<div class="info">\s*<div class="info__left">\s*<section class="panel info__about">\s*<h1>/);
    assert.match(html, /<section class="panel info__dates" aria-labelledby="dates-heading">\s*<h2 id="dates-heading">Dagsetningar<\/h2>\s*<dl class="facts">/);
    assert.match(html, /<section class="panel info__faq" aria-labelledby="faq-heading">\s*<h2 id="faq-heading">Spurningar<\/h2>/);
    assert.equal(html.match(/<h1[ >]/g).length, 1);
    assert.match(html, /<dt>Sæludagar<\/dt>\s*<dd>11\. mars - 12\. mars 2027<\/dd>/, 'the days as a range');
    assert.match(html, /<dt>Skráning opnar<\/dt>\s*<dd>15\. febrúar 2027, kl\. 12:00<\/dd>/);
    assert.match(html, /<dt>Skráningu lýkur<\/dt>\s*<dd>8\. mars 2027, kl\. 16:00<\/dd>/);
    assert.match(html, /<dt>Frestur til að velja áfanga<\/dt>\s*<dd>20\. mars 2027, kl\. 16:00<\/dd>/);
    assert.doesNotMatch(html, /atburð/i);
  });

  test('§6: Upplýsingar shows the seven questions and answers of the brief word for word, closed at first', async () => {
    const html = (await as.guest.get('/info')).html;
    const expected = [
      // Changed on 4 December 2026 (BR-75): the school emails the code; "Fá nýjan kóða" is gone.
      ['Hvernig skrái ég mig inn á vefinn?', 'Skólinn sendir þér 6 stafa innskráningarkóða á skólanetfangið þitt. Til að skrá þig inn notarðu kennitöluna þína og kóðann. Ef þú finnur ekki kóðann skaltu hafa samband við skólann; netfangið er neðst á síðunni.'],
      ['Hvernig skrái ég mig á viðburði?', 'Á meðan skráning er opin geturðu skráð þig á allt að 4 viðburði. Þú getur þó aðeins skráð þig á 2 viðburði sama dag. Skráningar mega ekki skarast í tíma og sumir viðburðir eru eingöngu í boði fyrir nemendur á ákveðnum brautum.'],
      ['Get ég afskráð mig af viðburði?', 'Já, þú getur afskráð þig af viðburði á meðan skráning er opin. Þegar þú afskráir þig losnar plássið strax og öðrum nemendum gefst kostur á að skrá sig.'],
      ['Hvernig er mæting skráð?', 'Þegar þú mætir á viðburð skráir viðburðastjóri mætinguna þína. Eftir að mæting hefur verið skráð geturðu farið á síðuna „Fjarvistastig“ og valið þann áfanga sem þú vilt nýta mætinguna fyrir.'],
      ['Hversu mörg fjarvistastig get ég fengið dregin frá?', 'Hver mæting á viðburð gefur þér 4 fjarvistastig til frádráttar í einum áfanga. Þú getur fengið að hámarki 4 fjarvistastig dregin frá í hverjum áfanga og nýtt mætingar í allt að 4 áföngum. Það þýðir að þú getur nýtt samtals 16 fjarvistastig.'],
      ['Get ég breytt því hvaða áfanga ég nýti mætinguna í?', 'Já, þú getur breytt vali þínu á síðunni „Fjarvistastig“ fram að þeim fresti sem gefinn er upp á vefnum. Þegar fresturinn rennur út lokast fyrir breytingar.'],
      ['Eru fjarvistastigin færð sjálfkrafa inn í Innu?', 'Nei, vefurinn heldur ekki utan um fjarvistastigin í Innu. Eftir að fresturinn rennur út sér skrifstofa skólans um að færa frádráttinn inn í Innu.'],
    ];
    const items = [...html.matchAll(/<details class="faq__item">([\s\S]*?)<\/details>/g)].map((m) => m[1]);
    assert.equal(items.length, 7);
    assert.equal((html.match(/<details class="faq__item"/g) ?? []).length, 7);
    assert.doesNotMatch(html, /<details class="faq__item"[^>]* open/, 'all closed at first');
    assert.doesNotMatch(html, /<details class="faq__item"[^>]* name=/, 'no shared name: several can be open');
    items.forEach((item, i) => {
      assert.match(item, new RegExp(`^\\s*<summary class="faq__question"><span class="faq__text">${expected[i][0].replace(/[?]/g, '\\?')}</span><span class="faq__sign faq__sign--closed" aria-hidden="true">\\+</span><span class="faq__sign faq__sign--open" aria-hidden="true">\u2212</span></summary>`));
      assert.ok(item.includes(`<div class="faq__answer"><p>${expected[i][1]}</p></div>`), `answer ${i + 1}`);
    });
  });

  test('§6: Upplýsingar no longer has the steps, the points text, the contact section or the "Skoða viðburði" button, and has no mailto outside the footer', async () => {
    const html = (await as.guest.get('/info')).html;
    assert.doesNotMatch(html, /Skoða viðburði|Svona virkar þetta|class="steps"|Sendu spurningar um Sæludaga|Svona fer vefurinn með persónuupplýsingar/);
    assert.doesNotMatch(html.replace(/<footer[\s\S]*<\/footer>/, ''), /mailto:/);
    assert.equal(html.match(/<h2[ >]/g).length, 2, 'only "Dagsetningar" and "Spurningar"');
  });

  test('§6: Upplýsingar in English shows the English text and the numbers from the rules', async () => {
    site.db.prepare('UPDATE settings SET signup_opens_at = ?').run('2027-02-15T12:00:00Z');
    const english = site.browser();
    await english.post('/language', { lang: 'en', returnTo: '/info' });
    const en = (await english.get('/info')).html;
    assert.match(en, /<h1>Information<\/h1>/);
    assert.match(en, /<h2 id="faq-heading">Questions<\/h2>/);
    assert.match(en, /<span class="faq__text">How do I sign up for events\?<\/span>/);
    assert.match(en, /sign up for up to 4 events\. You can only sign up for 2 events on the same day/);
    assert.match(en, /Each attendance at an event gives you 4 absence points[\s\S]*at most 4 absence points removed in each course[\s\S]*up to 4 courses\. That means you can use 16 absence points in total/);
    assert.match(en, /<dd>15 February 2027, 12:00<\/dd>/);
    assert.doesNotMatch(en, /Skoða viðburði|Spurningar/);
  });

  test('§6: the login page has a back link, and the browser checks the format before sending', async () => {
    const login = (await as.guest.get('/login')).html;
    assert.match(login, /<a class="back-link" href="\/">[\s\S]*Til baka á heimasíðu<\/a>/);
    assert.match(login, /<div class="auth__box">/);
    assert.match(login, /name="kennitala"[^>]* required pattern="\\s\*\\d\{6\}-\?\\d\{4\}\\s\*"/);
    assert.match(login, /name="code"[^>]* required pattern="\\s\*\\d\{6\}\\s\*"/);
    assert.doesNotMatch(login, /Nýskrá/, 'no self-registration (DES decision)');
    // BR-08 (removed), BR-75: no "Fá nýjan kóða" link; a short text says where the code comes from.
    assert.doesNotMatch(login, /new-code|Fá nýjan kóða/);
    assert.match(login, /<p class="auth__note">Skólinn sendi kóðann á skólanetfangið þitt\. Ef þú finnur hann ekki skaltu hafa samband við skólann; netfangið er neðst á síðunni\.<\/p>/);
    // The page's pattern accepts exactly what the server accepts (a browser anchors it as ^(?:…)$).
    const pattern = new RegExp(`^(?:${/name="kennitala"[^>]* pattern="([^"]+)"/.exec(login)[1]})$`, 'v');
    for (const kennitala of ['0000000101', '000000-0101', ' 0000000101 ', '00000-00101', '000000--0101', '00000001', 'abcdefghij']) {
      assert.equal(pattern.test(kennitala), normalizeKennitala(kennitala) !== null, kennitala);
    }
  });

  test('BR-61: the new pages say "viðburður", never "atburður"', async () => {
    register(students.jona.id, ev.walk);
    for (const [browser, url] of [[as.guest, '/'], [as.guest, '/info'], [as.guest, '/login'], [as.jona, '/'], [as.sara, '/']]) {
      assert.doesNotMatch((await browser.get(url)).html, /atburð/i, url);
    }
  });
});

describe('error messages take focus on load (§11)', () => {
  let site;
  let admin;
  const as = {};

  before(async () => {
    site = await startSite();
    admin = await site.addUser({ name: 'Stjórnandi', isAdmin: true });
    as.admin = site.browser();
    await as.admin.login(admin.kennitala, admin.code);
    as.guest = site.browser();
  });

  after(() => site.close());

  test('§11: a failed login has the message in a box that takes focus', async () => {
    const res = await as.guest.post('/login', { kennitala: '0000000099', code: '123456' });
    assert.equal(res.status, 401);
    assert.match(res.html, /<div class="alert alert--error" role="alert" tabindex="-1" data-focus-on-load>/);
  });

  test('§11: a form that comes back with errors has the error summary in a box that takes focus', async () => {
    const res = await as.admin.post('/admin/settings', {
      action: 'save-times', signupOpensDate: '2027-03-01', signupOpensTime: '',
    });
    assert.equal(res.status, 400);
    assert.match(res.html, /<div class="alert alert--error" role="alert" tabindex="-1" data-focus-on-load>/);
    assert.equal(res.html.match(/data-focus-on-load/g).length, 1, 'one message takes focus');
  });

  test('§11: an error flash takes focus and a success flash does not', async () => {
    insertEvent(site.db, admin.id, { event_date: '2027-03-11' });
    const refused = await as.admin.post('/admin/settings', { action: 'remove-day', day: '2027-03-11' });
    assert.equal(refused.status, 303);
    const error = (await as.admin.get(refused.location)).html;
    assert.match(error, /<div class="alert alert--error" role="alert" tabindex="-1" data-focus-on-load>/);

    const added = await as.admin.post('/admin/settings', { action: 'add-day', day: '2027-03-12' });
    assert.equal(added.status, 303);
    const success = (await as.admin.get(added.location)).html;
    assert.match(success, /<div class="alert alert--success" role="status">/);
    assert.doesNotMatch(success, /data-focus-on-load/);
    assert.doesNotMatch(success, /tabindex="-1" data-focus/);
  });

  test('§11: a page with no error message has nothing that takes focus', async () => {
    for (const [browser, url] of [[as.guest, '/'], [as.guest, '/login'], [as.admin, '/admin/settings']]) {
      assert.doesNotMatch((await browser.get(url)).html, /data-focus-on-load/, url);
    }
  });

  test('§11: every page loads the script that moves focus to the message', async () => {
    for (const [browser, url] of [[as.guest, '/'], [as.guest, '/info'], [as.guest, '/login'], [as.guest, '/nope'], [as.admin, '/admin'], [as.admin, '/admin/settings']]) {
      assert.match((await browser.get(url)).html, /<script src="\/js\/focus-message\.js" defer><\/script>/, url);
    }
    const script = await fetch(`${site.baseUrl}/js/focus-message.js`);
    assert.equal(script.status, 200);
    assert.match(await script.text(), /data-focus-on-load/);
  });
});

describe('the Sæludagar days as ranges (§11)', () => {
  const both = (days) => [formatDays('is', days), formatDays('en', days)];

  test('§11: one day, and no days', () => {
    assert.deepEqual(both(['2027-03-11']), ['11. mars 2027', '11 March 2027']);
    assert.deepEqual(both([]), ['', '']);
  });

  test('§11: days in a row are one range, with the year once at its end; two in a row are a range too', () => {
    assert.deepEqual(both(['2027-03-11', '2027-03-12']), ['11. mars - 12. mars 2027', '11 March - 12 March 2027']);
    assert.deepEqual(both(['2027-03-11', '2027-03-12', '2027-03-13']), ['11. mars - 13. mars 2027', '11 March - 13 March 2027']);
  });

  test('§11: other days stand apart, and both can occur together, in date order whatever the input order', () => {
    assert.deepEqual(both(['2027-03-11', '2027-03-15']), ['11. mars 2027, 15. mars 2027', '11 March 2027, 15 March 2027']);
    assert.deepEqual(both(['2027-03-15', '2027-03-12', '2027-03-11']), ['11. mars - 12. mars 2027, 15. mars 2027', '11 March - 12 March 2027, 15 March 2027']);
    assert.deepEqual(both(['2027-03-17', '2027-03-11', '2027-03-16', '2027-03-12', '2027-03-14']),
      ['11. mars - 12. mars 2027, 14. mars 2027, 16. mars - 17. mars 2027', '11 March - 12 March 2027, 14 March 2027, 16 March - 17 March 2027']);
  });

  test('§11: a range can cross a month, and across a year both ends keep their year', () => {
    assert.deepEqual(both(['2027-02-28', '2027-03-01']), ['28. febrúar - 1. mars 2027', '28 February - 1 March 2027']);
    assert.deepEqual(both(['2028-02-28', '2028-02-29', '2028-03-01']), ['28. febrúar - 1. mars 2028', '28 February - 1 March 2028'], 'a leap day');
    assert.deepEqual(both(['2026-12-31', '2027-01-01']), ['31. desember 2026 - 1. janúar 2027', '31 December 2026 - 1 January 2027']);
  });

  test('§11: the front page and "Upplýsingar" write the days as ranges', async () => {
    const site = await startSite();
    try {
      for (const day of ['2027-03-11', '2027-03-12', '2027-03-13', '2027-03-15']) site.db.prepare('INSERT INTO saeludagar_days (day) VALUES (?)').run(day);
      const guest = site.browser();
      assert.match((await guest.get('/')).html, /Sæludagar: 11\. mars - 13\. mars 2027, 15\. mars 2027/);
      assert.match((await guest.get('/info')).html, /<dd>11\. mars - 13\. mars 2027, 15\. mars 2027<\/dd>/);
    } finally {
      await site.close();
    }
  });
});
