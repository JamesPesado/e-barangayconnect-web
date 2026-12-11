const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const sharp = require('sharp');

const SESSION_COOKIE = 'ebc_staff_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_PHOTOS = 5;
const reportStatuses = ['Submitted', 'Under review', 'Responding', 'Resolved', 'Rejected'];
const reviewMarks = ['Reviewed', 'Unclear, need better photo', 'Not related / inappropriate'];

class HttpError extends Error {
  constructor(status, code, photoIndex) {
    super(code);
    this.status = status;
    this.code = code;
    this.photoIndex = photoIndex;
  }
}

function migrate(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      status TEXT NOT NULL,
      submitted_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS report_photos (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      filename TEXT NOT NULL UNIQUE,
      thumbnail_filename TEXT NOT NULL UNIQUE,
      original_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL,
      review_mark TEXT,
      reviewed_by TEXT,
      reviewed_by_id TEXT,
      reviewed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS report_photos_report_id ON report_photos(report_id);
    CREATE TABLE IF NOT EXISTS report_history (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      actor_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS staff_sessions (
      token_hash TEXT PRIMARY KEY,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      staff_role TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS staff_sessions_expires_at ON staff_sessions(expires_at);
  `);
  for (const [table, column, definition] of [
    ['report_photos', 'reviewed_by_id', 'TEXT'],
    ['report_history', 'actor_id', 'TEXT'],
    ['staff_sessions', 'staff_id', "TEXT NOT NULL DEFAULT ''"],
  ]) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some((item) => item.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
  db.exec("UPDATE staff_sessions SET staff_id = staff_name WHERE staff_id = ''");
}

function withTransaction(db, callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function secureEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function cookieValue(request, name) {
  const cookie = (request.headers.cookie || '').split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : '';
}

function reportPhotos(db, reportId) {
  return db.prepare(`
    SELECT id, original_type AS originalType, size_bytes AS sizeBytes, uploaded_at AS uploadedAt,
      review_mark AS reviewMark, reviewed_by AS reviewedBy, reviewed_by_id AS reviewedById,
      reviewed_at AS reviewedAt
    FROM report_photos WHERE report_id = ? ORDER BY uploaded_at, rowid
  `).all(reportId).map((photo) => ({
    ...photo,
    thumbnailUrl: `/api/admin/reports/${encodeURIComponent(reportId)}/photos/${encodeURIComponent(photo.id)}/thumbnail`,
    imageUrl: `/api/admin/reports/${encodeURIComponent(reportId)}/photos/${encodeURIComponent(photo.id)}`,
    downloadUrl: `/api/admin/reports/${encodeURIComponent(reportId)}/photos/${encodeURIComponent(photo.id)}?download=1`,
  }));
}

function reportRecord(db, row) {
  if (!row) return null;
  const payload = JSON.parse(row.payload);
  return {
    ...payload,
    id: row.id,
    status: row.status,
    submittedAt: row.submitted_at,
    photos: reportPhotos(db, row.id),
  };
}

function reportRow(db, id) {
  return db.prepare('SELECT id, payload, status, submitted_at FROM reports WHERE id = ?').get(id);
}

function nextReportId(db, now, suggestedId) {
  const year = now.getFullYear();
  const row = db.prepare(`
    SELECT MAX(CAST(substr(id, -6) AS INTEGER)) AS highest
    FROM reports WHERE id LIKE ?
  `).get(`RPT-${year}-%`);
  const highest = Math.max(10, row.highest || 0);
  const suggested = typeof suggestedId === 'string'
    ? suggestedId.match(new RegExp(`^RPT-${year}-(\\d{6})$`))
    : null;
  const sequence = suggested && Number(suggested[1]) > highest
    ? Number(suggested[1])
    : highest + 1;
  return `RPT-${year}-${String(sequence).padStart(6, '0')}`;
}

function makeSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

function setSessionCookie(response, token, secureCookie, maxAgeSeconds = SESSION_TTL_MS / 1000) {
  const flags = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secureCookie) flags.push('Secure');
  response.setHeader('Set-Cookie', flags.join('; '));
}

function validateReportInput(input) {
  if (!input || typeof input !== 'object') throw new HttpError(400, 'INVALID_REPORT');
  const fields = ['category', 'title', 'description', 'occurredAt'];
  if (fields.some((key) => typeof input[key] !== 'string' || !input[key].trim())) {
    throw new HttpError(400, 'INVALID_REPORT');
  }
  if (input.title.length > 120 || input.description.length > 5000) {
    throw new HttpError(400, 'INVALID_REPORT');
  }
  const address = input.location && input.location.address;
  if (typeof address !== 'string' || !address.trim() || address.length > 300) {
    throw new HttpError(400, 'INVALID_REPORT');
  }
  const reporter = input.reporter || {};
  const anonymous = reporter.anonymous === true;
  const cleanReporter = anonymous
    ? { name: 'Anonymous resident', phone: '', anonymous: true }
    : {
      name: typeof reporter.name === 'string' ? reporter.name.trim().slice(0, 120) : '',
      phone: typeof reporter.phone === 'string' ? reporter.phone.trim().slice(0, 40) : '',
      anonymous: false,
    };
  if (!anonymous && (!cleanReporter.name || !cleanReporter.phone)) throw new HttpError(400, 'INVALID_REPORT');
  return {
    category: input.category.trim().slice(0, 80),
    otherCategory: typeof input.otherCategory === 'string' ? input.otherCategory.trim().slice(0, 120) : '',
    urgency: ['low', 'medium', 'high', 'emergency'].includes(input.urgency) ? input.urgency : 'low',
    title: input.title.trim(),
    description: input.description.trim(),
    occurredAt: input.occurredAt,
    location: { address: address.trim() },
    reporter: cleanReporter,
    residentName: cleanReporter.name,
    reportType: input.category.trim().slice(0, 80),
    priority: ['crime', 'hazard'].includes(input.category) || ['high', 'emergency'].includes(input.urgency)
      ? 'High'
      : input.urgency === 'medium' ? 'Medium' : 'Low',
    status: 'Submitted',
    updates: [],
    internalNotes: [],
    comments: [],
  };
}

async function preparePhoto(file, index) {
  try {
    const image = sharp(file.buffer, { failOn: 'error', limitInputPixels: 40000000 });
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height || !['jpeg', 'png'].includes(metadata.format)) {
      throw new HttpError(400, 'PHOTO_INVALID_TYPE', index);
    }
    const originalType = metadata.format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const cleaned = await sharp(file.buffer, { failOn: 'error', limitInputPixels: 40000000 })
      .rotate()
      .jpeg({ quality: 90 })
      .toBuffer();
    const thumbnail = await sharp(cleaned)
      .resize(480, 360, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 76 })
      .toBuffer();
    return { originalType, sizeBytes: file.size, cleaned, thumbnail };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'PHOTO_INVALID_TYPE', index);
  }
}

function createApp({ db, storageDir, staffUsername, staffPassword, staffId, staffName = '', staffRole = 'Barangay Secretary', secureCookie = false, publicOrigin, allowLocalDevelopmentOrigins = false, mongoApi = false }) {
  if (!db || !storageDir || !staffUsername || !staffPassword) {
    throw new Error('Database, private storage path, STAFF_USERNAME, and STAFF_PASSWORD are required.');
  }
  const staffIdentifier = String(staffId || staffUsername).trim();
  const configuredStaffName = String(staffName || '').trim();
  const staffDisplayName = configuredStaffName && configuredStaffName.toLowerCase() !== 'barangay staff'
    ? configuredStaffName
    : String(staffUsername).trim().split('@')[0] || 'Staff';
  migrate(db);
  const app = express();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS },
  });
  const loginAttempts = new Map();
  const sessionFromRequest = (request) => {
    const token = cookieValue(request, SESSION_COOKIE);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const session = db.prepare('SELECT token_hash, staff_id AS id, staff_name AS name, staff_role AS role, expires_at FROM staff_sessions WHERE token_hash = ?').get(tokenHash);
    if (!session || session.expires_at <= Date.now()) {
      if (session) db.prepare('DELETE FROM staff_sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    return session;
  };
  const requireStaff = (request, response, next) => {
    const session = sessionFromRequest(request);
    if (!session) return response.status(401).json({ error: 'NOT_AUTHENTICATED' });
    request.staff = { id: session.id, name: session.name, role: session.role };
    return next();
  };
  const requireSameOrigin = (request, response, next) => {
    const origin = request.get('origin');
    const expectedOrigin = publicOrigin || `${request.protocol}://${request.get('host')}`;
    if (origin && origin !== expectedOrigin) {
      let isLocalDevelopmentOrigin = false;
      if (allowLocalDevelopmentOrigins) {
        try {
          const originHost = new URL(origin).hostname;
          const expectedHost = new URL(expectedOrigin).hostname;
          isLocalDevelopmentOrigin = ['localhost', '127.0.0.1', '::1'].includes(originHost)
            && ['localhost', '127.0.0.1', '::1'].includes(expectedHost);
        } catch (error) {
          isLocalDevelopmentOrigin = false;
        }
      }
      if (!isLocalDevelopmentOrigin) return response.status(403).json({ error: 'CROSS_ORIGIN_REQUEST' });
    }
    return next();
  };

  app.disable('x-powered-by');
  app.use((request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  if (mongoApi) {
    app.use('/api', require('./mongo-api.cjs'));
    app.use('/api/admin', (request, response) => response.status(404).json({ success: false, error: 'Admin endpoint not found.' }));
  }

  app.post('/api/auth/login', requireSameOrigin, (request, response) => {
    const address = request.ip || request.socket.remoteAddress || 'unknown';
    const attempt = loginAttempts.get(address);
    if (attempt && attempt.blockedUntil > Date.now()) {
      return response.status(429).json({ error: 'LOGIN_RATE_LIMITED' });
    }
    const username = request.body?.username;
    const password = request.body?.password;
    if (!secureEqual(username || '', staffUsername) || !secureEqual(password || '', staffPassword)) {
      const failures = attempt && attempt.blockedUntil <= Date.now() ? attempt.failures : (attempt?.failures || 0);
      const nextFailures = failures + 1;
      loginAttempts.set(address, {
        failures: nextFailures,
        blockedUntil: nextFailures >= 5 ? Date.now() + 15 * 60 * 1000 : 0,
      });
      return response.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }
    loginAttempts.delete(address);
    const token = makeSessionToken();
    const expiresAt = Date.now() + SESSION_TTL_MS;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    db.prepare('INSERT INTO staff_sessions (token_hash, staff_id, staff_name, staff_role, expires_at) VALUES (?, ?, ?, ?, ?)')
      .run(tokenHash, staffIdentifier, staffDisplayName, staffRole, expiresAt);
    setSessionCookie(response, token, secureCookie);
    return response.json({ session: { id: staffIdentifier, name: staffDisplayName, role: staffRole, expiresAt } });
  });

  app.get('/api/auth/session', (request, response) => {
    const session = sessionFromRequest(request);
    if (!session) return response.status(401).json({ error: 'NOT_AUTHENTICATED' });
    return response.json({ session: { id: session.id, name: session.name, role: session.role, expiresAt: session.expires_at } });
  });

  app.post('/api/auth/logout', requireSameOrigin, (request, response) => {
    const token = cookieValue(request, SESSION_COOKIE);
    if (token) db.prepare('DELETE FROM staff_sessions WHERE token_hash = ?')
      .run(crypto.createHash('sha256').update(token).digest('hex'));
    setSessionCookie(response, '', secureCookie, 0);
    return response.status(204).end();
  });

  app.post('/api/reports', requireSameOrigin, (request, response, next) => {
    upload.array('photos', MAX_PHOTOS)(request, response, (error) => {
      if (error) {
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
          return response.status(400).json({ error: 'PHOTO_TOO_LARGE' });
        }
        if (error instanceof multer.MulterError && ['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code)) {
          return response.status(400).json({ error: 'PHOTO_LIMIT_EXCEEDED' });
        }
        return next(error);
      }
      return next();
    });
  }, async (request, response, next) => {
    const writtenFiles = [];
    try {
      const input = JSON.parse(request.body.report || '{}');
      const report = validateReportInput(input);
      const files = request.files || [];
      const prepared = [];
      for (let index = 0; index < files.length; index += 1) {
        prepared.push(await preparePhoto(files[index], index));
      }

      await fs.mkdir(storageDir, { recursive: true });
      const submittedAt = new Date().toISOString();
      let id;
      let created;
      const photoRows = [];
      for (let index = 0; index < prepared.length; index += 1) {
        const idForPhoto = crypto.randomUUID();
        const filename = `${crypto.randomUUID()}.jpg`;
        const thumbnailFilename = `${crypto.randomUUID()}-thumb.jpg`;
        try {
          await fs.writeFile(path.join(storageDir, filename), prepared[index].cleaned, { flag: 'wx' });
          writtenFiles.push(path.join(storageDir, filename));
          await fs.writeFile(path.join(storageDir, thumbnailFilename), prepared[index].thumbnail, { flag: 'wx' });
          writtenFiles.push(path.join(storageDir, thumbnailFilename));
        } catch (error) {
          throw new HttpError(500, 'PHOTO_SAVE_FAILED', index);
        }
        photoRows.push({
          id: idForPhoto,
          filename,
          thumbnailFilename,
          originalType: prepared[index].originalType,
          sizeBytes: prepared[index].sizeBytes,
          uploadedAt: submittedAt,
        });
      }

      const saveReport = db.prepare('INSERT INTO reports (id, payload, status, submitted_at) VALUES (?, ?, ?, ?)');
      const savePhoto = db.prepare(`
        INSERT INTO report_photos
          (id, report_id, filename, thumbnail_filename, original_type, size_bytes, uploaded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      withTransaction(db, () => {
        id = nextReportId(db, new Date(), input.id);
        created = {
          ...report,
          id,
          submittedAt,
          updates: [{ status: 'Submitted', at: submittedAt, remark: 'Report received.' }],
        };
        saveReport.run(id, JSON.stringify(created), created.status, submittedAt);
        photoRows.forEach((photo) => savePhoto.run(
          photo.id, id, photo.filename, photo.thumbnailFilename, photo.originalType, photo.sizeBytes, photo.uploadedAt
        ));
        db.prepare('INSERT INTO report_history (id, report_id, action, actor, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(crypto.randomUUID(), id, 'Report submitted', created.reporter.name, null, submittedAt);
      });
      return response.status(201).json({ report: reportRecord(db, reportRow(db, id)) });
    } catch (error) {
      await Promise.all(writtenFiles.map((filename) => fs.unlink(filename).catch(() => {})));
      if (error instanceof SyntaxError) return response.status(400).json({ error: 'INVALID_REPORT' });
      return next(error);
    }
  });

  app.get('/api/admin/reports', requireStaff, (request, response) => {
    const rows = db.prepare('SELECT id, payload, status, submitted_at FROM reports ORDER BY submitted_at DESC').all();
    return response.json({ reports: rows.map((row) => reportRecord(db, row)) });
  });

  app.patch('/api/admin/reports/:reportId', requireSameOrigin, requireStaff, (request, response) => {
    const row = reportRow(db, request.params.reportId);
    if (!row) return response.status(404).json({ error: 'REPORT_NOT_FOUND' });
    const payload = JSON.parse(row.payload);
    const requestedStatus = request.body?.status;
    const note = typeof request.body?.note === 'string' ? request.body.note.trim().slice(0, 1000) : '';
    const timestamp = new Date().toISOString();
    if (requestedStatus && !reportStatuses.includes(requestedStatus)) {
      return response.status(400).json({ error: 'INVALID_REPORT_STATUS' });
    }
    if (requestedStatus && requestedStatus !== row.status) {
      payload.updates = [...(payload.updates || []), {
        status: requestedStatus,
        at: timestamp,
        actor: request.staff.name,
        actorId: request.staff.id,
        remark: `Status updated to ${requestedStatus}.`,
      }];
    }
    if (note) {
      payload.internalNotes = [...(payload.internalNotes || []), {
        id: crypto.randomUUID(),
        author: request.staff.name,
        authorId: request.staff.id,
        note,
        createdAt: timestamp,
      }];
    }
    withTransaction(db, () => {
      db.prepare('UPDATE reports SET payload = ?, status = ? WHERE id = ?')
        .run(JSON.stringify(payload), requestedStatus || row.status, row.id);
      if (note) {
        db.prepare('INSERT INTO report_history (id, report_id, action, actor, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(crypto.randomUUID(), row.id, `Internal note added: ${note}`, request.staff.name, request.staff.id, timestamp);
      }
      if (requestedStatus && requestedStatus !== row.status) {
        db.prepare('INSERT INTO report_history (id, report_id, action, actor, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(crypto.randomUUID(), row.id, `Status changed to ${requestedStatus}`, request.staff.name, request.staff.id, timestamp);
      }
    });
    return response.json({ report: reportRecord(db, reportRow(db, row.id)) });
  });

  app.post('/api/admin/reports/:reportId/photos/:photoId/review', requireSameOrigin, requireStaff, (request, response) => {
    const { reportId, photoId } = request.params;
    const mark = request.body?.mark;
    if (!reviewMarks.includes(mark)) return response.status(400).json({ error: 'INVALID_PHOTO_REVIEW' });
    const row = reportRow(db, reportId);
    if (!row) return response.status(404).json({ error: 'REPORT_NOT_FOUND' });
    const photo = db.prepare('SELECT id FROM report_photos WHERE id = ? AND report_id = ?').get(photoId, reportId);
    if (!photo) return response.status(404).json({ error: 'PHOTO_NOT_FOUND' });
    const timestamp = new Date().toISOString();
    const note = `Photo marked ${mark} by ${request.staff.name}.`;
    const payload = JSON.parse(row.payload);
    payload.internalNotes = [...(payload.internalNotes || []), {
      id: crypto.randomUUID(),
      author: request.staff.name,
      authorId: request.staff.id,
      note,
      createdAt: timestamp,
    }];
    withTransaction(db, () => {
      db.prepare('UPDATE report_photos SET review_mark = ?, reviewed_by = ?, reviewed_by_id = ?, reviewed_at = ? WHERE id = ? AND report_id = ?')
        .run(mark, request.staff.name, request.staff.id, timestamp, photoId, reportId);
      db.prepare('UPDATE reports SET payload = ? WHERE id = ?').run(JSON.stringify(payload), reportId);
      db.prepare('INSERT INTO report_history (id, report_id, action, actor, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(crypto.randomUUID(), reportId, note, request.staff.name, request.staff.id, timestamp);
    });
    return response.json({ report: reportRecord(db, reportRow(db, reportId)) });
  });

  const servePhoto = async (request, response, next) => {
    try {
      const { reportId, photoId } = request.params;
      const photo = db.prepare(`
        SELECT filename, thumbnail_filename FROM report_photos WHERE id = ? AND report_id = ?
      `).get(photoId, reportId);
      if (!photo) return response.status(404).type('text').send('Photo not found.');
      const filename = request.params.variant === 'thumbnail' ? photo.thumbnail_filename : photo.filename;
      const fullPath = path.join(storageDir, filename);
      const contents = await fs.readFile(fullPath);
      response.type('image/jpeg');
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('Content-Disposition', request.query.download === '1' ? `attachment; filename="${photoId}.jpg"` : 'inline');
      return response.send(contents);
    } catch (error) {
      if (error.code === 'ENOENT') return response.status(404).type('text').send('Photo file is unavailable.');
      return next(error);
    }
  };
  app.get('/api/admin/reports/:reportId/photos/:photoId', requireStaff, servePhoto);
  app.get('/api/admin/reports/:reportId/photos/:photoId/:variant', requireStaff, servePhoto);

  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    if (error instanceof HttpError) {
      return response.status(error.status).json({
        error: error.code,
        ...(Number.isInteger(error.photoIndex) ? { photoIndex: error.photoIndex } : {}),
      });
    }
    console.error('Request failed.', error);
    return response.status(500).json({ error: 'SERVER_ERROR' });
  });
  return app;
}

module.exports = { createApp, migrate, reviewMarks };
