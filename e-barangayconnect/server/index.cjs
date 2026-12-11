const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env.local') });
const { DatabaseSync } = require('node:sqlite');
const { createApp } = require('./app.cjs');
const { connectDatabase } = require('../database/config/db');

const root = path.resolve(__dirname, '..');
const databasePath = path.resolve(process.env.EBC_DATABASE_PATH || path.join(__dirname, 'data', 'ebc.sqlite'));
const storageDir = path.resolve(process.env.EBC_PRIVATE_UPLOADS_PATH || path.join(__dirname, 'private-uploads'));
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new DatabaseSync(databasePath);

async function start() {
  await connectDatabase();
  const staffUsername = process.env.STAFF_USERNAME || process.env.ADMIN_EMAIL;
  const staffPassword = process.env.STAFF_PASSWORD || process.env.ADMIN_PASSWORD;
  const app = createApp({
    db,
    storageDir,
    staffUsername,
    staffPassword,
    staffId: process.env.STAFF_ID || staffUsername,
    staffName: process.env.STAFF_DISPLAY_NAME || '',
    staffRole: 'Barangay Secretary',
    secureCookie: process.env.COOKIE_SECURE === 'true',
    allowLocalDevelopmentOrigins: process.env.NODE_ENV === 'development',
    publicOrigin: process.env.PUBLIC_ORIGIN || (process.env.NODE_ENV === 'development' ? `http://localhost:${process.env.FRONTEND_PORT || 3000}` : undefined),
    mongoApi: true,
  });
  app.get('/api/health', (request, response) => response.json({ status: 'ok' }));
  app.use('/uploads', require('express').static(path.join(root, 'public', 'uploads'), { fallthrough: false }));

  const buildDir = path.join(root, 'build');
  if (fs.existsSync(path.join(buildDir, 'index.html'))) {
    app.use(require('express').static(buildDir, { index: false }));
    app.get(/.*/, (request, response, next) => {
      if (request.path.startsWith('/api/')) return next();
      return response.sendFile(path.join(buildDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3001);
  const server = app.listen(port, () => {
    console.log(`eBarangay API listening on port ${port}`);
  });

  function shutdown() {
    server.close(async () => {
      db.close();
      await require('mongoose').disconnect();
      process.exit(0);
    });
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error('Unable to start eBarangay API.', error);
  db.close();
  require('mongoose').disconnect().catch((disconnectError) => {
    console.error('Unable to disconnect from MongoDB after startup failure.', disconnectError);
  });
  process.exit(1);
});
