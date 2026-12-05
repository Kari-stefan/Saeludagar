import express from 'express';
import multer from 'multer';
import { requireAdmin } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { setFlash } from '../middleware/flash.js';
import { validateTeacher } from '../services/accounts.js';
import { auditEntries, auditEvents } from '../services/audit.js';
import { CODE_FILE_SCOPES } from '../services/codefile.js';
import { allEvents, searchTerm } from '../services/events.js';
import { exportCsv, exportFileName, exportRows, exportSummary } from '../services/export.js';
import {
  activeStudentCount, applyImport, brautList, holdImport, MAX_FILE_BYTES, previewImport, readStudentCsv, takeImport,
} from '../services/import.js';
import { purgeConfirmed, purgeData, purgeStatus } from '../services/purge.js';
import { addDay, getSettings, removeDay, saveTimes, timeFields } from '../services/settings.js';

function httpError(status) {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

// BR-15, §8: the CSV is read into memory only, at most 5 MB, one file.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 5 } })
  .single('file');

// A multer error (such as a file over 5 MB) becomes a message on the form.
function readUpload(req, res, next) {
  upload(req, res, (err) => {
    if (err) req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'import.errors.tooLarge' : 'import.errors.upload';
    next();
  });
}

// Mounted at /admin.
export function adminRouter({ db, kt, accounts, codeFiles }) {
  const router = express.Router();
  router.use(requireAdmin);

  router.get('/', (req, res) => res.render('admin/home', { codeCounts: codeFiles.counts() }));

  // BR-54: Sæludagar days, the sign-up window and the course-choice deadline.
  const renderSettings = (res, status = 200, form = {}) => {
    const settings = getSettings(db);
    res.status(status).render('admin/settings', { settings, times: timeFields(settings), timeErrors: {}, ...form });
  };

  router.get('/settings', (req, res) => renderSettings(res));

  router.post('/settings', (req, res, next) => {
    const body = req.body ?? {};
    const day = String(body.day ?? '').trim();
    if (body.action === 'add-day') {
      const result = addDay(db, day);
      if (result.error) return renderSettings(res, 400, { dayError: result.error, day });
      setFlash(req, 'success', 'admin.settings.dayAdded', { day: res.locals.formatDate(day) });
    } else if (body.action === 'remove-day') {
      const result = removeDay(db, day);
      if (result.error) setFlash(req, 'error', result.error, {
        day: res.locals.formatDate(day),
        events: result.events.map((event) => res.locals.eventText(event, 'title')).join(', '),
      });
      else setFlash(req, 'success', 'admin.settings.dayRemoved');
    } else if (body.action === 'save-times') {
      const { values, errors } = saveTimes(db, body);
      if (Object.keys(errors).length > 0) return renderSettings(res, 400, { times: values, timeErrors: errors });
      setFlash(req, 'success', 'admin.settings.timesSaved');
    } else {
      return next(httpError(400));
    }
    res.redirect(303, '/admin/settings');
  });

  // BR-14 to BR-18: the student CSV import. Upload and check, then confirm (§8, two steps).
  const renderImport = (res, status = 200, page = {}) => res.status(status).render('admin/import', {
    activeStudents: activeStudentCount(db), brautir: brautList(db), codeCounts: codeFiles.counts(), errors: [], ...page,
  });

  router.get('/import', (req, res) => renderImport(res));

  // The upload is multipart, so the CSRF token is checked here, after multer (see middleware/csrf.js).
  router.post('/import', readUpload, verifyCsrf, (req, res) => {
    const body = req.body ?? {};

    if (req.is('multipart/form-data')) {
      // Any new upload, also one with errors or without a file, discards the file held from the
      // last one (BR-15), so its kennitölur do not stay in memory until the hold runs out.
      if (req.session.importToken) takeImport(req.session.importToken);
      delete req.session.importToken;
      if (req.uploadError) return renderImport(res, 400, { uploadError: req.uploadError });
      if (!req.file) return renderImport(res, 400, { uploadError: 'import.errors.noFile' });
      const { students, errors } = readStudentCsv(req.file.buffer, { db, kt });
      if (errors.length > 0) return renderImport(res, 400, { errors });
      const token = holdImport(students);
      req.session.importToken = token;
      return renderImport(res, 200, { preview: previewImport(db, kt, students), token });
    }

    // Confirm or cancel the import this session uploaded.
    const ours = typeof body.token === 'string' && body.token === req.session.importToken;
    if (ours) delete req.session.importToken;
    const students = ours ? takeImport(body.token) : null;
    if (body.action === 'cancel') {
      setFlash(req, 'info', 'import.cancelled');
      return res.redirect(303, '/admin/import');
    }
    if (!students) return renderImport(res, 400, { uploadError: 'import.errors.expired' });
    const result = applyImport(db, kt, students, req.user.id);
    if (result.error) return renderImport(res, 400, { uploadError: result.error });
    setFlash(req, 'success', 'import.done', result);
    res.redirect(303, '/admin/import');
  });

  // BR-75, BR-76: "Innskráningarkóðar", the code file and invalidating one account's code.
  const renderCodes = (req, res, status = 200, form = {}) => res.status(status).render('admin/codes', {
    counts: codeFiles.counts(),
    file: codeFiles.heldFile(req.user.id),
    found: codeFiles.search(req.query.search),
    errors: {},
    ...form,
  });

  router.get('/codes', (req, res) => renderCodes(req, res));

  router.post('/codes', async (req, res, next) => {
    const body = req.body ?? {};

    if (body.action === 'make') {
      if (!CODE_FILE_SCOPES.includes(body.scope)) return next(httpError(400));
      if (body.scope === 'all-students' && body.confirm !== '1') {
        return renderCodes(req, res, 400, { chosenScope: body.scope, errors: { confirm: 'admin.codes.errors.confirm' } });
      }
      const result = await codeFiles.make(req.user.id, body.scope);
      if (result.error === 'busy') setFlash(req, 'error', 'admin.codes.busy');
      else if (result.error === 'empty') setFlash(req, 'info', 'admin.codes.empty');
      else setFlash(req, 'success', 'admin.codes.made', { count: result.count });
      return res.redirect(303, '/admin/codes');
    }

    if (body.action !== 'invalidate') return next(httpError(400));
    const id = Number(body.id);
    const result = Number.isSafeInteger(id) ? codeFiles.invalidate(req.user.id, id) : null;
    if (!result) return next(httpError(404));
    if (result.error) setFlash(req, 'error', result.error);
    else setFlash(req, 'success', 'admin.codes.invalidated', { name: result.user.name });
    // Back to the same search, so the admin sees the account without its code.
    const search = searchTerm(body.search);
    res.redirect(303, search ? `/admin/codes?search=${encodeURIComponent(search)}` : '/admin/codes');
  });

  // BR-75: the file this admin holds. Never cached, because it holds codes.
  router.get('/codes/file', (req, res) => {
    const file = codeFiles.heldFile(req.user.id);
    if (!file) {
      setFlash(req, 'info', 'admin.codes.noFile');
      return res.redirect(303, '/admin/codes');
    }
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${file.fileName}"`,
      'Cache-Control': 'no-store',
    });
    res.send(file.csv);
  });

  // BR-10 to BR-12: teacher accounts.
  const renderTeachers = (res, status = 200, form = {}) =>
    res.status(status).render('admin/teachers', {
      managers: accounts.listEventManagers(),
      promotableStudents: accounts.listPromotableStudents(),
      ...form,
    });

  router.get('/teachers', (req, res) => renderTeachers(res));

  router.post('/teachers', (req, res, next) => {
    const body = req.body ?? {}; // undefined when the request has no form body
    const { action } = body;

    if (action === 'create') {
      const { values, errors } = validateTeacher(body);
      if (Object.keys(errors).length === 0) {
        const result = accounts.createTeacher(values);
        if (result.error) errors.kennitala = result.error;
      }
      // The kennitala is never shown back in the form.
      if (Object.keys(errors).length > 0) {
        return renderTeachers(res, 400, { values: { name: values.name, email: values.email }, errors });
      }
      setFlash(req, 'success', 'admin.teachers.created', { name: values.name });
      return res.redirect(303, '/admin/teachers');
    }

    const actions = {
      deactivate: (id) => accounts.setTeacherActive(req.user.id, id, false),
      activate: (id) => accounts.setTeacherActive(req.user.id, id, true),
      'grant-admin': (id) => accounts.setTeacherAdmin(req.user.id, id, true),
      'revoke-admin': (id) => accounts.setTeacherAdmin(req.user.id, id, false),
      'promote-event-manager': (id) => accounts.promoteStudentToEventManager(req.user.id, id),
      'revoke-event-manager': (id) => accounts.revokeEventManager(req.user.id, id),
    };
    const done = {
      deactivate: 'admin.teachers.deactivated',
      activate: 'admin.teachers.activated',
      'grant-admin': 'admin.teachers.adminGranted',
      'revoke-admin': 'admin.teachers.adminRevoked',
      'promote-event-manager': 'admin.teachers.managerGranted',
      'revoke-event-manager': 'admin.teachers.managerRevoked',
    };
    if (!Object.hasOwn(actions, action)) return next(httpError(400));
    const id = Number(body.id);
    const result = Number.isSafeInteger(id) ? actions[action](id) : null;
    if (!result) return next(httpError(404));

    const person = result.teacher ?? result.manager;
    const { name } = person;
    // BR-11, BR-67: an account that still owns events is told how many, and how to move them (BR-72).
    const owned = result.owned ?? result.ownership?.owned ?? 0;
    const keeps = { deactivate: 'admin.teachers.deactivatedKeepsEvents', 'revoke-event-manager': 'admin.teachers.revokeKeepsEvents' };
    if (result.error) setFlash(req, 'error', result.error);
    else if (owned > 0 && Object.hasOwn(keeps, action)) setFlash(req, 'success', keeps[action], { name, count: owned });
    else setFlash(req, 'success', done[action], { name });
    res.redirect(303, '/admin/teachers');
  });

  // §6: every event, with its owner, linking to its management page.
  router.get('/events', (req, res) => res.render('admin/events', { events: allEvents(db) }));
  // BR-48, BR-49: the office export. The page says how many rows the file has and whether it is
  // still provisional. The file is built afresh on every download.
  router.get('/export', (req, res) => res.render('admin/export', { summary: exportSummary(db) }));

  // §8: the one place a kennitala is decrypted (BR-19). Never cached, because of what it holds.
  router.get('/export.csv', (req, res) => {
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${exportFileName()}"`,
      'Cache-Control': 'no-store',
    });
    res.send(exportCsv(exportRows(db, kt)));
  });

  // BR-55: the manual purge, after a typed confirmation word. Allowed at any time (open question 24).
  const renderPurge = (res, status = 200, form = {}) =>
    res.status(status).render('admin/purge', { status: purgeStatus(db), errors: {}, ...form });

  router.get('/purge', (req, res) => renderPurge(res));

  router.post('/purge', (req, res) => {
    const body = req.body ?? {};
    if (!purgeConfirmed(body.confirm)) return renderPurge(res, 400, { errors: { confirm: 'purge.errors.confirm' } });
    const result = purgeData(db, req.user.id);
    if (result.error) setFlash(req, 'error', result.error);
    else setFlash(req, 'success', 'purge.done', { count: result.students });
    res.redirect(303, '/admin/purge');
  });

  // BR-56: the audit log, newest first, filtered by event and by a student's name.
  router.get('/audit', (req, res) => {
    const eventId = Number(req.query.event);
    const page = Number(req.query.page);
    const filter = {
      eventId: Number.isSafeInteger(eventId) && eventId > 0 ? eventId : null,
      student: searchTerm(req.query.student),
    };
    res.render('admin/audit', {
      filter,
      events: auditEvents(db),
      log: auditEntries(db, { ...filter, page: Number.isSafeInteger(page) && page > 0 ? page : 1 }),
    });
  });

  return router;
}
