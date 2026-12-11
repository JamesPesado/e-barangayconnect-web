import React, { useEffect, useRef, useState } from 'react';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';
import { useResidentAuth } from '../../../shared/context/ResidentAuthContext';
import { apiRequest } from '../../../shared/api';
import { uploadPrivateId, useRemoteUploads } from '../../../shared/blobUploads';
import IdUploadField from '../IdUploadField/IdUploadField';
import fieldConfig from '../../../shared/document-request-fields.json';
import './RequestForm.css';

const documentTypes = [
  'Barangay Clearance',
  'Indigency Certificate',
  'Business Clearance',
  'Solo Parent Certificate',
  'Good Moral Certificate',
  'Certificate of Residency',
];

const blankApplicant = Object.fromEntries(fieldConfig.baseFields.map(({ key }) => [key, '']));

export function profileApplicant(resident) {
  const profileName = String(resident?.fullName || '').trim();
  const names = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileName) ? [] : profileName.split(/\s+/).filter(Boolean);
  return {
    ...blankApplicant,
    firstName: names[0] || '',
    middleName: names.length > 2 ? names.slice(1, -1).join(' ') : '',
    lastName: names.length > 1 ? names[names.length - 1] : '',
    dateOfBirth: resident?.birthDate ? new Date(resident.birthDate).toISOString().slice(0, 10) : '',
    sex: resident?.sex || '',
    civilStatus: resident?.civilStatus || '',
    houseStreet: resident?.address || '',
    contactNumber: resident?.contactNumber || '',
    email: resident?.email || '',
    citizenship: resident?.citizenship || '',
  };
}

function calculateAge(value) {
  if (!value) return '';
  const birth = new Date(`${value}T00:00:00`);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age -= 1;
  return age >= 0 ? age : '';
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateDocumentRequest(applicant, documentType, documentDetails, purpose, idAttachment) {
  const errors = {};
  fieldConfig.baseFields.forEach((field) => {
    const value = applicant[field.key];
    if (field.required && !String(value || '').trim()) errors[field.key] = `${field.label} is required.`;
    if (value && field.type === 'number' && (!Number.isInteger(Number(value)) || Number(value) < field.min || Number(value) > field.max)) {
      errors[field.key] = `${field.label} must be a whole number between ${field.min} and ${field.max}.`;
    }
    if (value && field.maxLength && String(value).length > field.maxLength) errors[field.key] = `${field.label} is too long.`;
    if (value && field.type === 'select' && !field.options.includes(value)) errors[field.key] = `Select a valid ${field.label.toLowerCase()}.`;
    if (value && field.type === 'date' && (!validDate(value) || value > new Date().toISOString().slice(0, 10))) errors[field.key] = `${field.label} must be a valid date no later than today.`;
  });
  if (applicant.dateOfBirth && (!validDate(applicant.dateOfBirth) || applicant.dateOfBirth > new Date().toISOString().slice(0, 10))) {
    errors.dateOfBirth = 'Date of birth must be valid and cannot be in the future.';
  }
  if (applicant.firstName && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicant.firstName.trim())) {
    errors.firstName = 'Enter a name, not an email address.';
  }
  if (applicant.contactNumber && !/^(?:09\d{9}|\+639\d{9})$/.test(applicant.contactNumber.trim())) {
    errors.contactNumber = 'Enter a Philippine mobile number (09XXXXXXXXX or +639XXXXXXXXX).';
  }
  if (applicant.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicant.email.trim())) errors.email = 'Enter a valid email address.';
  if (!documentType || !fieldConfig.documentFields[documentType]) errors.documentType = 'Select a valid document type.';
  (fieldConfig.documentFields[documentType] || []).forEach((field) => {
    const value = documentDetails[field.key];
    if (field.required && !String(value || '').trim()) errors[field.key] = `${field.label} is required.`;
    if (value && field.type === 'number' && (!Number.isInteger(Number(value)) || Number(value) < field.min || Number(value) > field.max)) errors[field.key] = `${field.label} must be a whole number between ${field.min} and ${field.max}.`;
    if (value && field.maxLength && String(value).length > field.maxLength) errors[field.key] = `${field.label} is too long.`;
    if (value && field.type === 'select' && !field.options.includes(value)) errors[field.key] = `Select a valid ${field.label.toLowerCase()}.`;
    if (value && field.type === 'date' && (!validDate(value) || value > new Date().toISOString().slice(0, 10))) errors[field.key] = `${field.label} must be a valid date no later than today.`;
  });
  if (!purpose.trim()) errors.purpose = 'Purpose / Reason is required.';
  else if (purpose.trim().length > 1000) errors.purpose = 'Purpose / Reason must be 1000 characters or fewer.';
  if (idAttachment && (!['image/jpeg', 'image/png', 'image/webp'].includes(idAttachment.type) || idAttachment.size > 5 * 1024 * 1024)) {
    errors.idAttachment = 'Upload a JPG, PNG, or WEBP image no larger than 5 MB.';
  }
  return errors;
}

function RequestForm() {
  const { t } = usePublicLanguage();
  const { resident } = useResidentAuth();
  const [documentType, setDocumentType] = useState('');
  const [purpose, setPurpose] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reference, setReference] = useState('');
  const submissionInFlight = useRef(false);
  const [idAttachment, setIdAttachment] = useState(null);
  const [applicant, setApplicant] = useState(() => profileApplicant(resident));
  const [documentDetails, setDocumentDetails] = useState({});
  const verified = resident?.verificationStatus === 'Verified';

  useEffect(() => {
    if (!resident) return;
    setApplicant((current) => {
      const prefilled = profileApplicant(resident);
      return Object.fromEntries(Object.keys(current).map((key) => [key, current[key] || prefilled[key]]));
    });
  }, [resident]);

  useEffect(() => {
    const selectDocument = (event) => {
      if (documentTypes.includes(event.detail)) {
        setDocumentType(event.detail);
        document.getElementById('request')?.scrollIntoView({ behavior: 'smooth' });
      }
    };
    window.addEventListener('ebc:select-document', selectDocument);
    return () => window.removeEventListener('ebc:select-document', selectDocument);
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (submissionInFlight.current) return;
    const submittedResidentId = resident?._id;
    const next = validateDocumentRequest(applicant, documentType, documentDetails, purpose, idAttachment);
    setErrors(next);
    setServerError('');
    if (Object.keys(next).length || !verified) return;

    submissionInFlight.current = true;
    setSaving(true);
    try {
      const body = new FormData();
      body.append('documentType', documentType);
      body.append('purpose', purpose.trim());
      const submittedApplicant = Object.fromEntries(fieldConfig.baseFields.map(({ key }) => [key, applicant[key] || '']));
      body.append('applicantDetails', JSON.stringify(submittedApplicant));
      body.append('documentDetails', JSON.stringify(documentDetails));
      if (idAttachment) {
        if (useRemoteUploads) {
          const uploaded = await uploadPrivateId(idAttachment, { kind: 'request-id', residentId: submittedResidentId });
          body.append('idAttachmentPath', uploaded.pathname);
        } else {
          body.append('idAttachment', idAttachment);
        }
      }
      const { request } = await apiRequest('/api/requests', { method: 'POST', body });
      window.dispatchEvent(new CustomEvent('ebc:document-request-submitted', {
        detail: { request, residentId: submittedResidentId },
      }));
      setReference(request.referenceNo);
    } catch (error) {
      const genericFailure = ['SERVER_UNAVAILABLE', 'INVALID_RESPONSE', 'INVALID_JSON', 'SERVER_ERROR'].includes(error.code);
      const message = genericFailure
        ? t('request.saveError')
        : error.message || t('request.saveError');
      setServerError(message);
    } finally {
      submissionInFlight.current = false;
      setSaving(false);
    }
  };
  const openAuth = (tab) => window.dispatchEvent(new CustomEvent('ebc:open-auth', { detail: tab }));
  const reset = () => {
    setDocumentType('');
    setPurpose('');
    setErrors({});
    setServerError('');
    setReference('');
    submissionInFlight.current = false;
    setIdAttachment(null);
    setApplicant(profileApplicant(resident));
    setDocumentDetails({});
  };
  const setApplicantField = (key, value) => setApplicant((current) => ({ ...current, [key]: value }));
  const setDocumentField = (key, value) => setDocumentDetails((current) => ({ ...current, [key]: value }));
  const applicantAge = calculateAge(applicant.dateOfBirth);
  const renderField = (field, values, update) => {
    const id = `request-${field.key}`;
    const value = values[field.key] || '';
    return <div className="form-group" key={field.key}>
      <label className="form-label" htmlFor={id}>{field.label}{field.required ? ' *' : ' (optional)'}</label>
      {field.type === 'select' ? <select id={id} className="form-control" value={value} onChange={(event) => update(field.key, event.target.value)} disabled={!verified || saving} required={field.required} aria-invalid={Boolean(errors[field.key])} aria-describedby={errors[field.key] ? `${id}-error` : undefined}>
        <option value="">Select {field.label.toLowerCase()}</option>
        {field.options.map((option) => <option value={option} key={option}>{option}</option>)}
      </select> : <input id={id} className="form-control" type={field.type} value={value} min={field.min} max={field.type === 'date' ? new Date().toISOString().slice(0, 10) : field.max} maxLength={field.maxLength} onChange={(event) => update(field.key, event.target.value)} disabled={!verified || saving} required={field.required} aria-invalid={Boolean(errors[field.key])} aria-describedby={errors[field.key] ? `${id}-error` : undefined} autoComplete={field.key === 'email' ? 'email' : field.key === 'contactNumber' ? 'tel' : undefined} />}
      {errors[field.key] && <span id={`${id}-error`} className="resident-form-error" role="alert">{errors[field.key]}</span>}
    </div>;
  };

  return (
    <section id="request">
      <div className="container">
        <div className="request-layout">
          <div className="request-info">
            <div className="request-header section-header">
              <div className="section-label">{t('request.eyebrow')}</div>
              <h2>{t('request.title')}</h2>
              <p>{t('request.description')}</p>
            </div>
            <div className="req-note"><strong>{t('request.note')}</strong> {t('request.requiredNote')}</div>
            <ul className="req-checklist">
              <li>{t('request.checklistId')}</li>
              <li>{t('request.checklistResident')}</li>
              <li>{t('request.checklistContact')}</li>
              <li>{t('request.checklistFee')}</li>
            </ul>
          </div>
          <div className="card request-form-card">
            {reference ? <div className="req-success" role="status">
              <h3>{t('request.successTitle')}</h3>
              <p>{t('request.successDescription')}</p>
              <div className="req-num">{reference}</div>
              <p>{t('request.successKeep')}</p>
              <button type="button" className="btn btn-secondary" onClick={reset}>{t('request.submitAnother')}</button>
            </div> : <>
              {resident && resident.verificationStatus !== 'Verified' && <p className="resident-service-blocked" role="status">
                {resident.verificationStatus === 'Pending' ? t('request.pendingMessage') : t('request.verificationRequired')}
              </p>}
              {!resident && <div className="resident-service-blocked" role="status">
                <p>{t('request.accountRequired')}</p>
                <button type="button" className="btn btn-primary" onClick={() => openAuth('login')}>{t('auth.login')}</button>
              </div>}
              <div className="form-section-title">Personal Information</div>
              <form id="requestForm" onSubmit={submit} noValidate>
                <div className="request-fields-grid">{fieldConfig.baseFields.map((field) => renderField(field, applicant, setApplicantField))}</div>
                {applicantAge !== '' && <p className="request-age-display">Age: {applicantAge}</p>}
                <div className="form-section-title">Request Details</div>
                <div className="form-group">
                  <label className="form-label" htmlFor="reqDocType">{t('request.documentType')}</label>
                  <select id="reqDocType" className="form-control" value={documentType} onChange={(event) => { setDocumentType(event.target.value); setDocumentDetails({}); }} disabled={!verified || saving} required>
                    <option value="">{t('request.selectDocument')}</option>
                    {documentTypes.map((type) => <option value={type} key={type}>{type}</option>)}
                  </select>
                  {errors.documentType && <span className="resident-form-error" role="alert">{errors.documentType}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="reqPurpose">{t('request.purpose')}</label>
                  <textarea id="reqPurpose" className="form-control" rows="4" maxLength="1000" value={purpose} onChange={(event) => setPurpose(event.target.value)} disabled={!verified || saving} required />
                  {errors.purpose && <span className="resident-form-error" role="alert">{errors.purpose}</span>}
                </div>
                {documentType && fieldConfig.documentFields[documentType]?.length > 0 && <>
                  <div className="form-section-title">Document-specific Details</div>
                  <div className="request-fields-grid">{fieldConfig.documentFields[documentType].map((field) => renderField(field, documentDetails, setDocumentField))}</div>
                </>}
                <div className="form-section-title">Requirements</div>
                <IdUploadField value={idAttachment} onChange={setIdAttachment} disabled={!verified || saving} required={false} />
                {errors.idAttachment && <span className="resident-form-error" role="alert">{errors.idAttachment}</span>}
                {serverError && <p className="resident-form-error" role="alert">{serverError}</p>}
                <p className="request-privacy-notice">Your personal information and ID are collected only to process this request, in accordance with the Data Privacy Act of 2012 (RA 10173).</p>
                <div className="form-submit">
                  <button type="submit" className="btn btn-primary resident-auth-submit" disabled={!verified || saving}>
                    {saving ? t('request.requestLoading') : t('request.submit')}
                  </button>
                </div>
              </form>
            </>}
          </div>
        </div>
      </div>
    </section>
  );
}

export default RequestForm;
