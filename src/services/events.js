import { toIso } from '../db/index.js';
import { eventText } from '../i18n/index.js';
import { queueEmail } from './email.js';
import { MAX_IMAGES_PER_EVENT } from './images.js';
import { isValidDay } from './settings.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const WHOLE_NUMBER = /^\d{1,9}$/;
// Control characters other than line breaks and tabs.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const collator = new Intl.Collator('is');

// The event form uses the column names as field names, so a form re-renders from its own values.
const TEXT_FIELDS = ['title_is', 'title_en', 'short_description_is', 'short_description_en', 'host', 'location'];
const LONG_FIELDS = ['description_is', 'description_en'];
// A form value as text. A field sent twice or with a nested name arrives as something else, which
// counts as nothing entered.
const text = (value) => (typeof value === 'string' ? value : '');

// BR-20, BR-21, BR-24, BR-26 and BR-28. A chosen braut makes the event only for its students
// (BR-24); there is no separate flag. `brautir` is what may be chosen (BR-18, plus the event's
// own); `signups` is the event's current number of sign-ups. Returns { values, errors }, with
// errors as i18n keys by field.
export function validateEvent(input, { days, brautir, signups = 0 }) {
  const values = {};
  const errors = {};
  for (const name of [...TEXT_FIELDS, ...LONG_FIELDS]) {
    const raw = text(input[name]).replace(/\r\n?/g, '\n').trim();
    values[name] = raw;
    const max = LONG_FIELDS.includes(name) ? 5000 : 200;
    if (typeof (input[name] ?? '') !== 'string') errors[name] = 'events.errors.invalid';
    else if (raw.length > max) errors[name] = 'events.errors.tooLong';
    else if (CONTROL_CHARACTERS.test(raw) || (!LONG_FIELDS.includes(name) && raw.includes('\n'))) errors[name] = 'events.errors.invalid';
  }
  for (const name of ['title_is', 'short_description_is', 'description_is', 'host', 'location']) {
    if (!values[name]) errors[name] ??= 'events.errors.required';
  }

  values.capacity = text(input.capacity).trim();
  if (!WHOLE_NUMBER.test(values.capacity) || Number(values.capacity) < 1) errors.capacity = 'events.errors.capacity';
  else if (Number(values.capacity) < signups) errors.capacity = 'events.errors.capacityBelowSignups';

  // An empty fee means free, so a fee that is not text must not pass as empty.
  values.fee_isk = text(input.fee_isk).trim();
  if (typeof (input.fee_isk ?? '') !== 'string' || (values.fee_isk && !WHOLE_NUMBER.test(values.fee_isk))) errors.fee_isk = 'events.errors.fee';

  values.event_date = text(input.event_date);
  if (!days.includes(values.event_date)) errors.event_date = 'events.errors.date';

  values.start_time = text(input.start_time).trim();
  values.end_time = text(input.end_time).trim();
  if (!TIME_PATTERN.test(values.start_time)) errors.start_time = 'events.errors.time';
  if (!TIME_PATTERN.test(values.end_time)) errors.end_time = 'events.errors.time';
  else if (!errors.start_time && values.end_time <= values.start_time) errors.end_time = 'events.errors.endBeforeStart';

  // One braut arrives as text and several as a list. Object.values reads only the entries that
  // are there: a field name with a huge index gives a list that is almost all holes, and walking
  // those would hold up every other request.
  const sent = input.brautir ?? [];
  const chosen = typeof sent === 'string' ? [sent] : Array.isArray(sent) ? Object.values(sent) : [null];
  values.brautir = [...new Set(chosen.filter((b) => typeof b === 'string'))];
  if (chosen.some((b) => typeof b !== 'string') || values.brautir.some((b) => !brautir.includes(b))) errors.brautir = 'events.errors.braut';

  return { values, errors };
}

// The values as stored: English and fee may be left empty.
function columns(values) {
  return {
    title_is: values.title_is,
    title_en: values.title_en || null,
    short_description_is: values.short_description_is,
    short_description_en: values.short_description_en || null,
    description_is: values.description_is,
    description_en: values.description_en || null,
    host: values.host,
    location: values.location,
    capacity: Number(values.capacity),
    fee_isk: values.fee_isk ? Number(values.fee_isk) : 0,
    event_date: values.event_date,
    start_time: values.start_time,
    end_time: values.end_time,
  };
}

// BR-27: an event's images live in event_images. The first is the one on its card, and queries
// give it as image_file.
const CARD_IMAGE = '(SELECT i.file FROM event_images i WHERE i.event_id = e.id ORDER BY i.position, i.id LIMIT 1) AS image_file';

export function eventImages(db, eventId) {
  return db.prepare('SELECT id, file FROM event_images WHERE event_id = ? ORDER BY position, id').all(eventId);
}

// BR-73 "Tilkynningar": the messages sent to an event's participants (BR-50), newest first.
// Whoever calls it decides who may see them.
export function eventMessages(db, eventId) {
  return db.prepare('SELECT id, subject, body, sent_at FROM event_messages WHERE event_id = ? ORDER BY sent_at DESC, id DESC').all(eventId);
}

function addImages(db, eventId, files) {
  const last = db.prepare('SELECT COALESCE(MAX(position), -1) FROM event_images WHERE event_id = ?').pluck().get(eventId);
  const add = db.prepare('INSERT INTO event_images (event_id, file, position) VALUES (?, ?, ?)');
  files.forEach((name, index) => add.run(eventId, name, last + 1 + index));
}

function withBrautir(db, events) {
  const brautir = db.prepare('SELECT braut FROM event_brautir WHERE event_id = ?').pluck();
  return events.map((event) => ({ ...event, brautir: brautir.all(event.id).sort(collator.compare) }));
}

// One event with its brautir, images, co-teachers, owner and counts, or undefined.
export function getEvent(db, id) {
  const event = db.prepare(`SELECT e.*, ${CARD_IMAGE}, u.name AS owner_name, u.email AS owner_email, u.role AS owner_role,
    (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id) AS signups,
    (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.attended = 1) AS attended
    FROM events e JOIN users u ON u.id = e.owner_id WHERE e.id = ?`).get(id);
  if (!event) return undefined;
  const [withLists] = withBrautir(db, [event]);
  withLists.images = eventImages(db, id);
  withLists.coteachers = db.prepare(`SELECT u.id, u.name FROM event_coteachers c JOIN users u ON u.id = c.teacher_id
    WHERE c.event_id = ?`).all(id).sort((a, b) => collator.compare(a.name, b.name));
  return withLists;
}

// §8 authorization: 'owner' for the owner or an admin, 'editor' for a co-teacher, otherwise null.
export function eventAccess(db, user, event) {
  if (!user || (!user.canManageEvents && !user.isAdmin)) return null;
  if (user.isAdmin || event.owner_id === user.id) return 'owner';
  const coteacher = db.prepare('SELECT 1 FROM event_coteachers WHERE event_id = ? AND teacher_id = ?').get(event.id, user.id);
  return coteacher ? 'editor' : null;
}

// §6 front page, "Viðburðir sem þú sérð um": the events a person owns or co-teaches.
export function teacherEvents(db, teacherId) {
  return db.prepare(`SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id) AS signups FROM events e
    WHERE e.owner_id = ? OR EXISTS (SELECT 1 FROM event_coteachers c WHERE c.event_id = e.id AND c.teacher_id = ?)
    ORDER BY e.event_date, e.start_time, e.id`).all(teacherId, teacherId);
}

// §6 admin: every event with its owner.
export function allEvents(db) {
  return db.prepare(`SELECT e.*, u.name AS owner_name, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id) AS signups FROM events e
    JOIN users u ON u.id = e.owner_id ORDER BY e.event_date, e.start_time, e.id`).all();
}

// BR-23, BR-25: published events, optionally only those a student of `braut` can see: events
// tagged with that braut, and events with no braut, which are for everyone (project owner's
// decision). Sorted by day, then start time.
export function publishedEvents(db, braut = null) {
  const events = db.prepare(`SELECT e.*, ${CARD_IMAGE}, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id) AS signups FROM events e WHERE e.status = 'published'
    AND (@braut IS NULL OR NOT EXISTS (SELECT 1 FROM event_brautir b WHERE b.event_id = e.id)
      OR EXISTS (SELECT 1 FROM event_brautir b WHERE b.event_id = e.id AND b.braut = @braut))
    ORDER BY e.event_date, e.start_time, e.id`).all({ braut });
  return withBrautir(db, events);
}

// BR-63: the orders in "Raða", the default first.
export const SORTS = ['date', 'date-desc', 'time', 'time-desc', 'fee', 'fee-desc', 'name', 'name-desc', 'before-noon', 'after-noon'];
const MAX_SEARCH_LENGTH = 100;
const titleCollators = { is: new Intl.Collator('is'), en: new Intl.Collator('en-GB') };

// A search term from the query string: text only, trimmed, at most 100 characters.
export function searchTerm(value) {
  return typeof value === 'string' ? value.trim().slice(0, MAX_SEARCH_LENGTH) : '';
}

export function sortOrder(value) {
  return SORTS.includes(value) ? value : SORTS[0];
}

// §6: an event's number as it is written in an address, without a leading zero.
const EVENT_ID_PATTERN = /^[1-9]\d{0,8}$/;

// The event number from an address segment: digits only, no sign, no space, no leading zero and
// at most nine digits, so each event has one address. Null for anything else. Number() alone
// would also read "0x10", "1e1", "1.0" and " 16" as numbers.
export function parseEventId(value) {
  return typeof value === 'string' && EVENT_ID_PATTERN.test(value) ? Number(value) : null;
}

// BR-63: the query parameters of the filters in "Sía", besides the braut.
export const FILTER_KEYS = ['free', 'fee_min', 'fee_max', 'from', 'to', 'time_from', 'time_to', 'noon'];

// The filters from the query string. Anything unknown or malformed is left out, such as a date
// that does not exist, so an odd address shows more events instead of an error. Returns only the
// chosen ones, as strings.
export function eventFilters(query) {
  const valid = {
    free: (value) => value === '1',
    fee_min: (value) => WHOLE_NUMBER.test(value),
    fee_max: (value) => WHOLE_NUMBER.test(value),
    from: isValidDay,
    to: isValidDay,
    time_from: (value) => TIME_PATTERN.test(value),
    time_to: (value) => TIME_PATTERN.test(value),
    noon: (value) => value === 'before' || value === 'after',
  };
  return Object.fromEntries(FILTER_KEYS.filter((key) => typeof query[key] === 'string' && valid[key](query[key]))
    .map((key) => [key, query[key]]));
}

// An event counts as before noon when it starts before 12:00 (BR-63).
const NOON = '12:00';
const startsAfterNoon = (event) => (event.start_time >= NOON ? 1 : 0);

export function filterEvents(events, filters) {
  const checks = {
    free: (event) => event.fee_isk === 0,
    fee_min: (event, value) => event.fee_isk >= Number(value),
    fee_max: (event, value) => event.fee_isk <= Number(value),
    from: (event, value) => event.event_date >= value,
    to: (event, value) => event.event_date <= value,
    time_from: (event, value) => event.start_time >= value,
    time_to: (event, value) => event.start_time <= value,
    noon: (event, value) => Boolean(startsAfterNoon(event)) === (value === 'after'),
  };
  const chosen = Object.entries(filters);
  return events.filter((event) => chosen.every(([key, value]) => checks[key](event, value)));
}

const byTime = (a, b) => a.event_date.localeCompare(b.event_date) || a.start_time.localeCompare(b.start_time) || a.id - b.id;

// BR-63: the events whose Icelandic or English title contains `search` (ignoring case), in the
// `sort` order. Names sort as the page shows them (BR-60), and ties keep date and time order.
export function browseEvents(events, { search = '', sort = SORTS[0], lang = 'is' } = {}) {
  const term = search.toLocaleLowerCase('is');
  const found = term
    ? events.filter((event) => [event.title_is, event.title_en].some((title) => title?.toLocaleLowerCase('is').includes(term)))
    : [...events];
  const collator = titleCollators[lang] ?? titleCollators.is;
  const title = (event) => eventText(lang, event, 'title');
  const compare = {
    date: byTime,
    'date-desc': (a, b) => byTime(b, a),
    time: (a, b) => a.start_time.localeCompare(b.start_time) || byTime(a, b),
    'time-desc': (a, b) => b.start_time.localeCompare(a.start_time) || byTime(a, b),
    fee: (a, b) => a.fee_isk - b.fee_isk || byTime(a, b),
    'fee-desc': (a, b) => b.fee_isk - a.fee_isk || byTime(a, b),
    name: (a, b) => collator.compare(title(a), title(b)) || byTime(a, b),
    'name-desc': (a, b) => collator.compare(title(b), title(a)) || byTime(a, b),
    'before-noon': (a, b) => startsAfterNoon(a) - startsAfterNoon(b) || byTime(a, b),
    'after-noon': (a, b) => startsAfterNoon(b) - startsAfterNoon(a) || byTime(a, b),
  }[sort] ?? byTime;
  return found.sort(compare);
}

// §6: an event card's short description. Line breaks become spaces, and a long text is cut at a
// word with "…".
export function excerpt(text, max = 140) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?–-]+$/, '')}…`;
}

function setBrautir(db, eventId, brautir) {
  db.prepare('DELETE FROM event_brautir WHERE event_id = ?').run(eventId);
  const add = db.prepare('INSERT INTO event_brautir (event_id, braut) VALUES (?, ?)');
  for (const braut of brautir) add.run(eventId, braut);
}

// The checks that depend on other rows are made again here, inside the transaction that saves,
// because a sign-up or a removed day can land while the form is being read. Returns
// { field, error } or null.
function recheck(db, values, eventId) {
  if (!db.prepare('SELECT 1 FROM saeludagar_days WHERE day = ?').get(values.event_date)) {
    return { field: 'event_date', error: 'events.errors.date' }; // BR-21
  }
  const signups = eventId ? db.prepare('SELECT COUNT(*) FROM registrations WHERE event_id = ?').pluck().get(eventId) : 0;
  if (Number(values.capacity) < signups) return { field: 'capacity', error: 'events.errors.capacityBelowSignups' }; // BR-28
  return null;
}

// BR-22: a new event starts as a draft. `imageFiles` are its saved images, in order (BR-27).
// Returns { id } or { field, error }.
export function createEvent(db, ownerId, values, imageFiles = []) {
  return db.transaction(() => {
    const problem = recheck(db, values, null);
    if (problem) return problem;
    const now = toIso();
    const c = columns(values);
    if (imageFiles.length > MAX_IMAGES_PER_EVENT) return { field: 'images', error: 'events.errors.tooManyImages' };
    const id = Number(db.prepare(`INSERT INTO events (owner_id, title_is, title_en, short_description_is, short_description_en,
      description_is, description_en, host, capacity, fee_isk, event_date, start_time, end_time, location, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(ownerId, c.title_is, c.title_en, c.short_description_is,
      c.short_description_en, c.description_is, c.description_en, c.host, c.capacity, c.fee_isk, c.event_date, c.start_time,
      c.end_time, c.location, now, now).lastInsertRowid);
    setBrautir(db, id, values.brautir);
    addImages(db, id, imageFiles);
    return { id };
  })();
}

// The details students are told about when they change (BR-28), and the event's titles for emails.
const WHEN_AND_WHERE = ['event_date', 'start_time', 'end_time', 'location'];
const pick = (event, keys) => Object.fromEntries(keys.map((key) => [key, event[key]]));

function studentsOf(db, eventId) {
  return db.prepare('SELECT student_id FROM registrations WHERE event_id = ?').pluck().all(eventId);
}

// BR-28: a published event can still be edited. If the date, times or location change, every
// student signed up gets an email. Existing sign-ups are not checked again. `removeImages` are
// the ids of saved images to drop and `addImages` the names of new files, which go last (BR-27).
// Returns { changed, removed } (the changed fields, and the files of the dropped images, for the
// caller to delete) or { field, error }.
export function updateEvent(db, event, values, { addImages: added = [], removeImages = [] } = {}) {
  return db.transaction(() => {
    const problem = recheck(db, values, event.id);
    if (problem) return problem;
    // Counted here, inside the transaction, so two saves at once cannot leave more than 5.
    const saved = eventImages(db, event.id);
    const dropped = saved.filter((image) => removeImages.includes(image.id));
    if (saved.length - dropped.length + added.length > MAX_IMAGES_PER_EVENT) {
      return { field: 'images', error: 'events.errors.tooManyImages' };
    }
    const c = columns(values);
    const changed = Object.keys(c).filter((key) => c[key] !== event[key]);
    db.prepare(`UPDATE events SET title_is = ?, title_en = ?, short_description_is = ?, short_description_en = ?,
      description_is = ?, description_en = ?, host = ?, capacity = ?, fee_isk = ?, event_date = ?, start_time = ?, end_time = ?,
      location = ?, updated_at = ? WHERE id = ?`).run(c.title_is, c.title_en, c.short_description_is, c.short_description_en,
      c.description_is, c.description_en, c.host, c.capacity, c.fee_isk, c.event_date, c.start_time, c.end_time,
      c.location, toIso(), event.id);
    setBrautir(db, event.id, values.brautir);
    const drop = db.prepare('DELETE FROM event_images WHERE id = ?');
    for (const image of dropped) drop.run(image.id);
    addImages(db, event.id, added);

    if (WHEN_AND_WHERE.some((key) => changed.includes(key))) {
      const payload = {
        event: { id: event.id, title_is: c.title_is, title_en: c.title_en },
        before: pick(event, WHEN_AND_WHERE),
        after: pick(c, WHEN_AND_WHERE),
      };
      for (const studentId of studentsOf(db, event.id)) queueEmail(db, { kind: 'event_changed', userId: studentId, payload });
    }
    return { changed, removed: dropped.map((image) => image.file) };
  })();
}

export function publishEvent(db, event) {
  db.prepare("UPDATE events SET status = 'published', updated_at = ? WHERE id = ? AND status = 'draft'").run(toIso(), event.id);
}

// BR-29: blocked once attendance has been marked. Otherwise every student signed up gets an
// email, and their sign-ups go with the event (recorded in the audit log, BR-56).
// Returns { error } or { images } (the files to delete).
export function deleteEvent(db, event, actorId) {
  return db.transaction(() => {
    // Another request may have deleted the event a moment ago: it counts as deleted.
    const current = getEvent(db, event.id);
    if (!current) return { images: [] };
    if (current.attended > 0) return { error: 'events.errors.attendanceMarked' };
    const payload = { event: { ...pick(event, ['title_is', 'title_en']), ...pick(event, WHEN_AND_WHERE) } };
    for (const studentId of studentsOf(db, event.id)) queueEmail(db, { kind: 'event_deleted', userId: studentId, payload });
    db.prepare(`INSERT INTO audit_log (at, actor_id, action, event_id, student_id, details)
      SELECT ?, ?, 'signup.delete', event_id, student_id, '{"reason":"event_deleted"}' FROM registrations WHERE event_id = ?`)
      .run(toIso(), actorId, event.id);
    const images = eventImages(db, event.id).map((image) => image.file);
    db.prepare('DELETE FROM events WHERE id = ?').run(event.id);
    return { images };
  })();
}

// Co-teachers (owner or admin only, §6): chosen from the active event managers (BR-67).
export function coteacherCandidates(db, event) {
  return db.prepare(`SELECT id, name FROM users WHERE is_event_manager = 1 AND active = 1 AND id <> ?
    AND id NOT IN (SELECT teacher_id FROM event_coteachers WHERE event_id = ?)`).all(event.owner_id, event.id)
    .sort((a, b) => collator.compare(a.name, b.name));
}

export function addCoteacher(db, event, teacherId) {
  if (!coteacherCandidates(db, event).some((teacher) => teacher.id === teacherId)) return false;
  db.prepare('INSERT INTO event_coteachers (event_id, teacher_id) VALUES (?, ?)').run(event.id, teacherId);
  return true;
}

export function removeCoteacher(db, event, teacherId) {
  return db.prepare('DELETE FROM event_coteachers WHERE event_id = ? AND teacher_id = ?').run(event.id, teacherId).changes > 0;
}

// BR-72 "Færa umsjón": the people an admin can move an event to, every active event manager
// except the owner.
export function ownerCandidates(db, event) {
  return db.prepare('SELECT id, name FROM users WHERE is_event_manager = 1 AND active = 1 AND id <> ?').all(event.owner_id)
    .sort((a, b) => collator.compare(a.name, b.name));
}

// BR-72: an admin (checked by the route) moves an event to another active event manager, who gets
// everything the owner had; a co-teacher link of theirs to the event goes. The former owner keeps
// no access unless added as a co-teacher. Sign-ups, attendance and the event's details stay as
// they are, and nobody is emailed. The candidate is checked again against the owner as stored.
// Returns { ok, owner } (the new owner's { id, name }) or { error }.
export function moveEvent(db, event, ownerId) {
  return db.transaction(() => {
    const current = db.prepare('SELECT id, owner_id FROM events WHERE id = ?').get(event.id);
    const owner = current && ownerCandidates(db, current).find((candidate) => candidate.id === ownerId);
    if (!owner) return { error: 'events.transfer.errors.notCandidate' };
    db.prepare('UPDATE events SET owner_id = ? WHERE id = ?').run(owner.id, current.id);
    db.prepare('DELETE FROM event_coteachers WHERE event_id = ? AND teacher_id = ?').run(current.id, owner.id);
    return { ok: true, owner };
  })();
}
