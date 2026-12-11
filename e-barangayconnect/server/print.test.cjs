const test = require('node:test');
const assert = require('node:assert/strict');
const { certificateHasRequiredDetails, printDocumentHtml, renderPrintTemplate } = require('./print.cjs');

test('escapes values inserted into editable templates', () => {
  assert.equal(
    renderPrintTemplate('Resident: {{full_name}}', { full_name: '<img src=x onerror=alert(1)>' }),
    'Resident: &lt;img src=x onerror=alert(1)&gt;',
  );
});

test('renders the clean A4 certificate with only requested details', () => {
  const html = printDocumentHtml({
    mode: 'certificate',
    request: {
      documentType: 'Barangay Clearance',
      referenceNo: 'EBC-2026-000001',
      purpose: 'Employment',
      releasedAt: new Date('2026-12-03T00:00:00Z'),
      statusHistory: [{ note: 'internal profanity must remain private' }],
      applicantDetails: {
        firstName: 'Juan',
        middleName: 'Miguel',
        lastName: 'Dela Cruz',
        civilStatus: 'Single',
        houseStreet: '12 Sample Street',
        contactNumber: '09171234567',
        email: 'juan@example.test',
        dateOfBirth: '2000-12-04',
        sex: 'Male',
        citizenship: 'Filipino',
      },
      orNumber: 'OR-123',
      fee: 100,
    },
    templateText: '<p>Legacy {{years_of_residency}} {{contact_number}} {{email}} {{reference_no}}</p>',
  });

  assert.match(html, /Republic of the Philippines/);
  assert.match(html, /Province of Cavite/);
  assert.match(html, /Municipality of General Mariano Alvarez/);
  assert.match(html, /BARANGAY BENJAMIN TIRONA/);
  assert.match(html, /Barangay Hall - Office of the Punong Barangay/);
  assert.match(html, /BARANGAY CLEARANCE/);
  assert.match(html, /To whom it may concern:/);
  assert.match(html, /<strong>Juan Miguel Dela Cruz<\/strong>, of 12 Sample Street, is a resident of Barangay Benjamin Tirona/);
  assert.match(html, /for the purpose of <strong>Employment<\/strong>/);
  assert.match(html, /Issued this December 3, 2026 at Barangay Benjamin Tirona, General Mariano Alvarez, Cavite, Philippines\./);
  assert.match(html, /<strong>Reference number<\/strong><br>EBC-2026-000001/);
  assert.match(html, /<strong>Date issued<\/strong><br>December 3, 2026/);
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /@page\{size:A4;margin:0\}/);
  assert.match(html, /font-family:Georgia,"Times New Roman",serif/);
  assert.match(html, /\.certificate\{width:210mm;min-height:297mm;position:relative;margin:0 auto;/);
  assert.match(html, /right:20mm/);
  assert.equal((html.match(/EBC-2026-000001/g) || []).length, 1);
  assert.match(html, /Punong Barangay/);
  assert.match(html, /width:25mm;height:25mm;object-fit:contain/);
  assert.doesNotMatch(html, /09171234567|juan@example\.test|CTC-123|Legacy|—|Contact:|Email:/);
  assert.doesNotMatch(html, /internal profanity/);
});

test('uses the standardized one-page certificate for every document type', () => {
  const certificateTypes = [
    ['Barangay Clearance', 'BARANGAY CLEARANCE', 'barangay clearance'],
    ['Indigency Certificate', 'CERTIFICATE OF INDIGENCY', 'certificate of indigency'],
    ['Business Clearance', 'BUSINESS CLEARANCE', 'business clearance'],
    ['Solo Parent Certificate', 'CERTIFICATE OF SOLO PARENT', 'solo parent certificate'],
    ['Good Moral Certificate', 'CERTIFICATE OF GOOD MORAL CHARACTER', 'certificate of good moral character'],
    ['Certificate of Residency', 'CERTIFICATE OF RESIDENCY', 'certificate of residency'],
  ];

  for (const [documentType, title, wording] of certificateTypes) {
    const html = printDocumentHtml({
      mode: 'certificate',
      request: {
        documentType,
        referenceNo: 'EBC-2026-000003',
        purpose: 'School requirement',
        releasedAt: new Date('2026-12-03T00:00:00Z'),
        applicantDetails: {
          firstName: 'Ana',
          lastName: 'Santos',
          houseStreet: '8 Sample Road',
          email: 'ana@example.test',
          contactNumber: '09171234567',
        },
      },
      templateText: '<h1>Legacy custom design</h1>',
    });

    assert.match(html, new RegExp(`<h2 class="certificate-title">${title}</h2>`));
    assert.match(html, new RegExp(`This ${wording} is issued`));
    assert.match(html, /@page\{size:A4;margin:0\}/);
    assert.match(html, /width:210mm;min-height:297mm/);
    assert.match(html, /\.certificate\{width:210mm;min-height:297mm;position:relative;margin:0 auto;/);
    assert.doesNotMatch(html, /Legacy custom design|ana@example\.test|09171234567|Contact:|Email:|—/);
  }
});

test('requires a real full name, address, and purpose before certificate printing', () => {
  const request = {
    purpose: 'School requirement',
    applicantDetails: { firstName: 'Ana', lastName: 'Santos', houseStreet: '8 Sample Road' },
  };
  assert.equal(certificateHasRequiredDetails(request), true);
  assert.equal(certificateHasRequiredDetails({ ...request, applicantDetails: { ...request.applicantDetails, firstName: 'ana@example.test' } }), false);
  assert.equal(certificateHasRequiredDetails({ ...request, applicantDetails: { ...request.applicantDetails, firstName: 'ana@example.test', lastName: 'ana@example.test' } }), false);
  assert.equal(certificateHasRequiredDetails({ ...request, purpose: '' }), false);
  assert.equal(certificateHasRequiredDetails({ ...request, applicantDetails: { ...request.applicantDetails, houseStreet: '' } }), false);
});

test('internal summary shows status and print history', () => {
  const html = printDocumentHtml({
    mode: 'summary',
    request: {
      referenceNo: 'EBC-2026-000002',
      documentType: 'Good Moral Certificate',
      status: 'Ready for pickup',
      statusHistory: [{ status: 'Ready for pickup', changedAt: new Date('2026-01-02T00:00:00Z'), note: 'Ready' }],
    },
    staff: { name: 'Test Staff' },
    printHistory: [{ mode: 'summary', printedAt: new Date('2026-01-02T00:00:00Z'), printedBy: { fullName: 'Test Staff' } }],
  });
  assert.match(html, /Ready for pickup/);
  assert.match(html, /Print history/);
  assert.match(html, /Test Staff/);
});
