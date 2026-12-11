const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const { del, get, head } = require('@vercel/blob');
const { handleUpload } = require('@vercel/blob/client');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Resident = require('../database/models/Resident');
const Ambulance = require('../database/models/Ambulance');
const Report = require('../database/models/Report');
const Booking = require('../database/models/Booking');
const DocumentRequest = require('../database/models/DocumentRequest');
const Notification = require('../database/models/Notification');
const PrintAudit = require('../database/models/PrintAudit');
const BarangaySettings = require('../database/models/BarangaySettings');
const DocumentTemplate = require('../database/models/DocumentTemplate');
const { getNextSequence } = require('../database/models/Counter');
const { ageAt, certificateHasRequiredDetails, printDocumentHtml } = require('./print.cjs');
const { fieldConfig, normalizeFieldValues, validateDocumentRequestInput } = require('./document-request-validation.cjs');
const { validateIdAttachmentBuffer } = require('./request-upload-validation.cjs');
const {
  createRateLimiter,
  requireAdmin,
  requireAuth,
  safeUser,
  sanitizeInput,
  sendError,
  sendSuccess,
  signToken,
  validateFullName,
} = require('./mongo-helpers.cjs');

const router = express.Router();
const publicPostLimit = createRateLimiter({ limit: 20 });
const loginLimit = createRateLimiter({ limit: 8 });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 3 } });
const idUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const statuses = {
  requests: ['Pending', 'Processing', 'Ready for Release', 'Released', 'Rejected'],
  reports: ['Submitted', 'Under review', 'Responding', 'Resolved', 'Rejected'],
  ambulance: ['Pending', 'Dispatched', 'Completed', 'Cancelled'],
};
const legacyRequestStatuses = {
  Processing: 'Under review',
  'Ready for Release': 'Ready for pickup',
};
const canonicalRequestStatus = (status) => ({
  'Under review': 'Processing',
  'Ready for pickup': 'Ready for Release',
}[status] || status);

router.use((request, response, next) => {
  request.body = sanitizeInput(request.body || {});
  next();
});
router.use('/admin', requireAuth, requireAdmin);
router.use((request, response, next) => {
  if (request.method === 'POST' && !request.path.startsWith('/admin/')) return publicPostLimit(request, response, next);
  return next();
});

async function createNotification(record) {
  return Notification.create(record);
}

async function nextReference(prefix, width = 6) {
  const year = new Date().getFullYear();
  const sequence = await getNextSequence(`${prefix}-${year}`);
  return `${prefix}-${year}-${String(sequence).padStart(width, '0')}`;
}

async function residentReference() {
  const sequence = await getNextSequence('resident');
  return `RES-${String(sequence).padStart(3, '0')}`;
}

async function currentUser(request) {
  if (!request.auth?.sub) return null;
  return Resident.findById(request.auth.sub).select('+password');
}

function ensureText(body, fields) {
  return fields.every((field) => typeof body[field] === 'string' && body[field].trim());
}

class BlobUploadError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function blobToken(access) {
  const token = access === 'private'
    ? process.env.PRIVATE_BLOB_READ_WRITE_TOKEN
    : process.env.REPORT_BLOB_READ_WRITE_TOKEN;
  if (!token) throw new BlobUploadError(503, `${access === 'private' ? 'Private' : 'Report'} Blob storage is not configured.`);
  return token;
}

function safeBlobPathname(pathname, prefix) {
  const filename = typeof pathname === 'string' && pathname.startsWith(prefix)
    ? pathname.slice(prefix.length)
    : '';
  return Boolean(filename && /^[A-Za-z0-9._-]+$/.test(filename) && !filename.includes('..'));
}

async function readBlobBuffer(stream, maxBytes) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of Readable.fromWeb(stream)) {
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) throw new BlobUploadError(400, 'Uploaded image exceeds 5 MB.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, totalBytes);
}

async function validatePrivateIdPath(pathname, prefix) {
  if (!safeBlobPathname(pathname, prefix)) throw new BlobUploadError(400, 'Invalid ID attachment path.');
  const result = await get(pathname, { access: 'private', token: blobToken('private') });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new BlobUploadError(400, 'The uploaded ID attachment could not be found.');
  }
  if (result.blob.size > MAX_UPLOAD_BYTES) throw new BlobUploadError(400, 'Uploaded ID image exceeds 5 MB.');
  const file = {
    buffer: await readBlobBuffer(result.stream, MAX_UPLOAD_BYTES),
    mimetype: result.blob.contentType,
    size: result.blob.size,
  };
  if (!validateIdAttachmentBuffer(file)) throw new BlobUploadError(400, 'Invalid government ID image.');
  let metadata;
  try {
    metadata = await sharp(file.buffer, { failOn: 'error' }).metadata();
  } catch (error) {
    throw new BlobUploadError(400, 'The selected ID file is not a valid image.');
  }
  const expectedFormat = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }[file.mimetype];
  if (metadata.format !== expectedFormat) throw new BlobUploadError(400, 'The selected ID file does not match its image type.');
  return pathname;
}

async function validateReportPhotoPath(pathname) {
  if (!safeBlobPathname(pathname, 'reports/')) throw new BlobUploadError(400, 'Invalid report photo path.');
  const token = blobToken('public');
  const metadata = await head(pathname, { access: 'public', token });
  if (metadata.size > MAX_UPLOAD_BYTES || !allowedImageTypes.includes(metadata.contentType)) {
    throw new BlobUploadError(400, 'Report photos must be JPG, PNG, or WebP images no larger than 5 MB.');
  }
  const result = await get(pathname, { access: 'public', token });
  if (!result || result.statusCode !== 200 || !result.stream) throw new BlobUploadError(400, 'The report photo could not be found.');
  const buffer = await readBlobBuffer(result.stream, MAX_UPLOAD_BYTES);
  let image;
  try {
    image = await sharp(buffer, { failOn: 'error' }).metadata();
  } catch (error) {
    throw new BlobUploadError(400, 'Report photos must be valid images.');
  }
  const expectedFormat = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }[metadata.contentType];
  if (image.format !== expectedFormat) throw new BlobUploadError(400, 'Report photo content does not match its image type.');
  return metadata.url;
}

async function handleBlobClientUpload(request, response, next, { kind, access, isAllowedPath }) {
  if (!['blob.generate-client-token', 'blob.upload-completed'].includes(request.body?.type)) {
    return sendError(response, 400, 'Invalid Blob upload request.');
  }
  try {
    const result = await handleUpload({
      body: request.body,
      request,
      token: blobToken(access),
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (clientPayload !== kind || !isAllowedPath(pathname, request)) {
          throw new BlobUploadError(400, 'Upload is not allowed.');
        }
        return {
          allowedContentTypes: allowedImageTypes,
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
          validUntil: Date.now() + 30 * 60 * 1000,
          tokenPayload: kind,
        };
      },
    });
    return response.json(result);
  } catch (error) {
    if (error instanceof BlobUploadError) return sendError(response, error.status, error.message);
    return next(error);
  }
}

async function removeStoredIdAttachment(idAttachment) {
  if (/^(?:request-ids\/[a-f0-9]{24}|ambulance-ids\/[a-f0-9-]{36})\/[A-Za-z0-9._-]+$/i.test(idAttachment)) {
    await del(idAttachment, { access: 'private', token: blobToken('private') });
    return;
  }
  const safeName = path.basename(idAttachment);
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(safeName)) throw new Error('Refusing to remove an invalid local ID attachment path.');
  const privateDir = path.resolve(process.env.EBC_PRIVATE_UPLOADS_PATH || path.resolve(__dirname, 'private-uploads'));
  await fs.unlink(path.join(privateDir, safeName));
}

function verifiedOnly(request, response, next) {
  currentUser(request).then((user) => {
    if (!user || user.role !== 'resident') return sendError(response, 401, 'Resident account required.');
    if (user.verificationStatus !== 'Verified') {
      return sendError(response, 403, `Your account is ${user.verificationStatus}. Only verified residents may submit this request.`);
    }
    request.resident = user;
    return next();
  }).catch(next);
}

router.post('/uploads/report-photo', (request, response, next) => handleBlobClientUpload(request, response, next, {
  kind: 'report-photo',
  access: 'public',
  isAllowedPath: (pathname) => safeBlobPathname(pathname, 'reports/'),
}));

router.post('/uploads/request-id', (request, response, next) => {
  if (request.body?.type === 'blob.upload-completed') {
    return handleBlobClientUpload(request, response, next, {
      kind: 'request-id',
      access: 'private',
      isAllowedPath: (pathname, uploadRequest) => safeBlobPathname(pathname, `request-ids/${uploadRequest.resident?._id}/`),
    });
  }
  return requireAuth(request, response, () => verifiedOnly(request, response, () => handleBlobClientUpload(request, response, next, {
    kind: 'request-id',
    access: 'private',
    isAllowedPath: (pathname, uploadRequest) => safeBlobPathname(pathname, `request-ids/${uploadRequest.resident?._id}/`),
  })));
});

router.post('/uploads/ambulance-id', (request, response, next) => handleBlobClientUpload(request, response, next, {
  kind: 'ambulance-id',
  access: 'private',
  isAllowedPath: (pathname) => /^ambulance-ids\/[a-f0-9-]{36}\/[A-Za-z0-9._-]+$/i.test(pathname),
}));

router.get('/attachments/:kind/:id', requireAuth, async (request, response, next) => {
  try {
    const kindMap = {
      requests: { Model: DocumentRequest, ownerField: 'resident' },
      bookings: { Model: Booking, ownerField: 'resident' },
      ambulance: { Model: Ambulance, ownerField: 'requester' },
    };
    const entry = kindMap[request.params.kind];
    if (!entry || !validateObjectId(request.params.id)) return sendError(response, 404, 'Attachment not found.');
    const record = await entry.Model.findById(request.params.id).select(`idAttachment ${entry.ownerField}`).lean();
    if (!record || !record.idAttachment) return sendError(response, 404, 'Attachment not found.');
    const owner = record[entry.ownerField];
    const ownerId = typeof owner === 'object' ? owner._id : owner;
    if (request.auth.role !== 'admin' && String(ownerId) !== String(request.auth.sub)) {
      return sendError(response, 403, 'You do not have permission to view this attachment.');
    }
    if (/^(?:request-ids\/[a-f0-9]{24}|ambulance-ids\/[a-f0-9-]{36})\/[A-Za-z0-9._-]+$/i.test(record.idAttachment)) {
      const blob = await get(record.idAttachment, { access: 'private', token: blobToken('private') });
      if (!blob || blob.statusCode !== 200 || !blob.stream || !allowedImageTypes.includes(blob.blob.contentType)) {
        return sendError(response, 404, 'Attachment not found.');
      }
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('Content-Type', blob.blob.contentType);
      response.setHeader('Content-Length', blob.blob.size);
      response.setHeader('Content-Disposition', `inline; filename="${path.basename(record.idAttachment)}"`);
      await pipeline(Readable.fromWeb(blob.stream), response);
      return;
    }
    const safeName = path.basename(record.idAttachment);
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(safeName)) return sendError(response, 404, 'Attachment not found.');
    const filePath = path.resolve(process.env.EBC_PRIVATE_UPLOADS_PATH || path.resolve(__dirname, 'private-uploads'), safeName);
    await fs.access(filePath);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('Content-Disposition', 'inline');
    return response.sendFile(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') return sendError(response, 404, 'Attachment not found.');
    return next(error);
  }
});

function adminRoute(handler) {
  return [requireAuth, requireAdmin, handler];
}

function validateObjectId(id) {
  return mongoose.isValidObjectId(id);
}

class IdAttachmentError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

async function storeIdAttachment(file) {
  if (!validateIdAttachmentBuffer(file)) throw new IdAttachmentError('Invalid government ID. Upload a valid JPG, PNG, or WEBP image.');
  let metadata;
  try {
    metadata = await sharp(file.buffer, { failOn: 'error' }).metadata();
  } catch (error) {
    throw new IdAttachmentError('The selected file is not a valid image.');
  }
  const expectedFormat = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }[file.mimetype];
  if (metadata.format !== expectedFormat) throw new IdAttachmentError('The selected file is not a valid image matching its MIME type.');
  const privateDir = path.resolve(process.env.EBC_PRIVATE_UPLOADS_PATH || path.resolve(__dirname, 'private-uploads'));
  await fs.mkdir(privateDir, { recursive: true });
  const filename = `${crypto.randomUUID()}${file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg'}`;
  await fs.writeFile(path.join(privateDir, filename), file.buffer, { flag: 'wx', mode: 0o600 });
  return filename;
}

function notifyRouteError(error, response, next) {
  if (error?.code === 11000) return sendError(response, 409, 'A record with these unique values already exists.');
  if (error?.name === 'ValidationError' || error?.name === 'CastError') return sendError(response, 400, error.message);
  return next(error);
}

router.post('/auth/register', async (request, response, next) => {
  try {
    const body = request.body;
    const required = ['fullName', 'email', 'password', 'contactNumber', 'address'];
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const validFullName = validateFullName(fullName);
    if (!ensureText(body, required) || body.password.length < 8 || body.password.length > 128
      || !validFullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
      return sendError(response, 400, 'Provide valid name, email, password (8+ characters), contact number, and address.');
    }
    const email = body.email.toLowerCase();
    if (await Resident.exists({ email })) return sendError(response, 409, 'An account with this email already exists.');
    const resident = await Resident.create({
      residentId: await residentReference(),
      fullName,
      email,
      password: await bcrypt.hash(body.password, 12),
      contactNumber: body.contactNumber,
      address: body.address,
      birthDate: body.birthDate,
      sex: body.sex,
      civilStatus: body.civilStatus,
      validIdUrl: body.validIdUrl,
      verificationStatus: 'Pending',
      role: 'resident',
    });
    await createNotification({
      title: 'New resident registration',
      message: `${resident.fullName} registered and is awaiting verification.`,
      type: 'resident',
      link: '/admin/residents',
      relatedModel: 'Resident',
      relatedId: resident._id,
    });
    return sendSuccess(response, 201, { user: safeUser(resident) }, 'Registration submitted for verification.');
  } catch (error) {
    return notifyRouteError(error, response, next);
  }
});

router.post('/auth/login', loginLimit, async (request, response, next) => {
  try {
    const { email, password } = request.body;
    if (!email && typeof request.body.username === 'string') return next();
    if (typeof email !== 'string' || typeof password !== 'string') return sendError(response, 400, 'Email and password are required.');
    const user = await Resident.findOne({ email: email.toLowerCase() }).select('+password');
    const matches = user && await bcrypt.compare(password, user.password);
    if (!matches) return sendError(response, 401, 'Invalid email or password.');
    return sendSuccess(response, 200, { token: signToken(user), user: safeUser(user) }, 'Login successful.');
  } catch (error) {
    return next(error);
  }
});

router.get('/auth/me', requireAuth, async (request, response, next) => {
  try {
    const user = await Resident.findById(request.auth.sub);
    if (!user) return sendError(response, 401, 'User account no longer exists.');
    return sendSuccess(response, 200, { user: safeUser(user) });
  } catch (error) {
    return next(error);
  }
});

router.post('/requests', requireAuth, verifiedOnly, idUpload.single('idAttachment'), async (request, response, next) => {
  let idAttachment = null;
  try {
    const body = request.body || {};
    if (process.env.VERCEL && request.file) return sendError(response, 400, 'Upload ID images directly to Blob before submitting.');
    const allowedKeys = new Set(['documentType', 'purpose', 'applicantDetails', 'documentDetails', 'idAttachmentPath']);
    if (Object.keys(body).some((key) => !allowedKeys.has(key))) return sendError(response, 400, 'Request contains unknown fields.');
    let applicantDetails;
    let documentDetails;
    try {
      applicantDetails = JSON.parse(body.applicantDetails || '{}');
      documentDetails = JSON.parse(body.documentDetails || '{}');
    } catch (error) {
      return sendError(response, 400, 'Applicant and document details must be valid JSON objects.');
    }
    const validationErrors = validateDocumentRequestInput({
      documentType: body.documentType,
      purpose: body.purpose,
      applicantDetails,
      documentDetails,
    });
    if (validationErrors.length) return sendError(response, 400, validationErrors.join(' '));
    applicantDetails = normalizeFieldValues(fieldConfig.baseFields, applicantDetails);
    documentDetails = normalizeFieldValues(fieldConfig.documentFields[body.documentType], documentDetails);
    if (request.file) {
      try {
        idAttachment = await storeIdAttachment(request.file);
      } catch (error) {
        return sendError(response, error.status || 400, error.message);
      }
    }
    if (body.idAttachmentPath !== undefined) {
      if (request.file) return sendError(response, 400, 'Submit the ID attachment only once.');
      try {
        idAttachment = await validatePrivateIdPath(body.idAttachmentPath, `request-ids/${request.resident._id}/`);
      } catch (error) {
        if (error instanceof BlobUploadError) return sendError(response, error.status, error.message);
        return next(error);
      }
    }
    const applicantName = [applicantDetails.firstName, applicantDetails.middleName, applicantDetails.lastName]
      .filter(Boolean).join(' ');
    const completeAddress = applicantDetails.houseStreet;
    const created = await DocumentRequest.create({
      referenceNo: await nextReference('EBC'),
      resident: request.resident._id,
      documentType: body.documentType,
      purpose: body.purpose.trim(),
      idAttachment,
      applicantDetails: {
        ...applicantDetails,
        fullName: applicantName,
        address: completeAddress,
        age: ageAt(applicantDetails.dateOfBirth),
      },
      documentDetails,
      statusHistory: [{ status: 'Pending', changedBy: request.resident._id, note: 'Request submitted.' }],
    });
    try {
      await createNotification({
        title: 'New document request',
        message: `${created.referenceNo} is awaiting review.`,
        type: 'document',
        link: '/admin/requests',
        relatedModel: 'DocumentRequest',
        relatedId: created._id,
      });
    } catch (notificationError) {
      console.error(`Document request ${created.referenceNo} was saved, but its admin notification failed.`, notificationError);
    }
    return sendSuccess(response, 201, { request: created }, 'Document request submitted.');
  } catch (error) {
    if (idAttachment) {
      try {
        await removeStoredIdAttachment(idAttachment);
      } catch (cleanupError) {
        console.error('Unable to remove an unused request ID attachment.', cleanupError);
      }
    }
    return notifyRouteError(error, response, next);
  }
});

router.get('/requests/mine', requireAuth, async (request, response, next) => {
  try {
    const rows = await DocumentRequest.find({ resident: request.auth.sub })
      .populate('statusHistory.changedBy', 'fullName role')
      .sort({ submittedAt: -1, _id: -1 }).lean();
    return sendSuccess(response, 200, { requests: rows });
  } catch (error) { return next(error); }
});

router.get('/tracking/:type/:referenceNo', (request, response, next) => {
  if (request.params.type !== 'requests') return next();
  return requireAuth(request, response, next);
}, async (request, response, next) => {
  try {
    const { type, referenceNo } = request.params;
    if (type === 'requests') {
      if (request.auth.role !== 'resident') return sendError(response, 403, 'Resident account required.');
      const record = await DocumentRequest.findOne({ referenceNo, resident: request.auth.sub })
        .select('referenceNo documentType status submittedAt').lean();
      if (!record) return sendError(response, 404, 'No matching reference was found.');
      return sendSuccess(response, 200, { record });
    }
    if (type === 'reports') {
      const report = await Report.findOne({ referenceNo }).select('referenceNo reportType status submittedAt statusHistory.status statusHistory.changedAt').lean();
      if (!report) return sendError(response, 404, 'No matching reference was found.');
      return sendSuccess(response, 200, { record: report });
    }
    return sendError(response, 404, 'Reference tracking is not available for this record type.');
  } catch (error) { return next(error); }
});

router.post('/bookings', requireAuth, verifiedOnly, async (request, response, next) => {
  try {
    const body = request.body;
    if (!ensureText(body, ['facility', 'date', 'startTime', 'endTime', 'purpose'])) return sendError(response, 400, 'All booking fields are required.');
    const date = new Date(body.date);
    if (Number.isNaN(date.getTime()) || date < new Date(new Date().toDateString())) return sendError(response, 400, 'Booking date cannot be in the past.');
    if (!/^\d{2}:\d{2}$/.test(body.startTime) || !/^\d{2}:\d{2}$/.test(body.endTime) || body.endTime <= body.startTime) {
      return sendError(response, 400, 'Provide a valid booking time range.');
    }
    const created = await Booking.create({ ...body, date, resident: request.resident._id, status: 'Pending' });
    await createNotification({
      title: 'New facility booking',
      message: `${created.facility} booking awaits confirmation.`,
      type: 'booking',
      link: '/admin/bookings',
      relatedModel: 'Booking',
      relatedId: created._id,
    });
    return sendSuccess(response, 201, { booking: created }, 'Booking submitted.');
  } catch (error) { return notifyRouteError(error, response, next); }
});

router.get('/bookings/mine', requireAuth, async (request, response, next) => {
  try {
    const bookings = await Booking.find({ resident: request.auth.sub }).sort({ date: -1 }).lean();
    return sendSuccess(response, 200, { bookings });
  } catch (error) { return next(error); }
});

router.post('/reports', upload.array('photos', 3), async (request, response, next) => {
  const createdFiles = [];
  let recordSaved = false;
  try {
    if (process.env.VERCEL && (request.files || []).length) return sendError(response, 400, 'Upload report photos directly to Blob before submitting.');
    const body = sanitizeInput(request.is('multipart/form-data') ? JSON.parse(request.body.report || '{}') : request.body);
    const validTypes = ['Crime / suspicious activity', 'Damaged road', 'Flooding / clogged drainage', 'Fire / hazard', 'Disturbance', 'Damaged post / streetlight', 'Stray animal', 'Garbage / cleanliness', 'Other'];
    if (!ensureText(body, ['reportType', 'description', 'location']) || !validTypes.includes(body.reportType)) return sendError(response, 400, 'Report type, description, and location are required.');
    let resident = null;
    if (request.get('authorization')) {
      const auth = request.get('authorization');
      try {
        const { verifyToken } = require('./mongo-helpers.cjs');
        const claims = verifyToken(auth.replace(/^Bearer\s+/i, ''));
        if (claims.sub) resident = await Resident.findById(claims.sub).select('_id');
      } catch (_) {
        return sendError(response, 401, 'Invalid or expired authentication token.');
      }
    }
    const photoUrls = [];
    if (body.photoPathnames !== undefined) {
      if (!Array.isArray(body.photoPathnames) || body.photoPathnames.length > 3 || (request.files || []).length) {
        return sendError(response, 400, 'Submit no more than 3 report photos using one upload method.');
      }
      for (const pathname of body.photoPathnames) {
        photoUrls.push(await validateReportPhotoPath(pathname));
      }
    } else {
      for (const file of request.files || []) {
        let metadata;
        try {
          metadata = await sharp(file.buffer, { failOn: 'error' }).metadata();
        } catch (error) {
          return sendError(response, 400, 'Photos must be valid JPG, PNG, or WebP images.');
        }
        if (!metadata.format || !['jpeg', 'png', 'webp'].includes(metadata.format)) return sendError(response, 400, 'Photos must be JPG, PNG, or WebP.');
        const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
        const filename = `${crypto.randomUUID()}.${extension}`;
        const uploadDir = path.resolve(__dirname, '..', 'public', 'uploads');
        await fs.mkdir(uploadDir, { recursive: true });
        await fs.writeFile(path.join(uploadDir, filename), file.buffer, { flag: 'wx' });
        createdFiles.push(path.join(uploadDir, filename));
        photoUrls.push(`/uploads/${filename}`);
      }
    }
    const isAnonymous = body.isAnonymous !== false;
    const created = await Report.create({
      referenceNo: await nextReference('RPT'),
      reportType: body.reportType,
      description: body.description,
      location: body.location,
      priority: ['Low', 'Medium', 'High'].includes(body.priority) ? body.priority : 'Low',
      isAnonymous,
      resident: isAnonymous ? null : resident?._id || null,
      photos: photoUrls,
      statusHistory: [{ status: 'Submitted', changedBy: resident?._id || null, note: 'Report submitted.' }],
    });
    recordSaved = true;
    await createNotification({
      title: 'New community report',
      message: `${created.referenceNo} was submitted.`,
      type: 'report',
      link: '/admin/reports',
      relatedModel: 'Report',
      relatedId: created._id,
    });
    return sendSuccess(response, 201, { report: created }, 'Report submitted.');
  } catch (error) {
    if (!recordSaved) {
      await Promise.all(createdFiles.map((file) => fs.unlink(file).catch((cleanupError) => {
        if (cleanupError.code !== 'ENOENT') console.error('Unable to remove an unused report photo.', cleanupError);
      })));
    }
    if (error instanceof SyntaxError) return sendError(response, 400, 'Invalid report payload.');
    if (error instanceof BlobUploadError) return sendError(response, error.status, error.message);
    if (error instanceof multer.MulterError) return sendError(response, 400, error.code === 'LIMIT_FILE_SIZE' ? 'Photo exceeds 5 MB.' : 'Maximum of 3 photos allowed.');
    return notifyRouteError(error, response, next);
  }
});

router.post('/ambulance', idUpload.single('idAttachment'), async (request, response, next) => {
  let idAttachment = null;
  let recordSaved = false;
  try {
    const body = request.body;
    if (!ensureText(body, ['patientName', 'contactNumber', 'location', 'emergencyType'])) return sendError(response, 400, 'Patient name, contact number, location, and emergency type are required.');
    if (process.env.VERCEL && request.file) return sendError(response, 400, 'Upload ID images directly to Blob before submitting.');
    const allowed = ['accident_injury', 'difficulty_breathing', 'elderly_pwd', 'fever_illness', 'pregnancy', 'other'];
    if (!allowed.includes(body.emergencyType)) return sendError(response, 400, 'Invalid emergency type.');
    let requester = null;
    const authorization = request.get('authorization') || '';
    if (authorization) {
      try {
        const { verifyToken } = require('./mongo-helpers.cjs');
        const claims = verifyToken(authorization.replace(/^Bearer\s+/i, ''));
        requester = claims.sub;
      } catch (_) {
        return sendError(response, 401, 'Invalid or expired authentication token.');
      }
    }
    if (request.file && body.idAttachmentPath !== undefined) return sendError(response, 400, 'Submit the ID attachment only once.');
    if (request.file) {
      try {
        idAttachment = await storeIdAttachment(request.file);
      } catch (error) {
        return sendError(response, error.status || 400, error.message);
      }
    } else if (typeof body.idAttachmentPath === 'string') {
      const match = body.idAttachmentPath.match(/^ambulance-ids\/([a-f0-9-]{36})\//i);
      if (!match) return sendError(response, 400, 'Invalid ID attachment path.');
      try {
        idAttachment = await validatePrivateIdPath(body.idAttachmentPath, `ambulance-ids/${match[1]}/`);
      } catch (error) {
        if (error instanceof BlobUploadError) return sendError(response, error.status, error.message);
        return next(error);
      }
    } else {
      return sendError(response, 400, 'A valid government-issued ID is required.');
    }
    const created = await Ambulance.create({
      requester,
      requesterName: body.requesterName,
      patientName: body.patientName,
      contactNumber: body.contactNumber,
      location: body.location,
      emergencyType: body.emergencyType,
      description: body.description,
      idAttachment,
    });
    recordSaved = true;
    await createNotification({
      title: 'Emergency ambulance request',
      message: `New ambulance request at ${created.location}.`,
      type: 'ambulance',
      priority: 'high',
      link: '/admin/ambulance',
      relatedModel: 'Ambulance',
      relatedId: created._id,
    });
    return sendSuccess(response, 201, { ambulance: created }, 'Emergency request received.');
  } catch (error) {
    if (idAttachment && !recordSaved) {
      try {
        await removeStoredIdAttachment(idAttachment);
      } catch (cleanupError) {
        console.error('Unable to remove an unused ambulance ID attachment.', cleanupError);
      }
    }
    return notifyRouteError(error, response, next);
  }
});

router.get('/admin/stats', ...adminRoute(async (request, response, next) => {
  try {
    const [pendingRequests, openReports, activeAmbulance, pendingBookings, pendingResidents] = await Promise.all([
      DocumentRequest.countDocuments({ status: { $in: ['Pending', 'Processing', 'Under review'] } }),
      Report.countDocuments({ status: { $in: ['Submitted', 'Under review', 'Responding'] } }),
      Ambulance.countDocuments({ status: { $in: ['Pending', 'Dispatched'] } }),
      Booking.countDocuments({ status: 'Pending' }),
      Resident.countDocuments({ role: 'resident', verificationStatus: 'Pending' }),
    ]);
    return sendSuccess(response, 200, { pendingRequests, openReports, activeAmbulance, pendingBookings, pendingResidents });
  } catch (error) { return next(error); }
}));

router.get('/admin/search', ...adminRoute(async (request, response, next) => {
  try {
    const q = String(request.query.q || '').trim().slice(0, 120);
    if (!q) return sendSuccess(response, 200, { results: [] });
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(escaped, 'i');
    const residents = await Resident.find({ fullName: match }).select('fullName residentId email contactNumber').limit(10).lean();
    const residentIds = residents.map((resident) => resident._id);
    const [requests, reports, bookings, ambulance] = await Promise.all([
      DocumentRequest.find({ $or: [{ referenceNo: match }, { resident: { $in: residentIds } }] }).limit(10).populate('resident', 'fullName residentId').lean(),
      Report.find({ $or: [{ referenceNo: match }, { resident: { $in: residentIds } }] }).limit(10).populate('resident', 'fullName residentId').lean(),
      Booking.find({ resident: { $in: residentIds } }).limit(10).populate('resident', 'fullName residentId').lean(),
      Ambulance.find({ $or: [{ requester: { $in: residentIds } }, { requesterName: match }] }).limit(10).populate('requester', 'fullName residentId').lean(),
    ]);
    const results = [
      ...requests.map((record) => ({ ...record, recordType: 'documentRequest' })),
      ...reports.map((record) => ({ ...record, resident: record.isAnonymous ? null : record.resident, recordType: 'report' })),
      ...bookings.map((record) => ({ ...record, recordType: 'booking' })),
      ...ambulance.map((record) => ({ ...record, recordType: 'ambulance' })),
      ...residents.map((record) => ({ ...record, recordType: 'resident' })),
    ];
    return sendSuccess(response, 200, { results });
  } catch (error) { return next(error); }
}));

router.get('/admin/notifications', ...adminRoute(async (request, response, next) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find().sort({ createdAt: -1 }).limit(100).lean(),
      Notification.countDocuments({ isRead: false }),
    ]);
    return sendSuccess(response, 200, { notifications, unreadCount });
  } catch (error) { return next(error); }
}));

router.patch('/admin/notifications/:id/read', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid notification ID.');
    const notification = await Notification.findByIdAndUpdate(request.params.id, { isRead: true, readAt: new Date() }, { new: true });
    if (!notification) return sendError(response, 404, 'Notification not found.');
    return sendSuccess(response, 200, { notification, unreadCount: await Notification.countDocuments({ isRead: false }) });
  } catch (error) { return next(error); }
}));

router.get('/admin/residents', ...adminRoute(async (request, response, next) => {
  try {
    const q = String(request.query.q || '').trim().slice(0, 120);
    const filter = { role: 'resident' };
    if (q) {
      const match = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ fullName: match }, { address: match }, { contactNumber: match }, { email: match }];
    }
    const residents = await Resident.find(filter).select('-password').sort({ registeredAt: -1 }).lean();
    const records = await Promise.all(residents.map(async (resident) => ({
      ...resident,
      requestCount: await DocumentRequest.countDocuments({ resident: resident._id }),
    })));
    return sendSuccess(response, 200, { residents: records });
  } catch (error) { return next(error); }
}));

router.patch('/admin/residents/:id/verify', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid resident ID.');
    const status = request.body.status;
    if (!['Verified', 'Rejected'].includes(status)) return sendError(response, 400, 'Status must be Verified or Rejected.');
    const resident = await Resident.findOneAndUpdate(
      { _id: request.params.id, role: 'resident' },
      { verificationStatus: status, verifiedBy: request.auth.sub },
      { new: true, runValidators: true },
    );
    if (!resident) return sendError(response, 404, 'Resident not found.');
    return sendSuccess(response, 200, { resident: safeUser(resident) });
  } catch (error) { return next(error); }
}));

router.get('/admin/residents/:id/history', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid resident ID.');
    const resident = await Resident.findOne({ _id: request.params.id, role: 'resident' }).select('fullName residentId').lean();
    if (!resident) return sendError(response, 404, 'Resident not found.');
    const [requests, bookings, ambulance, reports] = await Promise.all([
      DocumentRequest.find({ resident: resident._id }).lean(),
      Booking.find({ resident: resident._id }).lean(),
      Ambulance.find({ requester: resident._id }).lean(),
      Report.find({ resident: resident._id }).lean(),
    ]);
    return sendSuccess(response, 200, { resident, requests, bookings, ambulance, reports });
  } catch (error) { return next(error); }
}));

router.get('/admin/ambulance', ...adminRoute(async (request, response, next) => {
  try {
    const [ambulance, activeCount] = await Promise.all([
      Ambulance.find().sort({ timeReceived: -1 }).populate('requester', 'fullName residentId').lean(),
      Ambulance.countDocuments({ status: { $in: ['Pending', 'Dispatched'] } }),
    ]);
    return sendSuccess(response, 200, { ambulance, activeCount });
  } catch (error) { return next(error); }
}));

router.patch('/admin/ambulance/:id', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid ambulance request ID.');
    const { status } = request.body;
    if (!statuses.ambulance.includes(status)) return sendError(response, 400, 'Invalid ambulance status.');
    const update = { status };
    if (status === 'Dispatched') {
      update.timeDispatched = new Date();
      update.dispatchedBy = request.auth.sub;
    }
    if (status === 'Completed') update.timeCompleted = new Date();
    const record = await Ambulance.findByIdAndUpdate(request.params.id, update, { new: true, runValidators: true });
    if (!record) return sendError(response, 404, 'Ambulance request not found.');
    return sendSuccess(response, 200, { ambulance: record });
  } catch (error) { return next(error); }
}));

router.get('/admin/reports', ...adminRoute(async (request, response, next) => {
  try {
    const filter = {};
    for (const key of ['reportType', 'priority', 'status']) if (request.query[key]) filter[key] = request.query[key];
    if (request.query.photos === 'with') filter['photos.0'] = { $exists: true };
    if (request.query.photos === 'without') filter.photos = { $size: 0 };
    const reports = (await Report.find(filter).populate('resident', 'fullName residentId').sort({ submittedAt: -1 }).lean())
      .map((report) => ({ ...report, resident: report.isAnonymous ? null : report.resident }));
    return sendSuccess(response, 200, { reports });
  } catch (error) { return next(error); }
}));

router.get('/admin/reports/:id', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid report ID.');
    const report = await Report.findById(request.params.id).populate('resident', 'fullName residentId').lean();
    if (!report) return sendError(response, 404, 'Report not found.');
    if (report.isAnonymous) report.resident = null;
    return sendSuccess(response, 200, { report });
  } catch (error) { return next(error); }
}));

router.post('/admin/reports/:id/open', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid report ID.');
    const initialStatuses = ['Submitted', 'Pending', 'New'];
    const report = await Report.findOneAndUpdate(
      { _id: request.params.id, status: { $in: initialStatuses } },
      { $set: { status: 'Under review' }, $push: { statusHistory: {
        status: 'Under review',
        changedBy: request.auth.sub,
        note: 'Report opened by staff',
        changedAt: new Date(),
      } } },
      { new: true, runValidators: true },
    ).populate('resident', 'fullName residentId');
    if (!report) {
      const existing = await Report.findById(request.params.id).populate('resident', 'fullName residentId');
      if (!existing) return sendError(response, 404, 'Report not found.');
      if (existing.isAnonymous) existing.resident = null;
      return sendSuccess(response, 200, { report: existing, transitioned: false });
    }
    if (!report.isAnonymous && report.resident) {
      const notificationKey = `under-review:${report._id}`;
      const existingNotification = await Notification.findOne({ recipientResident: report.resident._id, title: notificationKey }).lean();
      if (!existingNotification) {
        await Notification.create({
          title: notificationKey,
          message: `Your report ${report.referenceNo} is now Under Review.`,
          type: 'report',
          link: `/track-request?report=${encodeURIComponent(report.referenceNo)}`,
          relatedModel: 'Report',
          relatedId: report._id,
          recipientResident: report.resident._id,
        });
      }
    }
    if (report.isAnonymous) report.resident = null;
    return sendSuccess(response, 200, { report, transitioned: true });
  } catch (error) { return next(error); }
}));

router.patch('/admin/reports/:id', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid report ID.');
    const { status } = request.body;
    if (!statuses.reports.includes(status)) return sendError(response, 400, 'Invalid report status.');
    const report = await Report.findById(request.params.id);
    if (!report) return sendError(response, 404, 'Report not found.');
    report.status = status;
    report.statusHistory.push({ status, changedBy: request.auth.sub });
    await report.save();
    return sendSuccess(response, 200, { report });
  } catch (error) { return next(error); }
}));

router.get('/admin/bookings', ...adminRoute(async (request, response, next) => {
  try {
    const filter = {};
    if (request.query.status && request.query.status !== 'All') {
      if (!['Pending', 'Confirmed', 'Rejected', 'Cancelled'].includes(request.query.status)) return sendError(response, 400, 'Invalid booking status.');
      filter.status = request.query.status;
    }
    if (request.query.month) {
      if (!/^\d{4}-\d{2}$/.test(request.query.month)) return sendError(response, 400, 'Month must use YYYY-MM format.');
      const start = new Date(`${request.query.month}-01T00:00:00.000Z`);
      const end = new Date(start);
      end.setUTCMonth(end.getUTCMonth() + 1);
      filter.date = { $gte: start, $lt: end };
    }
    const bookings = await Booking.find(filter).populate('resident', 'fullName residentId').sort({ date: 1, startTime: 1 }).lean();
    return sendSuccess(response, 200, { bookings });
  } catch (error) { return next(error); }
}));

async function changeBookingStatus(request, response, status, next) {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid booking ID.');
    const booking = await Booking.findById(request.params.id);
    if (!booking) return sendError(response, 404, 'Booking not found.');
    if (booking.status !== 'Pending') return sendError(response, 409, 'Only pending bookings can be reviewed.');
    booking.status = status;
    if (status === 'Confirmed') booking.confirmedBy = request.auth.sub;
    await booking.save();
    return sendSuccess(response, 200, { booking });
  } catch (error) {
    if (error?.code === 11000) return sendError(response, 409, 'Bookings for the same facility, date and time cannot be confirmed twice.');
    return next(error);
  }
}
router.patch('/admin/bookings/:id/confirm', ...adminRoute((request, response, next) => changeBookingStatus(request, response, 'Confirmed', next)));
router.patch('/admin/bookings/:id/reject', ...adminRoute((request, response, next) => changeBookingStatus(request, response, 'Rejected', next)));

const requestFilters = async (query) => {
  const filter = {};
  if (query.status && query.status !== 'All') {
    const legacyStatus = legacyRequestStatuses[query.status];
    filter.status = legacyStatus ? { $in: [query.status, legacyStatus] } : query.status;
  }
  if (query.documentType) filter.documentType = query.documentType;
  if (query.from || query.to) {
    filter.submittedAt = {};
    if (query.from) filter.submittedAt.$gte = new Date(`${query.from}T00:00:00.000Z`);
    if (query.to) filter.submittedAt.$lte = new Date(`${query.to}T23:59:59.999Z`);
  }
  if (query.q) {
    const pattern = new RegExp(String(query.q).slice(0, 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const residentIds = await Resident.find({ fullName: pattern }).distinct('_id');
    filter.$or = [{ referenceNo: pattern }, { resident: { $in: residentIds } }];
  }
  return filter;
};

router.get('/admin/settings/document-templates', ...adminRoute(async (request, response, next) => {
  try {
    const [settings, templates] = await Promise.all([
      BarangaySettings.findOne({ key: 'barangay' }).lean(),
      DocumentTemplate.find().sort({ documentType: 1 }).lean(),
    ]);
    return sendSuccess(response, 200, { settings, templates });
  } catch (error) { return next(error); }
}));

router.patch('/admin/settings/document-templates/settings', ...adminRoute(async (request, response, next) => {
  try {
    const allowed = ['barangayName', 'city', 'province', 'logoUrl', 'punongBarangayName', 'secretaryName', 'authorizedSignatoryName', 'authorizedSignatoryPosition', 'certificateStatuses'];
    if (Object.keys(request.body).some((key) => !allowed.includes(key))) return sendError(response, 400, 'Unknown settings field.');
    for (const key of allowed.filter((field) => field !== 'certificateStatuses')) {
      if (request.body[key] !== undefined && (typeof request.body[key] !== 'string' || request.body[key].length > 500)) {
        return sendError(response, 400, `Invalid ${key}.`);
      }
    }
    if (request.body.logoUrl && !(/^https:\/\/[^/]+/i.test(request.body.logoUrl) || (request.body.logoUrl.startsWith('/') && !request.body.logoUrl.startsWith('//')))) {
      return sendError(response, 400, 'Logo URL must be an HTTPS or site-relative URL.');
    }
    if (request.body.certificateStatuses !== undefined
      && (!Array.isArray(request.body.certificateStatuses) || request.body.certificateStatuses.some((status) => !['Ready for Release', 'Ready for pickup', 'Released'].includes(status)))) {
      return sendError(response, 400, 'Invalid certificate print statuses.');
    }
    const settings = await BarangaySettings.findOneAndUpdate(
      { key: 'barangay' },
      { $set: request.body, $setOnInsert: { key: 'barangay' } },
      { new: true, upsert: true, runValidators: true },
    );
    return sendSuccess(response, 200, { settings });
  } catch (error) { return notifyRouteError(error, response, next); }
}));

router.put('/admin/settings/document-templates/:documentType', ...adminRoute(async (request, response, next) => {
  try {
    const documentType = decodeURIComponent(request.params.documentType);
    const { templateText } = request.body;
    if (typeof templateText !== 'string' || !templateText.trim() || templateText.length > 30000) {
      return sendError(response, 400, 'Template text must be between 1 and 30000 characters.');
    }
    const fieldConfig = require('../src/shared/document-request-fields.json');
    if (!Object.prototype.hasOwnProperty.call(fieldConfig.documentFields, documentType)) return sendError(response, 404, 'Document type template not found.');
    if (documentType === 'Barangay Clearance') return sendError(response, 409, 'Barangay Clearance uses a standardized certificate layout.');
    const template = await DocumentTemplate.findOneAndUpdate(
      { documentType },
      { $set: { templateText }, $setOnInsert: { documentType } },
      { new: true, upsert: true, runValidators: true },
    );
    return sendSuccess(response, 200, { template });
  } catch (error) { return notifyRouteError(error, response, next); }
}));

router.get('/admin/requests/export', ...adminRoute(async (request, response, next) => {
  try {
    const filter = await requestFilters(request.query);
    const rows = await DocumentRequest.find(filter).populate('resident', 'fullName residentId').sort({ submittedAt: -1, _id: -1 }).lean();
    const quote = (value) => {
      const text = String(value ?? '');
      const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = [
      ['Reference', 'Resident', 'Document type', 'Purpose', 'Status', 'Submitted at'].map(quote).join(','),
      ...rows.map((row) => [row.referenceNo, row.resident?.fullName, row.documentType, row.purpose, row.status, row.submittedAt].map(quote).join(',')),
    ].join('\r\n');
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="document-requests.csv"');
    return response.send(csv);
  } catch (error) { return next(error); }
}));

router.get('/admin/requests', ...adminRoute(async (request, response, next) => {
  try {
    const filter = await requestFilters(request.query);
    const page = Math.max(1, Number.parseInt(request.query.page, 10) || 1);
    const total = await DocumentRequest.countDocuments(filter);
    const records = await DocumentRequest.find(filter).populate('resident', 'fullName residentId').sort({ submittedAt: -1, _id: -1 })
      .skip((page - 1) * 8).limit(8).lean();
    const requests = records.map((record) => ({
      ...record,
      waitingDays: ['Pending', 'Processing', 'Under review'].includes(record.status)
        ? Math.max(0, Math.floor((Date.now() - new Date(record.submittedAt).getTime()) / 86400000))
        : 0,
    }));
    return sendSuccess(response, 200, { requests, total, page, totalPages: Math.ceil(total / 8) });
  } catch (error) { return next(error); }
}));

router.get('/admin/requests/:id', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid request ID.');
    const record = await DocumentRequest.findById(request.params.id)
      .populate('resident', 'fullName residentId address contactNumber email')
      .populate('idVerifiedBy', 'fullName')
      .populate('statusHistory.changedBy', 'fullName')
      .lean();
    if (!record) return sendError(response, 404, 'Request not found.');
    const [printedCount, latestPrint] = await Promise.all([
      PrintAudit.countDocuments({ documentRequest: record._id }),
      PrintAudit.findOne({ documentRequest: record._id }).sort({ printedAt: -1 }).populate('printedBy', 'fullName').lean(),
    ]);
    return sendSuccess(response, 200, { request: { ...record, printedCount, latestPrint } });
  } catch (error) { return next(error); }
}));

router.get('/admin/requests/:id/print', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid request ID.');
    const mode = request.query.mode === 'certificate' ? 'certificate' : 'summary';
    const record = await DocumentRequest.findById(request.params.id)
      .populate('resident', 'fullName residentId address contactNumber email')
      .populate('statusHistory.changedBy', 'fullName')
      .lean();
    if (!record) return sendError(response, 404, 'Request not found.');
    const settings = await BarangaySettings.findOne({ key: 'barangay' }).lean();
    const configuredStatuses = settings?.certificateStatuses?.length
      ? settings.certificateStatuses
      : String(process.env.EBC_CERTIFICATE_PRINT_STATUSES || 'Ready for Release,Released').split(',').map((value) => value.trim()).filter(Boolean);
    if (mode === 'certificate' && !configuredStatuses.map(canonicalRequestStatus).includes(canonicalRequestStatus(record.status))) {
      return sendError(response, 409, 'Certificates can only be printed when the request is Ready for Release or Released.');
    }
    if (mode === 'certificate' && !certificateHasRequiredDetails(record)) {
      return sendError(response, 409, 'A full name, address, and purpose are required before printing a certificate.');
    }
    const staff = await Resident.findById(request.auth.sub).select('fullName role').lean();
    await PrintAudit.create({
      documentRequest: record._id,
      referenceNo: record.referenceNo,
      documentType: record.documentType,
      mode,
      printedBy: request.auth.sub,
    });
    const printHistory = await PrintAudit.find({ documentRequest: record._id })
      .sort({ printedAt: 1 })
      .populate('printedBy', 'fullName')
      .lean();
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    return response.send(printDocumentHtml({
      mode,
      request: record,
      staff: { name: staff?.fullName || 'Staff' },
      settings: settings || {},
      printHistory,
    }));
  } catch (error) { return next(error); }
}));

router.patch('/admin/requests/:id/payment', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid request ID.');
    const { fee, orNumber } = request.body;
    if (fee !== null && fee !== undefined && (typeof fee !== 'number' || !Number.isFinite(fee) || fee < 0 || fee > 1000000)) {
      return sendError(response, 400, 'Fee must be a non-negative amount.');
    }
    if (orNumber !== undefined && (typeof orNumber !== 'string' || orNumber.length > 80)) return sendError(response, 400, 'OR number is too long.');
    const record = await DocumentRequest.findByIdAndUpdate(
      request.params.id,
      { $set: { fee: fee ?? null, orNumber: typeof orNumber === 'string' ? orNumber.trim() : '' } },
      { new: true, runValidators: true },
    );
    if (!record) return sendError(response, 404, 'Request not found.');
    return sendSuccess(response, 200, { request: record });
  } catch (error) { return notifyRouteError(error, response, next); }
}));

router.patch('/admin/requests/:id/release', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid request ID.');
    const record = await DocumentRequest.findById(request.params.id);
    if (!record) return sendError(response, 404, 'Request not found.');
    if (!['Ready for Release', 'Ready for pickup'].includes(record.status)) return sendError(response, 409, 'Only requests ready for release can be released.');
    if (request.body.idVerificationConfirmed !== true) {
      return sendError(response, 400, 'Confirm that the resident ID has been verified before releasing this document.');
    }
    record.status = 'Released';
    record.releasedAt = new Date();
    record.releasedBy = request.auth.sub;
    record.idVerifiedAt = record.releasedAt;
    record.idVerifiedBy = request.auth.sub;
    record.statusHistory.push({ status: 'Released', changedBy: request.auth.sub, note: request.body.note || 'Document released.' });
    await record.save();
    return sendSuccess(response, 200, { request: record });
  } catch (error) { return next(error); }
}));

router.patch('/admin/requests/:id', ...adminRoute(async (request, response, next) => {
  try {
    if (!validateObjectId(request.params.id)) return sendError(response, 400, 'Invalid request ID.');
    const record = await DocumentRequest.findById(request.params.id);
    if (!record) return sendError(response, 404, 'Request not found.');
    const { status, note, rejectionReason } = request.body;
    if (!statuses.requests.includes(status)) return sendError(response, 400, 'Invalid request status.');
    if (record.status === 'Released') return sendError(response, 409, 'Released requests cannot be changed.');
    if (status === 'Released') return sendError(response, 409, 'Use the release endpoint after the request is ready for release.');
    const nextByStatus = {
      Pending: ['Processing', 'Rejected'],
      Processing: ['Ready for Release', 'Rejected'],
      'Under review': ['Ready for Release', 'Rejected'],
      'Ready for pickup': ['Rejected'],
      'Ready for Release': ['Rejected'],
      Rejected: [],
    };
    if (!nextByStatus[record.status]?.includes(status)) return sendError(response, 409, `Cannot change request from ${record.status} to ${status}.`);
    if (status === 'Rejected' && !(typeof rejectionReason === 'string' && rejectionReason.trim())) return sendError(response, 400, 'A rejection reason is required.');
    record.status = status;
    if (status === 'Rejected') record.rejectionReason = rejectionReason.trim().slice(0, 2000);
    record.statusHistory.push({ status, changedBy: request.auth.sub, note: typeof note === 'string' ? note.slice(0, 2000) : status === 'Rejected' ? record.rejectionReason : '' });
    await record.save();
    return sendSuccess(response, 200, { request: record });
  } catch (error) { return next(error); }
}));

router.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof multer.MulterError) return sendError(response, 400, error.code === 'LIMIT_FILE_SIZE' ? 'Photo exceeds 5 MB.' : 'Maximum of 3 photos allowed.');
  if (error instanceof SyntaxError) return sendError(response, 400, 'Invalid JSON payload.');
  if (error?.code === 11000) return sendError(response, 409, 'A record with these unique values already exists.');
  if (error?.name === 'ValidationError' || error?.name === 'CastError') return sendError(response, 400, error.message);
  console.error('Mongo API request failed.', error);
  return sendError(response, 500, 'Internal server error.');
});

module.exports = router;
