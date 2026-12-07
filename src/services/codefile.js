import { toIso } from '../db/index.js';
import { audit } from './audit.js';
import { generateCode, hashCode } from './codes.js';
import { searchTerm } from './events.js';
import { BOM, CRLF, textField } from './export.js';

// BR-75 and AGENT_START §8 "The code file": the file the school mails the login codes from.
export const CODE_FILE_SCOPES = ['without-code', 'all-students'];
export const CODE_FILE_HOLD_MS = 10 * 60 * 1000; // §8: a file is held for 10 minutes
const HASH_BATCH = 4; // codes hashed at once; Node's thread pool has 4 threads
const MAX_SEARCH_RESULTS = 20; // BR-76
const HEADER = ['nafn', 'netfang', 'kodi'];
const collator = new Intl.Collator('is');
const byName = (a, b) => collator.compare(a.name, b.name);

// The same format as the office export: a BOM, ';', CRLF, and the same quoting and formula guard.
// One row per account, sorted by name in Icelandic order. Never a kennitala.
export function codeFileCsv(rows) {
  const lines = [
    HEADER.join(';'),
    ...[...rows].sort(byName).map((row) => [textField(row.name), textField(row.email), row.code].join(';')),
  ];
  return BOM + lines.map((line) => line + CRLF).join('');
}

// The time the file was made, in UTC, which is Iceland's time all year.
export function codeFileName(now = new Date()) {
  const iso = toIso(now);
  return `saeludagar-kodar-${iso.slice(0, 10)}-${iso.slice(11, 13)}${iso.slice(14, 16)}.csv`;
}

// One per app: the files held in this process's memory, by the id of the admin who made each, and
// whether a file is being made. Nothing here is written to disk, the database or a log.
export function createCodeFiles({ db }) {
  const held = new Map();
  let making = false;

  const withoutCodeCount = db.prepare('SELECT COUNT(*) FROM users WHERE active = 1 AND code_hash IS NULL').pluck();
  const studentCount = db.prepare("SELECT COUNT(*) FROM users WHERE active = 1 AND role = 'student'").pluck();
  const inScope = {
    'without-code': db.prepare('SELECT id, name, email FROM users WHERE active = 1 AND code_hash IS NULL'),
    'all-students': db.prepare("SELECT id, name, email FROM users WHERE active = 1 AND role = 'student'"),
  };
  // §8 step 4: each write applies only to an account still in scope, and returns the name and email
  // the account has now (undefined when the account is out of scope), so the file shows those.
  const writeHash = {
    'without-code': db.prepare('UPDATE users SET code_hash = ?, updated_at = ? WHERE id = ? AND active = 1 AND code_hash IS NULL RETURNING name, email'),
    'all-students': db.prepare("UPDATE users SET code_hash = ?, updated_at = ? WHERE id = ? AND active = 1 AND role = 'student' RETURNING name, email"),
  };
  const activeUsers = db.prepare(`SELECT id, role, name, email, braut, code_hash IS NOT NULL AS has_code
    FROM users WHERE active = 1`);
  const userById = db.prepare('SELECT id, name, active FROM users WHERE id = ?');
  const clearCode = db.prepare('UPDATE users SET code_hash = NULL, updated_at = ? WHERE id = ?');
  const deleteSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?');

  // §8 step 4: all the hashes in one transaction. Returns the file rows of the accounts whose hash was
  // written: their name and email as written, and the code. BR-56: the same transaction logs the file
  // (the scope and the number of hashes, never a code) when at least one hash was written.
  const writeHashes = db.transaction((scope, accounts, now, adminId) => {
    const rows = [];
    for (const account of accounts) {
      const written = writeHash[scope].get(account.hash, now, account.id);
      if (written) rows.push({ name: written.name, email: written.email, code: account.code });
    }
    if (rows.length > 0) audit(db, 'code-file.make', adminId, null, null, { scope, count: rows.length });
    return rows;
  });

  // BR-75: the numbers the admin home, the import page and the code file page show.
  function counts() {
    return { withoutCode: withoutCodeCount.get(), students: studentCount.get() };
  }

  function discard(adminId) {
    const entry = held.get(adminId);
    if (!entry) return;
    clearTimeout(entry.timer);
    held.delete(adminId);
  }

  // The entry for the file this admin holds, or null. One whose 10 minutes are up is discarded here,
  // if its timer has not done so yet.
  function liveEntry(adminId, now) {
    const entry = held.get(adminId);
    if (!entry) return null;
    if (entry.expiresAt <= now.getTime()) {
      discard(adminId);
      return null;
    }
    return entry;
  }

  // What the page shows about the file this admin holds, or null. Never the codes (§9 item 10).
  function heldFile(adminId, now = new Date()) {
    const entry = liveEntry(adminId, now);
    if (!entry) return null;
    return { count: entry.count, fileName: entry.fileName, expiresAt: toIso(new Date(entry.expiresAt)) };
  }

  // The file this admin holds, to send, or null. Only the download route calls this.
  function download(adminId, now = new Date()) {
    const entry = liveEntry(adminId, now);
    return entry ? { csv: entry.csv, fileName: entry.fileName } : null;
  }

  // BR-75, §8 "Making the file", steps 1 to 6. Returns { error: 'busy' } while another file is being
  // made, { error: 'empty' } when nobody is in scope, otherwise { count }. The plain codes exist only
  // in the held file. Nothing but the code hash changes: sessions, failed logins and a lockout stay.
  async function make(adminId, scope, now = new Date()) {
    if (making) return { error: 'busy' };
    making = true;
    try {
      const accounts = inScope[scope].all();
      if (accounts.length === 0) return { error: 'empty' };
      // §8 step 3: a few at a time, so the event loop still answers logins between batches.
      for (let start = 0; start < accounts.length; start += HASH_BATCH) {
        await Promise.all(accounts.slice(start, start + HASH_BATCH).map(async (account) => {
          account.code = generateCode();
          account.hash = await hashCode(account.code);
        }));
      }
      const written = writeHashes(scope, accounts, toIso(now), adminId);
      if (written.length === 0) return { error: 'empty' };
      discard(adminId);
      const entry = {
        csv: codeFileCsv(written),
        count: written.length,
        fileName: codeFileName(now),
        expiresAt: now.getTime() + CODE_FILE_HOLD_MS,
      };
      entry.timer = setTimeout(() => {
        if (held.get(adminId) === entry) held.delete(adminId);
      }, CODE_FILE_HOLD_MS);
      entry.timer.unref();
      held.set(adminId, entry);
      return { count: entry.count };
    } finally {
      making = false;
    }
  }

  // BR-76: active students and teachers whose name holds the search, ignoring case for Icelandic
  // letters too, as the student search on an event's page does. At most 20, sorted by name. Never a
  // kennitala.
  function search(query) {
    const term = searchTerm(query);
    if (!term) return { search: '', users: [] };
    const lower = term.toLocaleLowerCase('is');
    const users = activeUsers.all()
      .filter((user) => user.name.toLocaleLowerCase('is').includes(lower))
      .sort(byName)
      .slice(0, MAX_SEARCH_RESULTS)
      .map((user) => ({ ...user, has_code: user.has_code === 1 }));
    return { search: term, users };
  }

  // BR-76: the account has no code and its sessions are deleted, in one transaction, and BR-56 logs it. Returns null
  // when there is no such account, otherwise { user } or { user, error }. Refused, changing nothing,
  // for the admin's own account and for an inactive one.
  const invalidate = db.transaction((actorId, userId) => {
    const user = userById.get(userId);
    if (!user) return null;
    if (user.id === actorId) return { user, error: 'admin.codes.errors.self' };
    if (user.active !== 1) return { user, error: 'admin.codes.errors.inactive' };
    clearCode.run(toIso(), user.id);
    deleteSessions.run(user.id);
    audit(db, 'code.invalidate', actorId, null, user.id);
    return { user };
  });

  return { counts, heldFile, download, make, search, invalidate };
}
