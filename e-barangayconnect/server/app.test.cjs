const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const sharp = require('sharp');
const { test } = require('node:test');
const { createApp } = require('./app.cjs');

test('authenticated report photo upload, privacy, validation, and review flow', async (context) => {
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'ebc-report-api-'));
  const db = new DatabaseSync(path.join(temporaryDirectory, 'test.sqlite'));
  const storageDir = path.join(temporaryDirectory, 'private');
  const app = createApp({
    db,
    storageDir,
    staffUsername: 'test-staff',
    staffPassword: 'a-long-test-password',
    staffId: 'staff-001',
    staffName: 'Test Secretary',
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const image = await sharp({
    create: { width: 40, height: 30, channels: 3, background: { r: 90, g: 120, b: 160 } },
  }).jpeg().toBuffer();

  context.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
  });

  const reportInput = (overrides = {}) => ({
    id: `RPT-${new Date().getFullYear()}-000011`,
    category: 'flooding',
    urgency: 'medium',
    title: 'Water by the footbridge',
    description: 'Water is collecting beside the footbridge after rainfall.',
    occurredAt: new Date().toISOString(),
    location: { address: 'Purok 3, footbridge' },
    reporter: { name: 'Resident Name', phone: '09171234567', anonymous: false },
    ...overrides,
  });
  const createMultipart = (report, photos = []) => {
    const form = new FormData();
    form.append('report', JSON.stringify(report));
    photos.forEach((photo, index) => {
      form.append('photos', new Blob([photo.bytes || photo], { type: photo.type || 'image/jpeg' }), `private-name-${index}.jpg`);
    });
    return form;
  };
  const login = async () => {
    const response = await fetch(`${origin}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'test-staff', password: 'a-long-test-password' }),
    });
    assert.equal(response.status, 200);
    cookie = response.headers.get('set-cookie').split(';')[0];
    const sessionResponse = await fetch(`${origin}/api/auth/session`, { headers: { Cookie: cookie } });
    const { session } = await sessionResponse.json();
    assert.equal(session.id, 'staff-001');
    assert.equal(session.name, 'Test Secretary');
    assert.equal(session.role, 'Barangay Secretary');
    assert.ok(session.expiresAt);
  };
  const submit = (report, photos) => fetch(`${origin}/api/reports`, {
    method: 'POST',
    body: createMultipart(report, photos),
  });

  const unauthorizedList = await fetch(`${origin}/api/admin/reports`);
  assert.equal(unauthorizedList.status, 401);

  const crossOriginRequest = await fetch(`${origin}/api/reports`, {
    method: 'POST',
    headers: { Origin: 'https://untrusted.example' },
  });
  assert.equal(crossOriginRequest.status, 403);

  const withPhotosResponse = await submit(reportInput(), [image, image, image]);
  assert.equal(withPhotosResponse.status, 201);
  const { report: withPhotos } = await withPhotosResponse.json();
  assert.match(withPhotos.id, /^RPT-\d{4}-\d{6}$/);
  assert.equal(withPhotos.photos.length, 3);
  assert.ok(withPhotos.photos.every((photo) => photo.originalType === 'image/jpeg' && photo.sizeBytes > 0));
  assert.ok(withPhotos.photos.every((photo) => !photo.filename && photo.imageUrl.includes(photo.id)));

  const anonymousResponse = await submit(reportInput({
    reporter: { name: 'Private Citizen', phone: '09179998888', anonymous: true },
  }), [image]);
  assert.equal(anonymousResponse.status, 201);
  const { report: anonymousReport } = await anonymousResponse.json();
  assert.deepEqual(anonymousReport.reporter, { name: 'Anonymous resident', phone: '', anonymous: true });
  assert.equal(anonymousReport.photos.length, 1);

  const noPhotoResponse = await submit(reportInput(), []);
  assert.equal(noPhotoResponse.status, 201);
  const { report: noPhotoReport } = await noPhotoResponse.json();
  assert.deepEqual(noPhotoReport.photos, []);

  const pdfResponse = await submit(reportInput(), [{ bytes: Buffer.from('%PDF-1.7 invalid'), type: 'application/pdf' }]);
  assert.equal(pdfResponse.status, 400);
  assert.equal((await pdfResponse.json()).error, 'PHOTO_INVALID_TYPE');

  const oversizedResponse = await submit(reportInput(), [Buffer.alloc(5 * 1024 * 1024 + 1)]);
  assert.equal(oversizedResponse.status, 400);
  assert.equal((await oversizedResponse.json()).error, 'PHOTO_TOO_LARGE');

  const tooManyResponse = await submit(reportInput(), [image, image, image, image, image, image]);
  assert.equal(tooManyResponse.status, 400);
  assert.equal((await tooManyResponse.json()).error, 'PHOTO_LIMIT_EXCEEDED');

  const loggedOutPhotoResponse = await fetch(`${origin}${withPhotos.photos[0].imageUrl}`);
  assert.equal(loggedOutPhotoResponse.status, 401);

  await login();
  const adminListResponse = await fetch(`${origin}/api/admin/reports`, { headers: { Cookie: cookie } });
  assert.equal(adminListResponse.status, 200);
  const adminReports = (await adminListResponse.json()).reports;
  const savedReport = adminReports.find((report) => report.id === withPhotos.id);
  assert.equal(savedReport.photos.length, 3);
  assert.equal(savedReport.reporter.name, 'Resident Name');

  const originalPhotoResponse = await fetch(`${origin}${savedReport.photos[0].imageUrl}`, { headers: { Cookie: cookie } });
  assert.equal(originalPhotoResponse.status, 200);
  const savedBytes = Buffer.from(await originalPhotoResponse.arrayBuffer());
  const savedMetadata = await sharp(savedBytes).metadata();
  assert.equal(savedMetadata.exif, undefined);
  assert.equal(savedMetadata.format, 'jpeg');

  const markResponse = await fetch(
    `${origin}/api/admin/reports/${encodeURIComponent(withPhotos.id)}/photos/${encodeURIComponent(savedReport.photos[1].id)}/review`,
    {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mark: 'Unclear, need better photo' }),
    }
  );
  assert.equal(markResponse.status, 200);
  const reviewedReport = (await markResponse.json()).report;
  const reviewedPhoto = reviewedReport.photos.find((photo) => photo.id === savedReport.photos[1].id);
  assert.equal(reviewedPhoto.reviewMark, 'Unclear, need better photo');
  assert.equal(reviewedPhoto.reviewedBy, 'Test Secretary');
  assert.equal(reviewedPhoto.reviewedById, 'staff-001');
  assert.ok(reviewedPhoto.reviewedAt);
  assert.equal(reviewedReport.status, 'Submitted');
  assert.match(reviewedReport.internalNotes.at(-1).note, /Photo marked Unclear, need better photo by Test Secretary/);
  assert.equal(reviewedReport.internalNotes.at(-1).authorId, 'staff-001');
  const photoReviewHistory = db.prepare('SELECT actor, actor_id AS actorId FROM report_history WHERE report_id = ? AND action LIKE ?')
    .get(withPhotos.id, 'Photo marked%');
  assert.equal(photoReviewHistory.actor, 'Test Secretary');
  assert.equal(photoReviewHistory.actorId, 'staff-001');

  const files = await fs.readdir(storageDir);
  assert.equal(files.length, 8);
  assert.ok(files.every((filename) => /^[a-f0-9-]+(?:-thumb)?\.jpg$/.test(filename)));
  assert.ok(!files.some((filename) => filename.includes('private-name')));
});

test('Mongo admin routes reject missing authentication and resident role', async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'ebc-mongo-auth-'));
  const db = new DatabaseSync(path.join(temporaryDirectory, 'test.sqlite'));
  const app = createApp({
    db,
    storageDir: path.join(temporaryDirectory, 'private'),
    staffUsername: 'test-staff',
    staffPassword: 'a-long-test-password',
    mongoApi: true,
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { signToken } = require('./mongo-helpers.cjs');
  const { verifyToken, sanitizeInput } = require('./mongo-helpers.cjs');
  const residentToken = signToken({ _id: '507f1f77bcf86cd799439011', role: 'resident' });
  assert.equal(verifyToken(residentToken).role, 'resident');
  const unsafe = { name: ' Resident ', nested: { ok: ' yes ' } };
  unsafe[`$${'where'}`] = 'blocked';
  unsafe['key.value'] = 'blocked';
  unsafe.nested[`$${'gt'}`] = 1;
  assert.deepEqual(sanitizeInput(unsafe), { name: 'Resident', nested: { ok: 'yes' } });

  context.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const missingAuth = await fetch(`${origin}/api/admin/stats`);
  assert.equal(missingAuth.status, 401);
  assert.deepEqual(await missingAuth.json(), { success: false, error: 'Authentication required.' });

  const residentAuth = await fetch(`${origin}/api/admin/stats`, {
    headers: { Authorization: `Bearer ${residentToken}` },
  });
  assert.equal(residentAuth.status, 403);
  assert.deepEqual(await residentAuth.json(), { success: false, error: 'Administrator access required.' });

  const unauthenticatedPrint = await fetch(`${origin}/api/admin/requests/507f1f77bcf86cd799439011/print?mode=certificate`);
  assert.equal(unauthenticatedPrint.status, 401);
  const residentPrint = await fetch(`${origin}/api/admin/requests/507f1f77bcf86cd799439011/print?mode=certificate`, {
    headers: { Authorization: `Bearer ${residentToken}` },
  });
  assert.equal(residentPrint.status, 403);
});

test('release requires ID verification confirmation and records the verifying admin and time', async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'ebc-request-release-'));
  const db = new DatabaseSync(path.join(temporaryDirectory, 'test.sqlite'));
  const app = createApp({
    db,
    storageDir: path.join(temporaryDirectory, 'private'),
    staffUsername: 'test-staff',
    staffPassword: 'a-long-test-password',
    mongoApi: true,
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { signToken } = require('./mongo-helpers.cjs');
  const DocumentRequest = require('../database/models/DocumentRequest');
  const originalFindById = DocumentRequest.findById;
  const requestId = '507f1f77bcf86cd799439011';
  const adminId = '507f1f77bcf86cd799439012';
  const record = {
    status: 'Ready for pickup',
    idAttachment: null,
    statusHistory: [],
    async save() { this.saved = true; },
  };
  DocumentRequest.findById = async () => record;
  const adminToken = signToken({ _id: adminId, role: 'admin' });

  context.after(async () => {
    DocumentRequest.findById = originalFindById;
    await new Promise((resolve) => server.close(resolve));
    db.close();
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const release = (body) => fetch(`${origin}/api/admin/requests/${requestId}/release`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const unconfirmed = await release({ note: 'Resident picked up document.' });
  assert.equal(unconfirmed.status, 400);
  assert.equal(record.status, 'Ready for pickup');
  assert.equal(record.saved, undefined);

  const confirmed = await release({ note: 'ID checked at barangay hall.', idVerificationConfirmed: true });
  assert.equal(confirmed.status, 200);
  assert.equal(record.status, 'Released');
  assert.equal(record.idVerifiedBy, adminId);
  assert.ok(record.idVerifiedAt instanceof Date);
  assert.equal(record.idVerifiedAt, record.releasedAt);
  assert.equal(record.statusHistory[0].changedBy, adminId);
  assert.equal(record.saved, true);
});

test('authorized certificate print endpoint records an audit event', async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'ebc-print-audit-'));
  const db = new DatabaseSync(path.join(temporaryDirectory, 'test.sqlite'));
  const app = createApp({
    db,
    storageDir: path.join(temporaryDirectory, 'private'),
    staffUsername: 'test-staff',
    staffPassword: 'a-long-test-password',
    mongoApi: true,
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { signToken } = require('./mongo-helpers.cjs');
  const DocumentRequest = require('../database/models/DocumentRequest');
  const PrintAudit = require('../database/models/PrintAudit');
  const BarangaySettings = require('../database/models/BarangaySettings');
  const Resident = require('../database/models/Resident');
  const originalMethods = {
    requestFindById: DocumentRequest.findById,
    auditCreate: PrintAudit.create,
    auditFind: PrintAudit.find,
    settingsFindOne: BarangaySettings.findOne,
    residentFindById: Resident.findById,
  };
  const requestId = '507f1f77bcf86cd799439011';
  const auditEntries = [];
  let requestStatus = 'Ready for pickup';
  DocumentRequest.findById = () => ({
    populate() { return this; },
    lean: async () => ({
      _id: requestId,
      referenceNo: 'EBC-2026-000001',
      documentType: 'Barangay Clearance',
      status: requestStatus,
      purpose: 'Employment',
      releasedAt: new Date('2026-12-03T00:00:00Z'),
      applicantDetails: {
        firstName: 'Juan',
        middleName: 'Miguel',
        lastName: 'Dela Cruz',
        dateOfBirth: '1990-01-15',
        sex: 'Male',
        civilStatus: 'Single',
        citizenship: 'Filipino',
        houseStreet: '12 Sample Street',
      },
      documentDetails: {},
      statusHistory: [],
    }),
  });
  BarangaySettings.findOne = () => ({ lean: async () => ({ barangayName: 'Barangay Test', certificateStatuses: ['Ready for pickup'] }) });
  Resident.findById = () => ({ select: () => ({ lean: async () => ({ fullName: 'Test Admin' }) }) });
  PrintAudit.create = async (entry) => { auditEntries.push(entry); };
  PrintAudit.find = () => ({
    sort() { return this; },
    populate() { return this; },
    lean: async () => auditEntries.map((entry) => ({ ...entry, printedAt: new Date(), mode: entry.mode, printedBy: { fullName: 'Test Admin' } })),
  });

  context.after(async () => {
    DocumentRequest.findById = originalMethods.requestFindById;
    PrintAudit.create = originalMethods.auditCreate;
    PrintAudit.find = originalMethods.auditFind;
    BarangaySettings.findOne = originalMethods.settingsFindOne;
    Resident.findById = originalMethods.residentFindById;
    await new Promise((resolve) => server.close(resolve));
    db.close();
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const adminToken = signToken({ _id: '507f1f77bcf86cd799439012', role: 'admin' });
  const response = await fetch(`${origin}/api/admin/requests/${requestId}/print?mode=certificate`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.status, 200);
  const certificate = await response.text();
  assert.match(certificate, /BARANGAY BENJAMIN TIRONA/);
  assert.match(certificate, /<strong>Juan Miguel Dela Cruz<\/strong>/);
  assert.match(certificate, /Issued this December 3, 2026/);
  assert.match(certificate, /@page\{size:A4;margin:0\}/);
  assert.doesNotMatch(certificate, /Barangay Test|—|Contact:|Email:/);
  assert.equal(auditEntries.length, 1);
  assert.equal(auditEntries[0].documentRequest, requestId);
  assert.equal(auditEntries[0].documentType, 'Barangay Clearance');
  assert.equal(auditEntries[0].printedBy, '507f1f77bcf86cd799439012');
  assert.equal(auditEntries[0].mode, 'certificate');

  requestStatus = 'Pending';
  const pendingResponse = await fetch(`${origin}/api/admin/requests/${requestId}/print?mode=certificate`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(pendingResponse.status, 409);
  assert.equal(auditEntries.length, 1);
});

test('document requests save, stay private to their resident, and follow the admin release lifecycle', async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  const previousUploadPath = process.env.EBC_PRIVATE_UPLOADS_PATH;
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'ebc-document-request-'));
  const privateDirectory = path.join(temporaryDirectory, 'private');
  process.env.EBC_PRIVATE_UPLOADS_PATH = privateDirectory;
  const db = new DatabaseSync(path.join(temporaryDirectory, 'test.sqlite'));
  const app = createApp({
    db,
    storageDir: privateDirectory,
    staffUsername: 'test-staff',
    staffPassword: 'a-long-test-password',
    mongoApi: true,
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { signToken } = require('./mongo-helpers.cjs');
  const { Counter } = require('../database/models/Counter');
  const DocumentRequest = require('../database/models/DocumentRequest');
  const Notification = require('../database/models/Notification');
  const Resident = require('../database/models/Resident');
  const originalMethods = {
    counterFindOneAndUpdate: Counter.findOneAndUpdate,
    requestCreate: DocumentRequest.create,
    requestCountDocuments: DocumentRequest.countDocuments,
    requestFind: DocumentRequest.find,
    requestFindOne: DocumentRequest.findOne,
    requestFindById: DocumentRequest.findById,
    notificationCreate: Notification.create,
    residentFindById: Resident.findById,
    consoleError: console.error,
  };
  const residentId = '507f1f77bcf86cd799439021';
  const savedRequests = [];
  const loggedErrors = [];
  let sequence = 0;
  let failNotification = true;
  Counter.findOneAndUpdate = () => ({ lean: async () => ({ sequence: ++sequence }) });
  Resident.findById = () => ({
    select: async () => ({ _id: residentId, role: 'resident', verificationStatus: 'Verified' }),
  });
  DocumentRequest.create = async (record) => {
    const created = {
      ...record,
      _id: `507f1f77bcf86cd7994390${30 + savedRequests.length}`,
      status: 'Pending',
      submittedAt: new Date(Date.now() + savedRequests.length),
      async save() {},
    };
    savedRequests.push(created);
    return created;
  };
  const matchesStatus = (record, filter) => !filter
    || (filter.$in ? filter.$in.includes(record.status) : record.status === filter);
  DocumentRequest.countDocuments = async (filter) => savedRequests.filter((record) => (
    matchesStatus(record, filter.status)
    && (!filter.documentType || record.documentType === filter.documentType)
  )).length;
  DocumentRequest.find = (filter) => {
    let skip = 0;
    let limit = 8;
    return {
      populate() { return this; },
      sort() { savedRequests.sort((left, right) => right.submittedAt - left.submittedAt); return this; },
      skip(value) { skip = value; return this; },
      limit(value) { limit = value; return this; },
      lean: async () => savedRequests.filter((record) => (
        matchesStatus(record, filter.status)
        && (!filter.resident || record.resident === filter.resident)
        && (!filter.documentType || record.documentType === filter.documentType)
      )).slice(skip, skip + limit),
    };
  };
  DocumentRequest.findOne = (filter) => ({
    select() { return this; },
    lean: async () => savedRequests.find((record) => (
      record.referenceNo === filter.referenceNo
      && (!filter.resident || record.resident === filter.resident)
    )) || null,
  });
  DocumentRequest.findById = async (id) => savedRequests.find((record) => record._id === id) || null;
  Notification.create = async (record) => {
    if (failNotification) throw new Error('test notification insert failed');
    return record;
  };
  console.error = (...args) => { loggedErrors.push(args.map(String).join(' ')); };

  context.after(async () => {
    Counter.findOneAndUpdate = originalMethods.counterFindOneAndUpdate;
    DocumentRequest.create = originalMethods.requestCreate;
    DocumentRequest.countDocuments = originalMethods.requestCountDocuments;
    DocumentRequest.find = originalMethods.requestFind;
    DocumentRequest.findOne = originalMethods.requestFindOne;
    DocumentRequest.findById = originalMethods.requestFindById;
    Notification.create = originalMethods.notificationCreate;
    Resident.findById = originalMethods.residentFindById;
    console.error = originalMethods.consoleError;
    await new Promise((resolve) => server.close(resolve));
    db.close();
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    if (previousUploadPath === undefined) delete process.env.EBC_PRIVATE_UPLOADS_PATH;
    else process.env.EBC_PRIVATE_UPLOADS_PATH = previousUploadPath;
  });

  const residentToken = signToken({ _id: residentId, role: 'resident' });
  const adminToken = signToken({ _id: '507f1f77bcf86cd799439022', role: 'admin' });
  const jpeg = await sharp({
    create: { width: 20, height: 20, channels: 3, background: { r: 80, g: 120, b: 160 } },
  }).jpeg().toBuffer();
  const submit = async (includeId) => {
    const body = new FormData();
    body.append('documentType', 'Barangay Clearance');
    body.append('purpose', 'Employment');
    body.append('applicantDetails', JSON.stringify({
      firstName: 'Test',
      lastName: 'Resident',
      dateOfBirth: '1990-01-15',
      sex: 'Male',
      civilStatus: 'Single',
      citizenship: 'Filipino',
      houseStreet: '12 Test Street',
      contactNumber: '09171234567',
      email: 'test@example.test',
    }));
    body.append('documentDetails', '{}');
    if (includeId) body.append('idAttachment', new Blob([jpeg], { type: 'image/jpeg' }), 'test-id.jpg');
    return fetch(`${origin}/api/requests`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${residentToken}` },
      body,
    });
  };

  const withoutIdResponse = await submit(false);
  assert.equal(withoutIdResponse.status, 201);
  const withoutIdResult = await withoutIdResponse.json();
  const withoutIdRequest = withoutIdResult.data.request;
  assert.equal(withoutIdRequest.status, 'Pending');
  assert.equal(withoutIdRequest.idAttachment, null);
  assert.equal(savedRequests.length, 1);
  assert.ok(loggedErrors.some((message) => message.includes('was saved, but its admin notification failed')));

  failNotification = false;
  const withIdResponse = await submit(true);
  assert.equal(withIdResponse.status, 201);
  const withIdRequest = (await withIdResponse.json()).data.request;
  assert.equal(withIdRequest.status, 'Pending');
  assert.ok(withIdRequest.idAttachment);
  await fs.access(path.join(privateDirectory, withIdRequest.idAttachment));
  assert.equal(savedRequests.length, 2);

  const adminResponse = await fetch(`${origin}/api/admin/requests`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminResponse.status, 200);
  const adminList = await adminResponse.json();
  assert.deepEqual(adminList.data.requests.map((request) => request.referenceNo), [
    withIdRequest.referenceNo,
    withoutIdRequest.referenceNo,
  ]);
  assert.ok(adminList.data.requests.every((request) => request.status === 'Pending'));

  const unauthenticatedTracking = await fetch(`${origin}/api/tracking/requests/${withoutIdRequest.referenceNo}`);
  assert.equal(unauthenticatedTracking.status, 401);
  const otherResidentToken = signToken({ _id: '507f1f77bcf86cd799439023', role: 'resident' });
  const anotherResidentsTracking = await fetch(`${origin}/api/tracking/requests/${withoutIdRequest.referenceNo}`, {
    headers: { Authorization: `Bearer ${otherResidentToken}` },
  });
  assert.equal(anotherResidentsTracking.status, 404);
  const adminTracking = await fetch(`${origin}/api/tracking/requests/${withoutIdRequest.referenceNo}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminTracking.status, 403);
  const trackingResponse = await fetch(`${origin}/api/tracking/requests/${withoutIdRequest.referenceNo}`, {
    headers: { Authorization: `Bearer ${residentToken}` },
  });
  assert.equal(trackingResponse.status, 200);
  assert.equal((await trackingResponse.json()).data.record.referenceNo, withoutIdRequest.referenceNo);

  const residentMine = await fetch(`${origin}/api/requests/mine`, {
    headers: { Authorization: `Bearer ${residentToken}` },
  });
  assert.deepEqual((await residentMine.json()).data.requests.map((request) => request.referenceNo), [
    withIdRequest.referenceNo,
    withoutIdRequest.referenceNo,
  ]);
  const otherResidentMine = await fetch(`${origin}/api/requests/mine`, {
    headers: { Authorization: `Bearer ${otherResidentToken}` },
  });
  assert.deepEqual((await otherResidentMine.json()).data.requests, []);

  const residentStatusUpdate = await fetch(`${origin}/api/admin/requests/${withoutIdRequest._id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${residentToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'Processing' }),
  });
  assert.equal(residentStatusUpdate.status, 403);

  const updateStatus = (status) => fetch(`${origin}/api/admin/requests/${withoutIdRequest._id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status }),
  });
  const processingResponse = await updateStatus('Processing');
  assert.equal(processingResponse.status, 200);
  assert.equal((await processingResponse.json()).data.request.status, 'Processing');
  const readyResponse = await updateStatus('Ready for Release');
  assert.equal(readyResponse.status, 200);
  assert.equal((await readyResponse.json()).data.request.status, 'Ready for Release');
  const releasedResponse = await fetch(`${origin}/api/admin/requests/${withoutIdRequest._id}/release`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ idVerificationConfirmed: true, note: 'Verified at release.' }),
  });
  assert.equal(releasedResponse.status, 200);
  assert.equal((await releasedResponse.json()).data.request.status, 'Released');
  const finalAdminList = await fetch(`${origin}/api/admin/requests`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const finalAdminRequests = (await finalAdminList.json()).data.requests;
  assert.equal(finalAdminRequests.find((request) => request._id === withoutIdRequest._id).status, 'Released');
  const finalMine = await fetch(`${origin}/api/requests/mine`, {
    headers: { Authorization: `Bearer ${residentToken}` },
  });
  const releasedResidentRequest = (await finalMine.json()).data.requests.find((request) => request._id === withoutIdRequest._id);
  assert.equal(releasedResidentRequest.status, 'Released');
  const finalTracking = await fetch(`${origin}/api/tracking/requests/${withoutIdRequest.referenceNo}`, {
    headers: { Authorization: `Bearer ${residentToken}` },
  });
  assert.equal((await finalTracking.json()).data.record.status, 'Released');
});
