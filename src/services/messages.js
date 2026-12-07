import { toIso } from '../db/index.js';

export const MESSAGE_INTERVAL_MS = 5 * 60 * 1000; // BR-50: one message per event every 5 minutes

// BR-50: when an event's last message was posted, kept in this process's memory only (the site
// runs as one process; a restart clears it). minutesLeft returns 0 when a message may be posted,
// else the whole minutes to wait, rounded up.
export function createMessageCooldown() {
  const lastSent = new Map();
  return {
    minutesLeft(eventId, now = new Date()) {
      const last = lastSent.get(eventId);
      if (last === undefined) return 0;
      const left = MESSAGE_INTERVAL_MS - (now.getTime() - last);
      return left > 0 ? Math.max(1, Math.ceil(left / 60_000)) : 0;
    },
    start(eventId, now = new Date()) {
      lastSent.set(eventId, now.getTime());
    },
  };
}

// BR-50: a teacher's message to an event's participants. One subject line of at most 150
// characters and a text of at most 5,000; line breaks are allowed in the text only. Returns
// { values, errors }, errors as i18n keys by field.
const MESSAGE_LIMITS = { subject: 150, body: 5000 };
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
export function validateMessage(input) {
  const values = {
    subject: typeof input.subject === 'string' ? input.subject.trim() : '',
    body: typeof input.body === 'string' ? input.body.replace(/\r\n?/g, '\n').trim() : '',
  };
  const errors = {};
  for (const field of ['subject', 'body']) {
    if (!values[field]) errors[field] = 'message.errors.required';
    else if (values[field].length > MESSAGE_LIMITS[field]) errors[field] = `message.errors.${field}Long`;
    // The subject is shown as one line, so a line break in it is refused like a control character.
    else if (CONTROL_CHARACTERS.test(values[field]) || (field === 'subject' && /[\r\n]/.test(values[field]))) errors[field] = 'message.errors.characters';
  }
  return { values, errors, limits: MESSAGE_LIMITS };
}

// BR-50, BR-73: the message is kept for "Tilkynningar" on the event page, without its sender.
// Nothing is sent (BR-74).
export function addEventMessage(db, { eventId, subject, body }, now = new Date()) {
  db.prepare('INSERT INTO event_messages (event_id, subject, body, sent_at) VALUES (?, ?, ?, ?)').run(eventId, subject, body, toIso(now));
}
