import React, { useEffect, useState } from 'react';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';
import { conditions, hospitals, hotlines } from '../../../services/featureConfig';
import { apiRequest } from '../../../shared/api';
import { uploadPrivateId, useRemoteUploads } from '../../../shared/blobUploads';
import { DEFAULT_LOCATION } from '../FeatureMap/LocationMap';
import { LocationPicker } from '../FeatureMap/FeatureInputs';
import IdUploadField from '../IdUploadField/IdUploadField';

function AmbulanceFeature() {
  const { t, language } = usePublicLanguage();
  const [page, setPage] = useState(window.location.hash === '#ambulance-request' ? 'form' : 'landing');
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [idAttachment, setIdAttachment] = useState(null);
  const [form, setForm] = useState({
    type: 'emergency', patientName: '', age: '', sex: '', contactName: '', contactPhone: '',
    condition: '', notes: '', address: '', location: DEFAULT_LOCATION, destination: '',
    customDestination: '', preferredAt: '', companions: '0', specialNeeds: [],
    terms: false,
  });

  useEffect(() => {
    const handleHash = () => {
      if (window.location.hash === '#ambulance-request') setPage('form');
      if (window.location.hash === '#ambulance') setPage('landing');
    };
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  const updateFormField = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const startForm = () => {
    setPage('form');
    setErrors({});
    window.history.replaceState(null, '', '#ambulance-request');
    document.getElementById('ambulance')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const validate = () => {
    const next = {};
    if (!form.patientName.trim()) next.patientName = t('features.ambulance.validationRequired');
    if (!Number.isInteger(Number(form.age)) || Number(form.age) < 0 || Number(form.age) > 120) next.age = t('features.ambulance.validationAge');
    if (!form.sex) next.sex = t('features.ambulance.validationRequired');
    if (!form.contactName.trim()) next.contactName = t('features.ambulance.validationRequired');
    if (!/^(?:\+?63|0)9\d{9}$/.test(form.contactPhone.replace(/[\s-]/g, ''))) next.contactPhone = t('features.ambulance.validationPhone');
    if (!form.condition) next.condition = t('features.ambulance.validationRequired');
    if (!form.address.trim()) next.address = t('features.ambulance.validationRequired');
    if (!form.destination) next.destination = t('features.ambulance.validationRequired');
    if (form.destination === 'Other' && !form.customDestination.trim()) next.customDestination = t('features.ambulance.validationRequired');
    if (form.type === 'scheduled' && !form.preferredAt) next.preferredAt = t('features.ambulance.validationSchedule');
    if (!form.terms) next.terms = t('features.ambulance.termsError');
    if (!idAttachment) next.idAttachment = 'A valid government-issued ID is required.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      const emergencyTypes = {
        difficulty_breathing: 'difficulty_breathing',
        chest_pain: 'other',
        accident_injury: 'accident_injury',
        pregnancy_labor: 'pregnancy',
        unconscious: 'other',
        stroke_symptoms: 'other',
        fever_illness: 'fever_illness',
        elderly_pwd: 'elderly_pwd',
        other: 'other',
      };
      const description = [
        `Age: ${form.age}`,
        `Sex: ${form.sex}`,
        `Condition: ${t(`features.conditions.${form.condition}`)}`,
        form.notes.trim(),
        `Destination: ${form.destination === 'Other' ? form.customDestination.trim() : form.destination}`,
        form.type === 'scheduled' ? `Preferred date/time: ${form.preferredAt}` : '',
        `Companions: ${form.companions}`,
        form.specialNeeds.length ? `Special needs: ${form.specialNeeds.join(', ')}` : '',
      ].filter(Boolean).join('\n');
      const body = new FormData();
      body.append('requesterName', form.contactName.trim());
      body.append('patientName', form.patientName.trim());
      body.append('contactNumber', form.contactPhone.trim());
      body.append('location', form.address.trim());
      body.append('emergencyType', emergencyTypes[form.condition] || 'other');
      body.append('description', description);
      if (useRemoteUploads) {
        const uploaded = await uploadPrivateId(idAttachment, { kind: 'ambulance-id' });
        body.append('idAttachmentPath', uploaded.pathname);
      } else {
        body.append('idAttachment', idAttachment);
      }
      const result = await apiRequest('/api/ambulance', { method: 'POST', skipAuth: true, body });
      const created = result.ambulance;
      setRecord(created);
      setPage('success');
      window.history.replaceState(null, '', '#ambulance-success');
    } catch (error) {
      setErrors({ submit: error.message || t('features.saveError') });
    } finally {
      setLoading(false);
    }
  };

  const locale = language === 'tl' ? 'fil-PH' : 'en-PH';

  return (
    <section className="feature-section feature-ambulance-section" id="ambulance">
      <div className="feature-container">
        {page === 'landing' && <>
          <div className="feature-heading">
            <span className="feature-eyebrow">{t('features.ambulance.eyebrow')}</span>
            <h2>{t('features.ambulance.title')}</h2>
            <p>{t('features.ambulance.intro')}</p>
          </div>
          <div className="feature-alert danger" role="note"><strong>{t('features.ambulance.urgentNotice')}</strong></div>
          <a className="feature-button emergency-call" href={`tel:${hotlines.find((item) => item.id === 'ambulance')?.number || '09XX-XXX-XXXX'}`}>{t('features.ambulance.callAmbulance')} <strong>{hotlines.find((item) => item.id === 'ambulance')?.number}</strong></a>
          <h3 className="feature-subheading">{t('features.ambulance.hotlineTitle')}</h3>
          <div className="feature-hotline-grid">
            {hotlines.map((item) => <a className="feature-hotline-card" href={`tel:${item.number}`} key={item.id}>
              <strong>{t(`features.hotlines.${item.id === '911' ? 'national' : item.id}`)}</strong>
              <small>{item.number}</small>
            </a>)}
          </div>
          <div className="feature-actions"><button type="button" className="feature-button primary" onClick={startForm}>{t('features.ambulance.onlineRequest')}</button></div>
        </>}

        {page === 'form' && <div className="feature-form-panel">
          <button type="button" className="feature-back" onClick={() => { setPage('landing'); window.history.replaceState(null, '', '#ambulance'); }}>← {t('features.startOver')}</button>
          <div className="feature-heading compact"><span className="feature-eyebrow">{t('features.ambulance.eyebrow')}</span><h2>{t('features.ambulance.formTitle')}</h2></div>
          <form onSubmit={submit} noValidate>
            <div className="feature-form-grid">
              <fieldset className="feature-field feature-field-full">
                <legend className="feature-label">{t('features.status')}</legend>
                <div className="feature-choice-row">
                  <label className="feature-choice urgency-emergency"><input type="radio" name="ambulance-type" checked={form.type === 'emergency'} onChange={() => updateFormField('type', 'emergency')} /><span>{t('features.ambulance.emergencyType')}</span></label>
                  <label className="feature-choice urgency-medium"><input type="radio" name="ambulance-type" checked={form.type === 'scheduled'} onChange={() => updateFormField('type', 'scheduled')} /><span>{t('features.ambulance.scheduledType')}</span></label>
                </div>
              </fieldset>
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-patient">{t('features.ambulance.patientName')} *</label><input id="ambulance-patient" className="feature-control" value={form.patientName} onChange={(event) => updateFormField('patientName', event.target.value)} required />{errors.patientName && <span className="feature-error" role="alert">{errors.patientName}</span>}</div>
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-age">{t('features.ambulance.age')} *</label><input id="ambulance-age" className="feature-control" type="number" min="0" max="120" value={form.age} onChange={(event) => updateFormField('age', event.target.value)} required />{errors.age && <span className="feature-error" role="alert">{errors.age}</span>}</div>
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-sex">{t('features.ambulance.sex')} *</label><select id="ambulance-sex" className="feature-control" value={form.sex} onChange={(event) => updateFormField('sex', event.target.value)}><option value="">—</option><option value="female">{language === 'tl' ? 'Babae' : 'Female'}</option><option value="male">{language === 'tl' ? 'Lalaki' : 'Male'}</option><option value="other">{t('features.categories.other')}</option></select>{errors.sex && <span className="feature-error" role="alert">{errors.sex}</span>}</div>
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-contact">{t('features.ambulance.contactName')} *</label><input id="ambulance-contact" className="feature-control" autoComplete="name" value={form.contactName} onChange={(event) => updateFormField('contactName', event.target.value)} required />{errors.contactName && <span className="feature-error" role="alert">{errors.contactName}</span>}</div>
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-phone">{t('features.ambulance.contactPhone')} *</label><input id="ambulance-phone" type="tel" className="feature-control" autoComplete="tel-national" placeholder="0917-123-4567" value={form.contactPhone} onChange={(event) => updateFormField('contactPhone', event.target.value)} required />{errors.contactPhone && <span className="feature-error" role="alert">{errors.contactPhone}</span>}</div>
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-condition">{t('features.ambulance.condition')} *</label><select id="ambulance-condition" className="feature-control" value={form.condition} onChange={(event) => updateFormField('condition', event.target.value)}><option value="">—</option>{conditions.map((condition) => <option value={condition} key={condition}>{t(`features.conditions.${condition}`)}</option>)}</select>{errors.condition && <span className="feature-error" role="alert">{errors.condition}</span>}</div>
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-notes">{t('features.ambulance.notes')}</label><textarea id="ambulance-notes" className="feature-control" rows="3" value={form.notes} onChange={(event) => updateFormField('notes', event.target.value)} /></div>
              <div className="feature-field feature-field-full"><h3 className="feature-subheading">{t('features.ambulance.pickup')}</h3><LocationPicker label="ambulance-map" address={form.address} onAddressChange={(address) => updateFormField('address', address)} location={form.location} onLocationChange={(location) => updateFormField('location', location)} />{errors.address && <span className="feature-error" role="alert">{errors.address}</span>}</div>
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-destination">{t('features.ambulance.destination')} *</label><select id="ambulance-destination" className="feature-control" value={form.destination} onChange={(event) => updateFormField('destination', event.target.value)}><option value="">—</option>{hospitals.map((hospital) => <option value={hospital} key={hospital}>{hospital === 'Other' ? t('features.categories.other') : hospital}</option>)}</select>{errors.destination && <span className="feature-error" role="alert">{errors.destination}</span>}</div>
              {form.destination === 'Other' && <div className="feature-field"><label className="feature-label" htmlFor="ambulance-custom-destination">{t('features.ambulance.customDestination')} *</label><input id="ambulance-custom-destination" className="feature-control" value={form.customDestination} onChange={(event) => updateFormField('customDestination', event.target.value)} />{errors.customDestination && <span className="feature-error" role="alert">{errors.customDestination}</span>}</div>}
              {form.type === 'scheduled' && <div className="feature-field"><label className="feature-label" htmlFor="ambulance-schedule">{t('features.ambulance.preferredAt')} *</label><input id="ambulance-schedule" type="datetime-local" className="feature-control" value={form.preferredAt} onChange={(event) => updateFormField('preferredAt', event.target.value)} />{errors.preferredAt && <span className="feature-error" role="alert">{errors.preferredAt}</span>}</div>}
              <div className="feature-field"><label className="feature-label" htmlFor="ambulance-companions">{t('features.ambulance.companions')}</label><input id="ambulance-companions" type="number" min="0" max="10" className="feature-control" value={form.companions} onChange={(event) => updateFormField('companions', event.target.value)} /></div>
              <fieldset className="feature-field feature-field-full"><legend className="feature-label">{t('features.ambulance.specialNeeds')}</legend><div className="feature-choice-row">{['wheelchair', 'stretcher', 'oxygen'].map((need) => <label className="feature-checkbox small" key={need}><input type="checkbox" checked={form.specialNeeds.includes(need)} onChange={(event) => updateFormField('specialNeeds', event.target.checked ? [...form.specialNeeds, need] : form.specialNeeds.filter((item) => item !== need))} /><span>{t(`features.ambulance.${need}`)}</span></label>)}</div></fieldset>
              <div className="feature-field feature-field-full"><IdUploadField name="ambulanceIdAttachment" value={idAttachment} onChange={setIdAttachment} disabled={loading} />{errors.idAttachment && <p className="feature-error" role="alert">{errors.idAttachment}</p>}</div>
              <label className="feature-checkbox feature-field-full"><input type="checkbox" checked={form.terms} onChange={(event) => updateFormField('terms', event.target.checked)} /><span>{t('features.ambulance.terms')}</span></label>
              {errors.terms && <p className="feature-error feature-field-full" role="alert">{errors.terms}</p>}
              {errors.submit && <p className="feature-error feature-field-full" role="alert">{errors.submit}</p>}
              <div className="feature-actions feature-field-full"><button type="submit" className="feature-button primary" disabled={loading}>{loading ? t('features.submitting') : t('features.submit')}</button><button type="button" className="feature-button secondary" onClick={() => setPage('landing')}>{t('features.startOver')}</button></div>
            </div>
          </form>
        </div>}

        {page === 'success' && record && <div className="feature-success" aria-live="polite">
          <span className="feature-success-mark" aria-hidden="true">✓</span><span className="feature-eyebrow">{t('features.ambulance.eyebrow')}</span>
          <h2>{t('features.ambulance.successTitle')}</h2><p>{t('features.ambulance.successIntro')}</p>
          <div className="feature-alert danger" role="alert">{t('features.ambulance.emergencyReminder')}</div>
          <div className="feature-summary"><h3>{t('features.status')}</h3><p><strong>{t('features.pending')}</strong></p><p>{record.patientName} · {record.location}</p><time>{new Date(record.timeReceived).toLocaleString(locale)}</time></div>
          <div className="feature-actions"><button type="button" className="feature-button secondary" onClick={() => setPage('landing')}>{t('features.startOver')}</button></div>
        </div>}
      </div>
    </section>
  );
}

export default AmbulanceFeature;
