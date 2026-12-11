import { upload } from '@vercel/blob/client';

export const useRemoteUploads = process.env.NODE_ENV === 'production';

function safeFilename(file) {
  const filename = String(file.name || 'upload').split(/[\\/]/).pop();
  return filename.replace(/[^A-Za-z0-9._-]/g, '_').slice(-100) || 'upload';
}

export function uploadReportPhoto(file) {
  return upload(`reports/${safeFilename(file)}`, file, {
    access: 'public',
    handleUploadUrl: '/api/uploads/report-photo',
    clientPayload: 'report-photo',
  });
}

export function uploadPrivateId(file, { kind, residentId } = {}) {
  if (kind === 'request-id' && !/^[a-f0-9]{24}$/i.test(String(residentId || ''))) {
    throw new Error('A verified resident account is required to upload this ID.');
  }
  if (!['request-id', 'ambulance-id'].includes(kind)) {
    throw new Error('Unsupported private ID upload type.');
  }
  const filename = safeFilename(file);
  const pathname = kind === 'request-id'
    ? `request-ids/${residentId}/${filename}`
    : `ambulance-ids/${crypto.randomUUID()}/${filename}`;
  const token = kind === 'request-id' ? window.localStorage.getItem('ebc-resident-token') : '';

  return upload(pathname, file, {
    access: 'private',
    handleUploadUrl: `/api/uploads/${kind}`,
    clientPayload: kind,
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
}
