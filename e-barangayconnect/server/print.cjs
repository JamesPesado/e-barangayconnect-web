const fs = require('node:fs');
const path = require('node:path');

const barangayLogoDataUrl = `data:image/png;base64,${fs.readFileSync(path.join(__dirname, '../src/assets/logo.png')).toString('base64')}`;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

function renderPrintTemplate(template, values) {
  return String(template || '').replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (placeholder, key) => (
    Object.prototype.hasOwnProperty.call(values, key) ? escapeHtml(values[key]) : ''
  ));
}

function safeLogoUrl(url) {
  const value = String(url || '').trim();
  if (/^https:\/\/[^/]+/i.test(value)) return value;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  return '';
}

function applicantValues(request, settings = {}) {
  const applicant = request.applicantDetails || {};
  const resident = request.resident || {};
  const extra = request.documentDetails || {};
  const isEmailAddress = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
  const fullNameParts = [applicant.firstName, applicant.middleName, applicant.lastName]
    .map((name) => String(name || '').trim())
    .filter((name) => name && !isEmailAddress(name));
  const savedFullName = [applicant.fullName, resident.fullName]
    .map((name) => String(name || '').trim())
    .find((name) => name && !isEmailAddress(name));
  const hasCompleteNameParts = String(applicant.firstName || '').trim()
    && String(applicant.lastName || '').trim()
    && !isEmailAddress(applicant.firstName)
    && !isEmailAddress(applicant.lastName);
  const fullName = savedFullName || (hasCompleteNameParts ? fullNameParts.join(' ') : '');
  const address = [applicant.address, applicant.houseStreet, resident.address]
    .find((value) => String(value || '').trim());
  const issuedAt = request.releasedAt ? new Date(request.releasedAt) : new Date();
  const age = applicant.dateOfBirth ? ageAt(applicant.dateOfBirth, issuedAt) : applicant.age;
  const documentPlaceholders = Object.fromEntries(Object.entries(extra).map(([key, value]) => [
    key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
    value,
  ]));
  return {
    full_name: fullName,
    first_name: applicant.firstName,
    middle_name: applicant.middleName,
    last_name: applicant.lastName,
    age,
    date_of_birth: applicant.dateOfBirth,
    sex: applicant.sex,
    civil_status: applicant.civilStatus,
    citizenship: applicant.citizenship,
    address,
    contact_number: applicant.contactNumber || resident.contactNumber,
    email: applicant.email || resident.email,
    purpose: request.purpose,
    date_issued: formatLongDate(issuedAt),
    reference_no: request.referenceNo,
    control_no: request.referenceNo,
    or_number: request.orNumber,
    fee: request.fee === null || request.fee === undefined ? '' : `PHP ${Number(request.fee).toFixed(2)}`,
    resident_id: resident.residentId,
    barangay_name: settings.barangayName,
    city: settings.city,
    province: settings.province,
    punong_barangay_name: settings.punongBarangayName,
    secretary_name: settings.secretaryName,
    ...documentPlaceholders,
  };
}

function ageAt(dateOfBirth, now = new Date()) {
  if (!dateOfBirth) return '';
  const birth = dateOfBirth instanceof Date
    ? dateOfBirth
    : new Date(`${String(dateOfBirth).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return '';
  const issued = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(issued.getTime())) return '';
  let age = issued.getUTCFullYear() - birth.getUTCFullYear();
  if (issued.getUTCMonth() < birth.getUTCMonth() || (issued.getUTCMonth() === birth.getUTCMonth() && issued.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age >= 0 ? age : '';
}

function formatLongDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function documentTitle(documentType) {
  const titles = {
    'Barangay Clearance': 'BARANGAY CLEARANCE',
    'Indigency Certificate': 'CERTIFICATE OF INDIGENCY',
    'Business Clearance': 'BUSINESS CLEARANCE',
    'Solo Parent Certificate': 'CERTIFICATE OF SOLO PARENT',
    'Good Moral Certificate': 'CERTIFICATE OF GOOD MORAL CHARACTER',
    'Certificate of Residency': 'CERTIFICATE OF RESIDENCY',
  };
  return titles[documentType] || String(documentType || '').toUpperCase();
}

function printStyles(mode = 'summary') {
  const certificateMode = mode === 'certificate';
  const pageRule = certificateMode ? '@page{size:A4;margin:0}' : '@page{size:A4 portrait;margin:15mm}';
  const pageSize = certificateMode ? '210mm' : '100%';
  const minimumPageHeight = certificateMode ? 'min-height:297mm' : 'height:100%';
  const fontFamily = certificateMode ? 'Georgia,"Times New Roman",serif' : 'Arial,Helvetica,sans-serif';
  const fontSize = certificateMode ? '12pt' : '11pt';
  return `<style>
    ${pageRule}
    *{box-sizing:border-box}
    html,body{margin:0;color:#1b1b1b;font-family:${fontFamily}}
    body{font-size:${fontSize}}
    .certificate{width:210mm;min-height:297mm;position:relative;margin:0 auto;padding:12mm 20mm 20mm;font-family:Georgia,"Times New Roman",serif;font-size:12pt;break-inside:avoid}
    .summary{width:100%;break-inside:avoid}
    .barangay-header{text-align:center;border-bottom:3px solid #142b4a;padding-bottom:5mm}
    .barangay-logo{display:block;width:25mm;height:25mm;object-fit:contain;margin:0 auto 3mm}
    .barangay-header p{margin:0 0 1mm;font-size:10pt;line-height:1.25}
    .barangay-header .barangay-name{margin:2mm 0 1mm;color:#142b4a;font-size:17pt;font-weight:bold;letter-spacing:.025em}
    .barangay-header .office-name{margin-top:1mm;font-size:10pt}
    .certificate-title{margin:9mm 0 7mm;padding-bottom:2.5mm;border-bottom:1px solid #142b4a;color:#142b4a;font-size:20pt;line-height:1.2;text-align:center}
    .certificate-body{font-size:12pt;line-height:1.65;text-align:left}
    .certificate-body p{margin:0 0 6mm}
    .certificate-metadata{display:flex;justify-content:space-between;gap:12mm;margin:10mm 0 7mm;font-size:10.5pt}
    .certificate-issuance{margin-top:7mm}
    .certificate-signatures{position:absolute;right:20mm;bottom:22mm;width:75mm;text-align:center;font-size:11pt;line-height:1.35}
    .signature-line{height:12mm;border-bottom:1px solid #222;margin-bottom:2mm}
    .certificate-signature strong{display:block;font-weight:bold}
    .reference{margin:0;font-size:10.5pt}
    .summary table{width:100%;border-collapse:collapse;font-size:9pt}
    .summary th,.summary td{border:1px solid #ccd5df;padding:5px;text-align:left;vertical-align:top}
    .summary th{width:28%;background:#f4f6f8}
    .summary h1{font-size:17pt}.summary h2{font-size:12pt;margin:10px 0 5px}
    .summary-history{margin:0;padding-left:22px;font-size:9pt}
    .summary-history li{margin:2px 0}
    @media print{html,body{width:${pageSize};${minimumPageHeight};margin:0}.no-print{display:none!important}.certificate{page-break-inside:avoid;break-inside:avoid}}
  </style>`;
}

function certificateHeader(settings = {}) {
  const logoUrl = safeLogoUrl(settings.logoUrl) || barangayLogoDataUrl;
  return `<header class="barangay-header">
    <img class="barangay-logo" src="${escapeHtml(logoUrl)}" alt="Barangay Benjamin Tirona logo">
    <div class="barangay-heading">
      <p>Republic of the Philippines</p>
      <p>Province of Cavite</p>
      <p>Municipality of General Mariano Alvarez</p>
      <p class="barangay-name">BARANGAY BENJAMIN TIRONA</p>
      <p class="office-name">Barangay Hall - Office of the Punong Barangay</p>
    </div>
  </header>`;
}

function certificateSignatures(settings = {}) {
  const punongName = String(settings.punongBarangayName || '').trim();
  return `<div class="certificate-signatures">
    <div class="signature-line" aria-hidden="true"></div>
    ${punongName ? `<strong>${escapeHtml(punongName)}</strong>` : ''}
    <div>Punong Barangay</div>
  </div>`;
}

const certificateWording = {
  'Barangay Clearance': 'barangay clearance',
  'Indigency Certificate': 'certificate of indigency',
  'Business Clearance': 'business clearance',
  'Solo Parent Certificate': 'solo parent certificate',
  'Good Moral Certificate': 'certificate of good moral character',
  'Certificate of Residency': 'certificate of residency',
};

function certificateHasRequiredDetails(request) {
  const values = applicantValues(request);
  return Boolean(values.full_name && values.address && String(request.purpose || '').trim());
}

function certificateHtml(request, settings = {}) {
  const values = applicantValues(request, settings);
  const issuedAt = request.releasedAt ? new Date(request.releasedAt) : new Date();
  const validIssuedAt = Number.isNaN(issuedAt.getTime()) ? new Date() : issuedAt;
  const issuedDate = formatLongDate(validIssuedAt);
  const wording = certificateWording[request.documentType] || String(request.documentType || 'certificate').toLowerCase();
  const name = escapeHtml(values.full_name);
  const address = escapeHtml(values.address);
  const purpose = escapeHtml(String(request.purpose).trim());
  const referenceNo = String(request.referenceNo || '').trim();
  return `<main class="certificate">
    ${certificateHeader(settings)}
    <h2 class="certificate-title">${escapeHtml(documentTitle(request.documentType))}</h2>
    <section class="certificate-body">
      <p>To whom it may concern:</p>
      <p>This is to certify that <strong>${name}</strong>, of ${address}, is a resident of Barangay Benjamin Tirona. This ${escapeHtml(wording)} is issued upon the resident's request for the purpose of <strong>${purpose}</strong>.</p>
      <div class="certificate-metadata">
        ${referenceNo ? `<p class="reference"><strong>Reference number</strong><br>${escapeHtml(referenceNo)}</p>` : ''}
        <p class="reference"><strong>Date issued</strong><br>${escapeHtml(issuedDate)}</p>
      </div>
      <p class="certificate-issuance">Issued this ${escapeHtml(issuedDate)} at Barangay Benjamin Tirona, General Mariano Alvarez, Cavite, Philippines.</p>
    </section>
    ${certificateSignatures(settings)}
  </main>`;
}

function printDocumentHtml({ mode, request, staff, settings = {}, templateText = '', printHistory = [] }) {
  const values = applicantValues(request, settings);
  if (mode === 'certificate') {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(documentTitle(request.documentType))}</title>${printStyles('certificate')}</head><body>${certificateHtml(request, settings)}<script>window.addEventListener('load',()=>window.print())</script></body></html>`;
  }
  const applicant = request.applicantDetails || {};
  const resident = request.resident || {};
  const history = (request.statusHistory || []).map((entry) => `<li>${escapeHtml(entry.status)} — ${escapeHtml(entry.changedAt ? new Date(entry.changedAt).toLocaleString('en-PH') : '')}${entry.note ? ` — ${escapeHtml(entry.note)}` : ''} — ${escapeHtml(entry.changedBy?.fullName || 'System')}</li>`).join('');
  const rows = [
    ['Reference', request.referenceNo],
    ['Resident', values.full_name],
    ['Resident ID', resident.residentId],
    ['Date of birth / age', `${applicant.dateOfBirth || '—'} / ${values.age || '—'}`],
    ['Sex / civil status', `${applicant.sex || '—'} / ${applicant.civilStatus || '—'}`],
    ['Citizenship', applicant.citizenship],
    ['Address', values.address],
    ['Contact', values.contact_number],
    ['Email', values.email],
    ['Document type', request.documentType],
    ['Status', request.status],
    ['Purpose', request.purpose],
    ['Fee / OR number', `${request.fee ?? '—'} / ${request.orNumber || '—'}`],
    ['Submitted', request.submittedAt ? new Date(request.submittedAt).toLocaleString('en-PH') : ''],
    ['Staff remarks', (request.statusHistory || []).filter((entry) => entry.note && entry.note !== 'Request submitted.').map((entry) => entry.note).join(' · ')],
  ].map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join('');
  const documentRows = Object.entries(request.documentDetails || {})
    .map(([key, value]) => `<tr><th>${escapeHtml(key.replace(/([A-Z])/g, ' $1'))}</th><td>${escapeHtml(value)}</td></tr>`).join('');
  const printRows = printHistory.map((entry) => `<li>${escapeHtml(entry.printedBy?.fullName || 'Staff')} · ${escapeHtml(entry.printedAt ? new Date(entry.printedAt).toLocaleString('en-PH') : '')} · ${escapeHtml(entry.mode)}</li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Print Request Summary</title>${printStyles()}</head><body><main class="summary"><h1>Document Request Summary</h1><table><tbody>${rows}${documentRows}</tbody></table><h2>Status history</h2><ol class="summary-history">${history || '<li>—</li>'}</ol><h2>Print history</h2><ol class="summary-history">${printRows || '<li>—</li>'}</ol><p>Printed by ${escapeHtml(staff.name)} on ${escapeHtml(new Date().toLocaleString('en-PH'))}</p></main><script>window.addEventListener('load',()=>window.print())</script></body></html>`;
}

module.exports = {
  ageAt,
  applicantValues,
  certificateHasRequiredDetails,
  escapeHtml,
  formatLongDate,
  printDocumentHtml,
  renderPrintTemplate,
};
