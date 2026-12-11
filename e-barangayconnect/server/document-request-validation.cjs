const fieldConfig = require('../src/shared/document-request-fields.json');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^(?:09\d{9}|\+639\d{9})$/;
const retiredFields = new Set(['suffix', 'yearsOfResidency', 'purok', 'placeOfBirth', 'cedulaNumber']);

function isPlainRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateFieldValues(fields, values, labelPrefix = '') {
  const errors = [];
  if (!isPlainRecord(values)) return [`${labelPrefix} must be an object.`];
  const allowed = new Set(fields.map((field) => field.key));
  for (const key of Object.keys(values)) {
    if (!allowed.has(key) && !retiredFields.has(key)) errors.push(`Unknown ${labelPrefix.toLowerCase()} field: ${key}.`);
  }
  for (const field of fields) {
    const raw = values[field.key];
    const value = typeof raw === 'string' ? raw.trim() : raw;
    if (field.required && (value === undefined || value === null || value === '')) {
      errors.push(`${field.label} is required.`);
      continue;
    }
    if (value === undefined || value === null || value === '') continue;
    if (!['string', 'number'].includes(typeof value)) {
      errors.push(`${field.label} has an invalid value.`);
      continue;
    }
    if (field.type === 'number') {
      const number = Number(value);
      if (!Number.isInteger(number) || number < field.min || number > field.max) {
        errors.push(`${field.label} must be a whole number between ${field.min} and ${field.max}.`);
      }
    } else if (field.type === 'select' && !field.options.includes(String(value))) {
      errors.push(`Select a valid ${field.label.toLowerCase()}.`);
    } else if (field.type === 'date') {
      const date = String(value);
      const parsed = new Date(`${date}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
        errors.push(`${field.label} must be a valid date.`);
      } else if (date > new Date().toISOString().slice(0, 10)) {
        errors.push(`${field.label} cannot be in the future.`);
      }
    } else if (field.maxLength && String(value).length > field.maxLength) {
      errors.push(`${field.label} is too long.`);
    }
  }
  return errors;
}

function normalizeFieldValues(fields, values) {
  return Object.fromEntries(fields.map((field) => {
    const raw = values[field.key];
    if (field.type === 'number' && raw !== undefined && raw !== null && raw !== '') return [field.key, Number(raw)];
    if (typeof raw === 'string') {
      const value = raw.trim();
      return [field.key, field.key === 'email' ? value.toLowerCase() : value];
    }
    return [field.key, raw];
  }));
}

function validateDocumentRequestInput({ documentType, applicantDetails, documentDetails, purpose }) {
  const errors = [];
  if (!Object.hasOwn(fieldConfig.documentFields, documentType)) {
    errors.push('Select a valid document type.');
    return errors;
  }
  errors.push(...validateFieldValues(fieldConfig.baseFields, applicantDetails, 'Applicant details'));
  errors.push(...validateFieldValues(fieldConfig.documentFields[documentType], documentDetails, 'Document details'));
  if (applicantDetails && typeof applicantDetails === 'object') {
    if (emailPattern.test(String(applicantDetails.firstName || '').trim())) errors.push('First Name must be a name, not an email address.');
    if (applicantDetails.email && !emailPattern.test(String(applicantDetails.email).trim())) errors.push('Enter a valid email address.');
    if (applicantDetails.contactNumber && !phonePattern.test(String(applicantDetails.contactNumber).trim())) {
      errors.push('Enter a Philippine mobile number (09XXXXXXXXX or +639XXXXXXXXX).');
    }
    if (applicantDetails.dateOfBirth) {
      const date = String(applicantDetails.dateOfBirth);
      if (date > new Date().toISOString().slice(0, 10)) errors.push('Date of birth cannot be in the future.');
      const parsed = new Date(`${date}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) errors.push('Date of birth must be valid.');
    }
  }
  if (typeof purpose !== 'string' || !purpose.trim() || purpose.trim().length > 1000) {
    errors.push('Purpose / Reason is required and must be 1000 characters or fewer.');
  }
  return errors;
}

module.exports = { fieldConfig, normalizeFieldValues, validateDocumentRequestInput };
