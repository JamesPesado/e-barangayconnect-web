const test = require('node:test');
const assert = require('node:assert/strict');
const { fieldConfig, normalizeFieldValues, validateDocumentRequestInput } = require('./document-request-validation.cjs');
const { validateIdAttachmentBuffer } = require('./request-upload-validation.cjs');
const { safeUser } = require('./mongo-helpers.cjs');

const applicantDetails = {
  firstName: ' Juan ',
  middleName: '',
  lastName: 'Dela Cruz',
  dateOfBirth: '1990-01-15',
  sex: 'Male',
  civilStatus: 'Single',
  citizenship: 'Filipino',
  houseStreet: '12 Sample Street',
  contactNumber: '09171234567',
  email: 'JUAN@example.test',
};
const idAttachment = {
  mimetype: 'image/jpeg',
  size: 4,
  buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
};

const documentDetails = {
  'Barangay Clearance': {},
  'Certificate of Residency': {
    residencyStartDate: '2010-01-01',
    householdHeadName: 'Maria Dela Cruz',
    householdRelationship: 'Mother',
  },
  'Indigency Certificate': {
    monthlyHouseholdIncome: 'Below PHP 5,000',
    householdMembers: '4',
    assistanceReason: 'Medical',
  },
  'Business Clearance': {
    businessName: 'Sample Store',
    businessType: 'Retail',
    businessAddress: '13 Sample Street',
    businessOwner: 'Juan Dela Cruz',
  },
  'Solo Parent Certificate': {},
  'Good Moral Certificate': {},
};

test('validates all configured document request types', () => {
  for (const documentType of Object.keys(fieldConfig.documentFields)) {
    assert.deepEqual(validateDocumentRequestInput({
      documentType,
      applicantDetails,
      documentDetails: documentDetails[documentType],
      purpose: 'Employment requirement',
      idAttachment,
    }), [], documentType);
  }
});

test('accepts a document request without an ID attachment', () => {
  assert.deepEqual(validateDocumentRequestInput({
    documentType: 'Barangay Clearance',
    applicantDetails,
    documentDetails: {},
    purpose: 'Employment requirement',
  }), []);
});

test('rejects unknown fields, invalid contact and impossible or future dates', () => {
  const invalidApplicant = {
    ...applicantDetails,
    contactNumber: '0917-123-4567',
    dateOfBirth: '2024-02-31',
    unexpected: 'untrusted',
  };
  const errors = validateDocumentRequestInput({
    documentType: 'Barangay Clearance',
    applicantDetails: invalidApplicant,
    documentDetails: {},
    purpose: 'Employment',
    idAttachment,
  });
  assert.ok(errors.some((error) => error.includes('Unknown applicant details field')));
  assert.ok(errors.some((error) => error.includes('Philippine mobile number')));
  assert.ok(errors.some((error) => error.includes('Date of birth must be valid')));
});

test('normalizes known values and rejects invalid image signatures', () => {
  const normalized = normalizeFieldValues(fieldConfig.baseFields, applicantDetails);
  assert.equal(normalized.firstName, 'Juan');
  assert.equal(normalized.email, 'juan@example.test');
  assert.equal(Object.hasOwn(normalized, 'yearsOfResidency'), false);
  assert.equal(validateIdAttachmentBuffer({ ...idAttachment, buffer: Buffer.from('not an image') }), false);
  assert.equal(validateIdAttachmentBuffer({ ...idAttachment, mimetype: 'text/plain' }), false);
  assert.equal(validateIdAttachmentBuffer({ ...idAttachment, size: 5 * 1024 * 1024 + 1 }), false);
});

test('accepts a current clearance request without retired fields and ignores retired legacy fields', () => {
  const legacyApplicant = {
    ...applicantDetails,
    suffix: 'Jr.',
    yearsOfResidency: '10',
    purok: 'Purok 2',
  };
  assert.deepEqual(validateDocumentRequestInput({
    documentType: 'Barangay Clearance',
    applicantDetails: legacyApplicant,
    documentDetails: { placeOfBirth: 'Manila', cedulaNumber: 'CTC-123' },
    purpose: 'Employment',
    idAttachment,
  }), []);
  const normalized = normalizeFieldValues(fieldConfig.baseFields, legacyApplicant);
  assert.equal(Object.hasOwn(normalized, 'suffix'), false);
  assert.equal(Object.hasOwn(normalized, 'yearsOfResidency'), false);
  assert.equal(Object.hasOwn(normalized, 'purok'), false);
  assert.deepEqual(normalizeFieldValues(fieldConfig.documentFields['Barangay Clearance'], {
    placeOfBirth: 'Manila',
    cedulaNumber: 'CTC-123',
  }), {});
});

test('rejects an email address as the applicant first name', () => {
  const errors = validateDocumentRequestInput({
    documentType: 'Barangay Clearance',
    applicantDetails: { ...applicantDetails, firstName: 'resident@example.test' },
    documentDetails: {},
    purpose: 'Employment',
    idAttachment,
  });
  assert.ok(errors.some((error) => error.includes('First Name must be a name')));
});

test('does not synthesize a resident name from the email address', () => {
  const user = safeUser({ email: 'resident@example.test', password: 'secret' });
  assert.equal(user.fullName, undefined);
  assert.equal(user.password, undefined);
});
