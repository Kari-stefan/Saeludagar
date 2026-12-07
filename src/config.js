import path from 'node:path';

export const ROOT_DIR = path.resolve(import.meta.dirname, '..');

// Absence-point rules (BR-47). Constants in code, not admin settings.
export const POINTS_PER_ATTENDANCE = 4;
export const MAX_POINTS_PER_COURSE = 4;
export const MAX_SIGNUPS_PER_STUDENT = 4;
export const MAX_SIGNUPS_PER_DAY = 2;

function resolvePath(value, fallback) {
  const p = value || fallback;
  return p === ':memory:' ? p : path.resolve(ROOT_DIR, p);
}

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: Number(env.PORT) || 3000,
    // The address to listen on. Production listens only on this machine (nginx is in front);
    // development has no address, so the site is reachable on every interface, as before.
    host: (env.HOST || '').trim() || (nodeEnv === 'production' ? '127.0.0.1' : undefined),
    baseUrl: env.BASE_URL || 'http://localhost:3000',
    schoolName: (env.SCHOOL_NAME || '').trim(),
    // BR-58: the addresses on the privacy page and /info. Required in production (createApp).
    contactEmail: (env.CONTACT_EMAIL || '').trim(),
    privacyEmail: (env.PRIVACY_EMAIL || '').trim(),
    databasePath: resolvePath(env.DATABASE_PATH, './data/saeludagar.db'),
    uploadDir: resolvePath(env.UPLOAD_DIR, './uploads'),
    backupDir: resolvePath(env.BACKUP_DIR, './backups'),
    sessionSecret: env.SESSION_SECRET || '',
    kennitalaEncKey: env.KENNITALA_ENC_KEY || '',
    kennitalaHmacKey: env.KENNITALA_HMAC_KEY || '',
    trustProxy: env.TRUST_PROXY === '1',
  };
}
