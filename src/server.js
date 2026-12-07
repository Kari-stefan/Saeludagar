import { loadConfig } from './config.js';
import { openDatabase } from './db/index.js';
import { SCHEMA_VERSION } from './db/migrate.js';
import { SqliteSessionStore } from './db/sessionStore.js';
import { createApp } from './app.js';
import { startAutoPurge } from './jobs/autoPurge.js';
import { startSessionCleanup } from './jobs/sessionCleanup.js';

const config = loadConfig();

const db = openDatabase(config.databasePath);
if (db.pragma('user_version', { simple: true }) !== SCHEMA_VERSION) {
  console.error('The database is not set up. Run: npm run migrate');
  process.exit(1);
}

const sessionStore = new SqliteSessionStore(db);
let app;
try {
  app = createApp({ config, db, sessionStore });
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// Scheduled jobs run inside this process (AGENT_START §8).
let stopSessionCleanup = () => {};
let stopAutoPurge = () => {};

// Express 5 passes listen errors (such as a busy port) to this callback.
const onListening = (err) => {
  if (err) {
    console.error(err.code === 'EADDRINUSE'
      ? `Port ${config.port} is already in use. Stop the other server, or set PORT in .env to a free port.`
      : `Could not start the server: ${err.message}`);
    db.close();
    process.exit(1);
  }
  console.log(`Sæludagar is running at http://localhost:${config.port}`);
  stopSessionCleanup = startSessionCleanup(sessionStore);
  stopAutoPurge = startAutoPurge(db);
};
const server = config.host ? app.listen(config.port, config.host, onListening) : app.listen(config.port, onListening);

// Ctrl+C (or systemd's stop) waits a few seconds for open requests.
// A second Ctrl+C stops at once.
let stopping = false;
async function shutdown() {
  if (stopping) process.exit(1);
  stopping = true;
  stopSessionCleanup();
  stopAutoPurge();
  setTimeout(() => server.closeAllConnections(), 5000).unref();
  await new Promise((resolve) => server.close(resolve));
  db.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
