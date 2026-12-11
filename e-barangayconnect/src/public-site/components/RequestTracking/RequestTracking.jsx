import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../../../shared/api';
import { useResidentAuth } from '../../../shared/context/ResidentAuthContext';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';
import { canonicalDocumentRequestStatus } from '../../../shared/documentRequestStatus';
import FeatureTracking from './FeatureTracking';
import './RequestTracking.css';

const requestStages = ['Pending', 'Processing', 'Ready for Release', 'Released'];
const statusKeys = {
  Pending: 'pending',
  Processing: 'processing',
  'Under review': 'processing',
  'Ready for Release': 'readyForRelease',
  'Ready for pickup': 'readyForRelease',
  Released: 'released',
  Rejected: 'rejected',
};

function dateLabel(value, locale) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(value));
}

function RequestTracking() {
  const { language, t } = usePublicLanguage();
  const { resident } = useResidentAuth();
  const residentId = resident?._id || '';
  const residentIdRef = useRef(residentId);
  const [reference, setReference] = useState('');
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('documents');
  const [featureReference, setFeatureReference] = useState('');
  const [myRequests, setMyRequests] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const locale = language === 'tl' ? 'fil-PH' : 'en-PH';

  const loadMine = useCallback(async () => {
    if (!resident) {
      setMyRequests([]);
      setListLoading(false);
      setListError('');
      return;
    }
    const requestedBy = resident._id;
    setListLoading(true);
    try {
      const result = await apiRequest('/api/requests/mine');
      if (residentIdRef.current !== requestedBy) return;
      const fetchedRequests = result.requests || [];
      setMyRequests((current) => [
        ...fetchedRequests,
        ...current.filter((item) => !fetchedRequests.some((fetched) => fetched.referenceNo === item.referenceNo)),
      ]);
      setListError('');
    } catch (loadError) {
      if (residentIdRef.current !== requestedBy) return;
      setListError(loadError.message || t('request.requestMineError'));
    } finally {
      if (residentIdRef.current === requestedBy) setListLoading(false);
    }
  }, [resident, t]);

  useEffect(() => {
    if (residentIdRef.current === residentId) return;
    residentIdRef.current = residentId;
    setMyRequests([]);
    setRequest(null);
    setReference('');
    setError('');
  }, [residentId]);

  useEffect(() => {
    loadMine();
    if (!resident) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadMine();
    }, 20000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadMine();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadMine, resident]);

  useEffect(() => {
    const handleFeatureTrack = (event) => {
      setReference(event.detail.id || '');
      if (event.detail.type === 'documents') {
        setActiveTab('documents');
        setRequest(null);
        document.getElementById('track-request')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (event.detail.type === 'reports') {
        setFeatureReference(event.detail.id || '');
        setActiveTab(event.detail.type);
      }
    };
    window.addEventListener('ebc:track-feature', handleFeatureTrack);
    return () => window.removeEventListener('ebc:track-feature', handleFeatureTrack);
  }, []);

  useEffect(() => {
    const handleRequestSubmitted = (event) => {
      const submittedRequest = event.detail?.request;
      if (!submittedRequest?.referenceNo || event.detail?.residentId !== residentIdRef.current) return;
      setMyRequests((current) => [
        submittedRequest,
        ...current.filter((item) => item.referenceNo !== submittedRequest.referenceNo),
      ]);
      setListError('');
    };
    window.addEventListener('ebc:document-request-submitted', handleRequestSubmitted);
    return () => window.removeEventListener('ebc:document-request-submitted', handleRequestSubmitted);
  }, []);

  const lookup = async (event) => {
    event.preventDefault();
    setError('');
    setRequest(null);
    setLoading(true);
    const normalizedReference = reference.trim().toUpperCase();
    setReference(normalizedReference);
    try {
      const result = await apiRequest(`/api/tracking/requests/${encodeURIComponent(normalizedReference)}`);
      setRequest(result.record);
    } catch (lookupError) {
      setError(lookupError.status === 404
        ? "We couldn't find that reference number. Please check and try again."
        : lookupError.code === 'INVALID_RESPONSE' || lookupError.code === 'INVALID_JSON'
          ? "We couldn't find that reference number. Please check and try again."
          : lookupError.message || t('tracking.lookupError'));
    } finally {
      setLoading(false);
    }
  };
  const privateRequest = useMemo(() => myRequests.find((item) => item.referenceNo === request?.referenceNo), [myRequests, request]);
  const displayRequest = privateRequest || request;
  const canonicalStatus = canonicalDocumentRequestStatus(displayRequest?.status);
  const stageIndex = requestStages.indexOf(canonicalStatus);
  const openFeature = (type) => {
    setFeatureReference('');
    setActiveTab(type);
  };
  const openAuth = () => window.dispatchEvent(new CustomEvent('ebc:open-auth', { detail: 'login' }));
  const statusName = (status) => t(`tracking.${statusKeys[status] || statusKeys[canonicalDocumentRequestStatus(status)] || 'pending'}`);

  return (
    <section className="tracking-section" id="track-request">
      <div className="tracking-container">
        <div className="tracking-intro">
          <span className="tracking-eyebrow">{t('tracking.eyebrow')}</span>
          <h2>{t('tracking.title')}</h2>
          <p>{t('tracking.description')}</p>
        </div>
        <div className="feature-track-tabs" role="tablist" aria-label={t('tracking.title')}>
          {['documents', 'reports'].map((tab) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} onClick={() => openFeature(tab)}>{t(`features.trackingTabs.${tab}`)}</button>)}
        </div>
        {activeTab === 'documents' ? <>
          <div className="tracking-layout">
            {resident ? <form className="tracking-card tracking-search" onSubmit={lookup}>
              <h3 className="tracking-section-title">{t('tracking.lookupTitle')}</h3>
              <label htmlFor="tracking-reference">{t('tracking.referenceNumber')}</label>
              <input id="tracking-reference" value={reference} onChange={(event) => setReference(event.target.value)} placeholder={t('tracking.referenceNumber')} required />
              <button type="submit" className="tracking-primary-button" disabled={loading || !reference.trim()}>{loading ? t('tracking.checking') : <><span aria-hidden="true">⌕</span> {t('tracking.track')}</>}</button>
              {error && <p className="tracking-error" role="alert">{error}</p>}
              <p className="tracking-privacy-note">{t('tracking.noPersonalDataLookup')}</p>
            </form> : <div className="tracking-card tracking-search"><h3 className="tracking-section-title">{t('tracking.lookupTitle')}</h3><p>{t('tracking.loginToSeeRequests')} <button type="button" className="resident-inline-button" onClick={openAuth}>{t('auth.login')}</button></p></div>}
            <div className="tracking-card tracking-result" aria-live="polite">
              {loading ? <div className="tracking-skeleton" role="status" aria-label={t('tracking.loadingRequest')}><span /><span /><span /><span /></div>
                : !displayRequest ? <div className="tracking-empty"><span aria-hidden="true">⌕</span><strong>{t('tracking.noRequest')}</strong><p>{t('tracking.noRequestDescription')}</p></div>
                  : <>
                    <div className="tracking-request-heading"><div>
                      <small>{displayRequest.referenceNo}</small>
                      <h3>{displayRequest.documentType}</h3>
                      <p>{t('tracking.submittedDate')} {dateLabel(displayRequest.submittedAt, locale)}</p>
                      {privateRequest && <p>{privateRequest.purpose}</p>}
                    </div><span className={`tracking-badge request-${canonicalStatus.toLowerCase().replace(/\s+/g, '-')}`}>{statusName(displayRequest.status)}</span></div>
                    <h3 className="tracking-section-title">{t('tracking.progress')}</h3>
                    <ol className="tracking-stepper">{requestStages.map((stage, index) => {
                      const complete = canonicalStatus === 'Released' || (stageIndex >= 0 && index < stageIndex);
                      const active = stage === canonicalStatus;
                      return <li key={stage} className={`${complete ? 'complete' : ''} ${active ? 'active' : ''}`}>
                        <span className="tracking-step-dot">{complete ? '✓' : active ? '•' : ''}</span>
                        <div><strong>{statusName(stage)}</strong><small>{complete ? t('tracking.complete') : active ? t('tracking.inProgress') : t('tracking.pending')}</small></div>
                      </li>;
                    })}</ol>
                    {displayRequest.status === 'Rejected' && displayRequest.rejectionReason && <p className="tracking-error">{t('request.rejectedReason')}: {displayRequest.rejectionReason}</p>}
                    {privateRequest && <><h3 className="tracking-section-title tracking-history-title">{t('tracking.activity')}</h3>
                      {privateRequest.statusHistory?.length ? <ol className="tracking-activity">
                        {privateRequest.statusHistory.slice().reverse().map((entry, index) => <li key={`${entry.changedAt}-${index}`}>
                          <time>{new Date(entry.changedAt).toLocaleString(locale)}</time>
                          <span><strong>{statusName(entry.status)}</strong>{entry.changedBy?.fullName ? ` · ${entry.changedBy.fullName}` : ''}{entry.note ? ` · ${entry.note}` : ''}</span>
                        </li>)}
                      </ol> : <p>{t('tracking.noHistory')}</p>}
                    </>}
                  </>}
            </div>
          </div>

          <section className="tracking-card resident-request-list">
            <h3 className="tracking-section-title">{t('tracking.myRequests')}</h3>
            {!resident ? <p>{t('tracking.loginToSeeRequests')} <button type="button" className="resident-inline-button" onClick={openAuth}>{t('auth.login')}</button></p>
              : listError ? <p className="tracking-error" role="alert">{listError} <button type="button" className="resident-inline-button" onClick={loadMine}>{t('features.retry')}</button></p>
                : listLoading && !myRequests.length ? <p role="status">{t('features.recordLoading')}</p>
                  : !myRequests.length ? <p>{t('tracking.noRequests')}</p>
                    : <div className="resident-list">{myRequests.map((item) => <button type="button" className={`resident-list-item${privateRequest?._id === item._id ? ' active' : ''}`} key={item._id} onClick={() => {
                      setRequest(item);
                      setReference(item.referenceNo);
                      document.querySelector('.tracking-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}>
                      <small>{item.referenceNo}</small>
                      <strong>{item.documentType}</strong>
                      <span className={`tracking-badge request-${canonicalDocumentRequestStatus(item.status).toLowerCase().replace(/\s+/g, '-')}`}>{statusName(item.status)}</span>
                    </button>)}</div>}
          </section>
        </> : <FeatureTracking initialReference={featureReference} />}
      </div>
    </section>
  );
}

export default RequestTracking;
