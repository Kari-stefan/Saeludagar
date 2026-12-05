import { toIso } from '../db/index.js';
import { normalizeKennitala } from './crypto.js';
import { generateCode, hashCode, verifyCode } from './codes.js';
import { audit } from './audit.js';

export const MAX_FAILED_LOGINS = 5; // BR-05
export const LOCKOUT_MS = 15 * 60 * 1000; // BR-05

const KENNITALA_TAKEN = 'admin.teachers.errors.kennitalaTaken';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const collator = new Intl.Collator('is');

// Names and email addresses of teachers and imported students. Both are trimmed first.
export function isValidName(name) {
  return name.length > 0 && name.length <= 200 && !CONTROL_CHARACTERS.test(name);
}

export function isValidEmail(email) {
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

// Checks a new teacher account's fields (the admin page and scripts/create-admin.js).
// Errors are i18n keys, by field.
export function validateTeacher(input) {
  const name = String(input.name ?? '').trim();
  const email = String(input.email ?? '').trim();
  const kennitala = normalizeKennitala(input.kennitala);
  const errors = {};
  if (!isValidName(name)) errors.name = 'admin.teachers.errors.name';
  if (!isValidEmail(email)) errors.email = 'admin.teachers.errors.email';
  if (!kennitala) errors.kennitala = 'validation.kennitala';
  return { values: { name, email, kennitala }, errors };
}

function toTeacher(row) {
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    email: row.email,
    isAdmin: row.is_admin === 1,
    isEventManager: row.is_event_manager === 1,
    active: row.active === 1,
  };
}

export function createAccounts({ db, kt }) {
  const userByHmac = db.prepare('SELECT * FROM users WHERE kennitala_hmac = ?');
  const userById = db.prepare('SELECT * FROM users WHERE id = ?');
  const isActive = db.prepare('SELECT active FROM users WHERE id = ?').pluck();
  const teacherById = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'teacher'");
  const allEventManagers = db.prepare('SELECT * FROM users WHERE is_event_manager = 1');
  const promotableStudents = db.prepare("SELECT id, name, braut FROM users WHERE role = 'student' AND active = 1 AND is_event_manager = 0");
  const setFailures = db.prepare('UPDATE users SET failed_logins = ?, locked_until = ?, updated_at = ? WHERE id = ?');
  const setActive = db.prepare('UPDATE users SET active = ?, updated_at = ? WHERE id = ?');
  const setAdmin = db.prepare('UPDATE users SET is_admin = ?, updated_at = ? WHERE id = ?');
  const setEventManager = db.prepare('UPDATE users SET is_event_manager = ?, updated_at = ? WHERE id = ?');
  const deleteSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?');
  const insertTeacher = db.prepare(`INSERT INTO users
    (role, is_admin, is_event_manager, kennitala_hmac, kennitala_enc, name, email, code_hash, created_at, updated_at)
    VALUES ('teacher', ?, 1, ?, ?, ?, ?, ?, ?, ?)`);
  const ownedEvents = db.prepare('SELECT COUNT(*) FROM events WHERE owner_id = ?').pluck();
  const coteaching = db.prepare('SELECT COUNT(*) FROM event_coteachers WHERE teacher_id = ?').pluck();
  const removeAsCoteacher = db.prepare('DELETE FROM event_coteachers WHERE teacher_id = ?');

  // Login steps 1, 3 and 5 (AGENT_START §8). The attempt is counted before the slow scrypt check,
  // in one synchronous transaction, so parallel requests cannot get more than 5 guesses in before
  // the lock (BR-05). A correct code resets the count afterwards.
  const admitAttempt = db.transaction((hmac) => {
    const user = userByHmac.get(hmac);
    if (!user) return null;
    const now = new Date();
    if (user.locked_until && Date.parse(user.locked_until) > now.getTime()) return null;
    const failed = user.failed_logins + 1;
    if (failed >= MAX_FAILED_LOGINS) {
      setFailures.run(0, toIso(new Date(now.getTime() + LOCKOUT_MS)), toIso(now), user.id);
    } else {
      setFailures.run(failed, null, toIso(now), user.id);
    }
    return user;
  });

  // Returns { id, role, isAdmin }, or null. Unknown, locked and inactive accounts still run one
  // scrypt check (step 2), so every failure looks and takes the same as a wrong code (BR-03, BR-04).
  async function login(kennitala, code) {
    const user = admitAttempt(kt.hmac(kennitala));
    const matches = await verifyCode(code, user?.code_hash);
    if (!user || !matches || isActive.get(user.id) !== 1) return null;
    setFailures.run(0, null, toIso(), user.id);
    return {
      id: user.id,
      role: user.role,
      isAdmin: user.is_admin === 1,
      canManageEvents: user.is_event_manager === 1,
    };
  }

  function insertTeacherRow({ name, email, kennitala }, isAdmin, codeHash) {
    const now = toIso();
    const result = insertTeacher.run(isAdmin ? 1 : 0, kt.hmac(kennitala), kt.encrypt(kennitala), name, email, codeHash, now, now);
    return Number(result.lastInsertRowid);
  }

  // BR-10, BR-12. Takes the values from validateTeacher. The account has no code until the next
  // code file (BR-75), and nothing is sent (BR-74). Returns { id } or { error }.
  const createTeacher = db.transaction((fields) => {
    if (userByHmac.get(kt.hmac(fields.kennitala))) return { error: KENNITALA_TAKEN };
    return { id: insertTeacherRow(fields, false, null) };
  });

  // BR-13: the first admin, made by scripts/create-admin.js, which prints the code once.
  // Returns { id, code } or { error }.
  async function createAdmin(fields) {
    const code = generateCode();
    const codeHash = await hashCode(code);
    if (userByHmac.get(kt.hmac(fields.kennitala))) return { error: KENNITALA_TAKEN };
    return { id: insertTeacherRow(fields, true, codeHash), code };
  }

  function listEventManagers() {
   return allEventManagers.all().map(toTeacher).sort((a, b) => collator.compare(a.name, b.name));
  }

  function listPromotableStudents() {
   return promotableStudents.all().sort((a, b) => collator.compare(a.name, b.name));
  }

  // The functions below return null when there is no such teacher, otherwise { teacher } or
  // { teacher, error }. An admin cannot deactivate their own account or remove their own
  // admin rights (BR-11).

  // BR-11: deactivating deletes the teacher's sessions (AGENT_START §8). Their events stay theirs
  // until an admin moves them (BR-72); `owned` says how many, for the message.
  const setTeacherActive = db.transaction((actorId, teacherId, active) => {
    const row = teacherById.get(teacherId);
    if (!row) return null;
    const teacher = toTeacher(row);
    if (!active && teacher.id === actorId) return { teacher, error: 'admin.teachers.errors.self' };
    setActive.run(active ? 1 : 0, toIso(), teacher.id);
    if (active) return { teacher };
    deleteSessions.run(teacher.id);
    return { teacher, owned: ownedEvents.get(teacher.id) };
  });

  // BR-11: grant or revoke the admin flag. Takes effect on the teacher's next request.
  const setTeacherAdmin = db.transaction((actorId, teacherId, isAdmin) => {
    const row = teacherById.get(teacherId);
    if (!row) return null;
    const teacher = toTeacher(row);
    if (!isAdmin && teacher.id === actorId) return { teacher, error: 'admin.teachers.errors.self' };
    setAdmin.run(isAdmin ? 1 : 0, toIso(), teacher.id);
    return { teacher };
  });

  // Admin-only: grant the Event Manager role to an active student account.
  const promoteStudentToEventManager = db.transaction((actorId, studentId) => {
    const row = userById.get(studentId);
    if (!row || row.role !== 'student') return null;
    const manager = toTeacher(row);
    if (!manager.active) return { manager, error: 'admin.teachers.errors.inactiveStudent' };
    if (manager.isEventManager) return { manager, error: 'admin.teachers.errors.alreadyManager' };
    setEventManager.run(1, toIso(), row.id);
    audit(db, 'event-manager.grant', actorId, null, row.id);
    return { manager: { ...manager, isEventManager: true } };
  });

  // Admin-only: take the event-manager role from a student again, keeping the account and its
  // data. A teacher account always has the role (BR-67). The student stops being a co-teacher of
  // every event; events they own stay theirs until an admin moves them (BR-72). The audit entry
  // records the counts from before.
  const revokeEventManager = db.transaction((actorId, userId) => {
    const row = userById.get(userId);
    if (!row || row.is_event_manager !== 1) return null;
    const manager = toTeacher(row);
    if (row.role !== 'student') return { manager, error: 'admin.teachers.errors.teacherKeepsRole' };
    setEventManager.run(0, toIso(), row.id);
    const ownership = { owned: ownedEvents.get(row.id), coteaching: coteaching.get(row.id) };
    audit(db, 'event-manager.revoke', actorId, null, row.id, ownership);
    removeAsCoteacher.run(row.id);
    return { manager: { ...manager, isEventManager: false }, ownership };
  });

  return {
    login,
    createTeacher,
    createAdmin,
    listEventManagers,
    listPromotableStudents,
    setTeacherActive,
    setTeacherAdmin,
    promoteStudentToEventManager,
    revokeEventManager,
  };
}
