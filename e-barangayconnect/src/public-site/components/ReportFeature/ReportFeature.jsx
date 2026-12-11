import React, { useEffect, useState } from 'react';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';
import { reportCategories, reportUrgencies } from '../../../services/featureConfig';
import { apiRequest } from '../../../shared/api';
import { uploadReportPhoto, useRemoteUploads } from '../../../shared/blobUploads';
import { useResidentAuth } from '../../../shared/context/ResidentAuthContext';
import { PhotoPicker } from '../FeatureMap/FeatureInputs';
import { copyText } from '../../../shared/utils/clipboard';
import { reportStatusKeys } from '../../featureStatuses';

function localDateTime() {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return date.toISOString().slice(0, 16);
}

function ReportFeature() {
  const { t, language } = usePublicLanguage();
  const { resident } = useResidentAuth();
  const [page, setPage] = useState(window.location.hash === '#report-form' ? 'form' : 'landing');
  const [category, setCategory] = useState('');
  const [lastSubmittedAt, setLastSubmittedAt] = useState(0);
  const [record, setRecord] = useState(null);
  const [copyMessage, setCopyMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({
    category: '', otherCategory: '', urgency: 'low', title: '', description: '',
    occurredAt: localDateTime(), address: '', photos: [], anonymous: true, website: '',
  });

  useEffect(() => {
    const handleHash = () => {
      if (window.location.hash === '#report-form') setPage('form');
      if (window.location.hash === '#report') setPage('landing');
    };
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  const updateFormField = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const startReport = (selectedCategory = '') => {
    setCategory(selectedCategory);
    setCopyMessage('');
    setForm((current) => ({ ...current, category: selectedCategory }));
    setErrors({});
    setPage('form');
    window.history.replaceState(null, '', '#report-form');
    document.getElementById('report')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const clearForm = () => {
    setCategory('');
    setForm({
      category: '', otherCategory: '', urgency: 'low', title: '', description: '',
      occurredAt: localDateTime(), address: '', photos: [], anonymous: true, website: '',
    });
    setErrors({});
  };
  const trackRecord = () => {
    window.dispatchEvent(new CustomEvent('ebc:track-feature', { detail: { type: 'reports', id: record.referenceNo } }));
    document.getElementById('track-request')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const copyTrackingNumber = async () => {
    try {
      await copyText(record.referenceNo);
      setCopyMessage(t('features.copied'));
    } catch (error) {
      console.error('Unable to copy the report tracking number.', error);
      setCopyMessage(t('features.copyError'));
    }
  };

  const validate = () => {
    const next = {};
    if (!form.category) next.category = t('features.report.validationCategory');
    if (form.category === 'other' && !form.otherCategory.trim()) next.otherCategory = t('features.report.validationOther');
    if (!form.title.trim()) next.title = t('features.report.validationTitle');
    if (form.description.trim().length < 20) next.description = t('features.report.validationDescription');
    if (!form.occurredAt) next.occurredAt = t('features.report.validationRequired');
    if (!form.address.trim()) next.address = t('features.report.validationAddress');
    if (form.photos.length > 3 || form.photos.some(({ file }) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      next.photos = t('features.report.validationPhotos');
    }
    if (Date.now() - lastSubmittedAt < 30000) next.cooldown = t('features.report.validationCooldown');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (form.website || !validate()) return;
    setLoading(true);
    try {
      const reportType = reportCategories.find((item) => item.id === form.category)?.en;
      const description = [
        t('features.report.titleDescription', { title: form.title.trim() }),
        form.category === 'other' ? `${t('features.report.otherCategory')}: ${form.otherCategory.trim()}` : '',
        t('features.report.submittedAtDescription', { date: new Date(form.occurredAt).toLocaleString(language === 'tl' ? 'fil-PH' : 'en-PH') }),
        form.description.trim(),
      ].filter(Boolean).join('\n\n');
      const priority = ['high', 'emergency'].includes(form.urgency) ? 'High' : form.urgency === 'medium' ? 'Medium' : 'Low';
      const report = {
        reportType: reportType || 'Other',
        description,
        location: form.address.trim(),
        priority,
        isAnonymous: resident ? form.anonymous : true,
      };
      let result;
      if (useRemoteUploads) {
        const uploads = await Promise.all(form.photos.map(({ file }) => uploadReportPhoto(file)));
        result = await apiRequest('/api/reports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...report, photoPathnames: uploads.map(({ pathname }) => pathname) }),
        });
      } else {
        const body = new FormData();
        body.append('report', JSON.stringify(report));
        form.photos.forEach((photo) => {
          body.append('photos', photo.file, photo.name);
        });
        result = await apiRequest('/api/reports', { method: 'POST', body });
      }
      setRecord(result.report);
      setLastSubmittedAt(Date.now());
      setPage('success');
      window.history.replaceState(null, '', '#report-success');
    } catch (error) {
      setErrors({ submit: error.message || t('features.reportUploadFailed') });
    } finally {
      setLoading(false);
    }
  };

  const locale = language === 'tl' ? 'fil-PH' : 'en-PH';

  return (
    <section className="feature-section" id="report">
      <div className="feature-container">
        {page === 'landing' && <>
          <div className="feature-heading">
            <h2>{t('features.report.title')}</h2>
            <p>{t('features.report.intro')}</p>
          </div>
          <div className="feature-alert warning" role="note">{t('features.report.urgentNote')} <a href="#ambulance">{t('features.navAmbulance')}</a></div>
          <h3 className="feature-subheading">{t('features.report.chooseType')}</h3>
          <div className="feature-category-grid">
            {reportCategories.map((item) => (
              <button type="button" className="feature-category-card" key={item.id} onClick={() => startReport(item.id)}>
                <strong>{t(`features.categories.${item.id}`)}</strong>
                <small>{language === 'tl' ? item.en : item.tl}</small>
              </button>
            ))}
          </div>
          <div className="feature-actions">
            <button type="button" className="feature-button primary" onClick={() => startReport()}>{t('features.report.formSubmit')}</button>
          </div>
        </>}

        {page === 'form' && <div className="feature-form-panel">
          <button type="button" className="feature-back" onClick={() => { setPage('landing'); window.history.replaceState(null, '', '#report'); }}>← {t('features.report.backToOptions')}</button>
          <div className="feature-heading compact"><h2>{t('features.report.formTitle')}</h2></div>
          <form onSubmit={submit} noValidate>
            <label className="feature-honeypot" aria-hidden="true">{t('features.report.honeypot')}<input tabIndex="-1" autoComplete="off" name="website" value={form.website} onChange={(event) => updateFormField('website', event.target.value)} /></label>
            <div className="feature-form-grid">
              <div className="feature-field feature-field-full">
                <label className="feature-label" htmlFor="report-category">{t('features.report.category')} *</label>
                <select id="report-category" className="feature-control" value={form.category || category} onChange={(event) => { updateFormField('category', event.target.value); setCategory(event.target.value); }} required>
                  <option value="">{t('features.all')}</option>
                  {reportCategories.map((item) => <option value={item.id} key={item.id}>{t(`features.categories.${item.id}`)}</option>)}
                </select>
                {errors.category && <span className="feature-error" role="alert">{errors.category}</span>}
              </div>
              {form.category === 'other' && <div className="feature-field feature-field-full">
                <label className="feature-label" htmlFor="report-other">{t('features.report.otherCategory')} *</label>
                <input id="report-other" className="feature-control" value={form.otherCategory} onChange={(event) => updateFormField('otherCategory', event.target.value)} />
                {errors.otherCategory && <span className="feature-error" role="alert">{errors.otherCategory}</span>}
              </div>}
              <fieldset className="feature-field feature-field-full feature-urgency-select">
                <legend className="feature-label">{t('features.report.urgency')} *</legend>
                <div className="feature-choice-row">
                  {reportUrgencies.map((level) => <label className={`feature-choice urgency-${level}`} key={level}>
                    <input type="radio" name="report-urgency" value={level} checked={form.urgency === level} onChange={() => updateFormField('urgency', level)} />
                    <span>{t(`features.${level === 'emergency' ? 'urgency_emergency' : level}`)}</span>
                  </label>)}
                </div>
              </fieldset>
              <div className="feature-field">
                <label className="feature-label" htmlFor="report-title">{t('features.report.titleLabel')} *</label>
                <input id="report-title" className="feature-control" value={form.title} maxLength="120" onChange={(event) => updateFormField('title', event.target.value)} required />
                {errors.title && <span className="feature-error" role="alert">{errors.title}</span>}
              </div>
              <div className="feature-field">
                <label className="feature-label" htmlFor="report-datetime">{t('features.report.occurredAt')} *</label>
                <input id="report-datetime" type="datetime-local" className="feature-control" value={form.occurredAt} onChange={(event) => updateFormField('occurredAt', event.target.value)} required />
                {errors.occurredAt && <span className="feature-error" role="alert">{errors.occurredAt}</span>}
              </div>
              <div className="feature-field feature-field-full">
                <label className="feature-label" htmlFor="report-description">{t('features.report.description')} *</label>
                <textarea id="report-description" className="feature-control" rows="5" minLength="20" value={form.description} onChange={(event) => updateFormField('description', event.target.value)} required />
                <small>{t('features.report.descriptionHint')}</small>
                {errors.description && <span className="feature-error" role="alert">{errors.description}</span>}
              </div>
              <div className="feature-field feature-field-full feature-photo-field">
                <h3 className="feature-subheading">{t('features.photoEvidence')}</h3>
                <PhotoPicker photos={form.photos} onChange={(photos) => updateFormField('photos', photos)} id="report-photos" />
                {errors.photos && <span className="feature-error" role="alert">{errors.photos}</span>}
              </div>
              <div className="feature-field feature-field-full">
                <label className="feature-label" htmlFor="report-address">{t('features.address')} *</label>
                <input id="report-address" className="feature-control" value={form.address} onChange={(event) => updateFormField('address', event.target.value)} required />
                <small>{t('features.report.addressHint')}</small>
                {errors.address && <span className="feature-error" role="alert">{errors.address}</span>}
              </div>
              {resident && <label className="feature-checkbox feature-field-full"><input type="checkbox" checked={form.anonymous} onChange={(event) => updateFormField('anonymous', event.target.checked)} /><span><strong>{t('features.report.anonymous')}</strong><small>{t('features.report.anonymousHelp')}</small></span></label>}
              {!resident && <p className="feature-field-full">{t('features.anonymousOnlyGuest')}</p>}
              {errors.cooldown && <p className="feature-error feature-field-full" role="alert">{errors.cooldown}</p>}
              {errors.submit && <p className="feature-error feature-field-full" role="alert">{errors.submit}</p>}
              <div className="feature-actions feature-field-full">
                <button className="feature-button primary" type="submit" disabled={loading}>{loading ? t('features.submitting') : t('features.report.formSubmit')}</button>
                <button className="feature-button secondary" type="button" onClick={clearForm}>{t('features.clearForm')}</button>
              </div>
            </div>
          </form>
        </div>}

        {page === 'success' && record && <div className="feature-success" aria-live="polite">
          <span className="feature-success-mark" aria-hidden="true">✓</span>
          <h2>{t('features.report.successTitle')}</h2>
          <p>{t('features.report.successIntro')}</p>
          <div className="feature-reference"><strong>{record.referenceNo}</strong><button className="feature-button secondary" type="button" onClick={copyTrackingNumber}>{t('features.copy')}</button></div>
          {copyMessage && <p role="status">{copyMessage}</p>}
          <div className="feature-summary"><h3>{t('features.report.summary')}</h3><p><strong>{t('features.report.category')}:</strong> {record.reportType}</p><p><strong>{t('features.address')}:</strong> {record.location}</p><p><strong>{t('features.status')}:</strong> {t(`features.${reportStatusKeys[record.status] || record.status}`)}</p><time>{new Date(record.submittedAt).toLocaleString(locale)}</time></div>
          <div className="feature-actions"><button className="feature-button primary" type="button" onClick={trackRecord}>{t('features.trackReport')}</button><button className="feature-button secondary" type="button" onClick={() => { setPage('landing'); window.history.replaceState(null, '', '#report'); }}>{t('features.submitAnother')}</button></div>
        </div>}
      </div>
    </section>
  );
}

export default ReportFeature;
