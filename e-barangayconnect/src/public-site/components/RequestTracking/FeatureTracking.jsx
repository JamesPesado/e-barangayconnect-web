import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../../shared/api';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';

function FeatureTracking({ initialReference = '' }) {
  const { t, language } = usePublicLanguage();
  const [reference, setReference] = useState(initialReference);
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const locale = language === 'tl' ? 'fil-PH' : 'en-PH';

  useEffect(() => {
    setReference(initialReference);
    setRecord(null);
    setError('');
    if (!initialReference) return;
    let active = true;
    setLoading(true);
    apiRequest(`/api/tracking/reports/${encodeURIComponent(initialReference.trim().toUpperCase())}`)
      .then((result) => { if (active) setRecord(result.record); })
      .catch((lookupError) => { if (active) setError(lookupError.message || t('features.invalidTracking')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [initialReference, t]);

  useEffect(() => {
    const handleTrack = (event) => {
      if (event.detail.type !== 'reports') return;
      setReference(event.detail.id || '');
      setRecord(null);
      setError('');
      if (event.detail.id) {
        setLoading(true);
        apiRequest(`/api/tracking/reports/${encodeURIComponent(event.detail.id.trim().toUpperCase())}`)
          .then((result) => setRecord(result.record))
          .catch((lookupError) => setError(lookupError.message || t('features.invalidTracking')))
          .finally(() => setLoading(false));
      }
    };
    window.addEventListener('ebc:track-feature', handleTrack);
    return () => window.removeEventListener('ebc:track-feature', handleTrack);
  }, [t]);

  const lookup = async (event) => {
    event.preventDefault();
    const normalizedReference = reference.trim().toUpperCase();
    setReference(normalizedReference);
    setLoading(true);
    setError('');
    setRecord(null);
    try {
      const result = await apiRequest(`/api/tracking/reports/${encodeURIComponent(normalizedReference)}`);
      setRecord(result.record);
    } catch (lookupError) {
      setError(lookupError.message || t('features.invalidTracking'));
    } finally {
      setLoading(false);
    }
  };
  const statusKey = (status) => ({
    Submitted: 'submitted',
    'Under review': 'review',
    Responding: 'responding',
    Resolved: 'resolved',
    Rejected: 'rejected',
  }[status] || status);

  return (
    <div className="feature-tracking-panel">
      <form className="feature-track-form" onSubmit={lookup}>
        <label className="feature-label" htmlFor="feature-track-reports">{t('tracking.referenceNumber')}</label>
        <div className="feature-track-row">
          <input id="feature-track-reports" className="feature-control" value={reference} onChange={(event) => setReference(event.target.value)} placeholder={t('tracking.referenceNumber')} required />
          <button className="feature-button primary" type="submit" disabled={loading || !reference.trim()}>{loading ? t('tracking.checking') : t('features.track')}</button>
        </div>
        {error && <p className="feature-error" role="alert">{error} <button type="button" className="resident-inline-button" onClick={lookup}>{t('features.retry')}</button></p>}
      </form>
      <div className="feature-tracking-result" aria-live="polite">
        {loading ? <p role="status">{t('features.recordLoading')}</p> : !record ? <p>{t('features.noReports')}</p> : <>
          <div className="feature-report-top"><strong>{record.referenceNo}</strong><span className={`feature-status status-${record.status.toLowerCase().replace(/\s+/g, '-')}`}>{t(`features.${statusKey(record.status)}`)}</span></div>
          <h3>{record.reportType}</h3>
          <p>{t('tracking.submittedDate')} {new Date(record.submittedAt).toLocaleDateString(locale)}</p>
          <h4>{t('features.status')}</h4>
          <ol className="feature-activity-list">{(record.statusHistory || []).map((item, index) => <li key={`${item.changedAt}-${index}`}>
            <time>{new Date(item.changedAt).toLocaleString(locale)}</time><strong>{t(`features.${statusKey(item.status)}`)}</strong>
          </li>)}</ol>
        </>}
      </div>
    </div>
  );
}

export default FeatureTracking;
