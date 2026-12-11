import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiDownload, apiRequest } from '../api/client';
import useAdminQuery from '../api/useAdminQuery';
import { useToast } from '../../shared/Toast';
import Icon from '../components/Icon';
import StatusBadge from '../components/StatusBadge';
import { formatDate } from '../utils';
import fieldConfig from '../../shared/document-request-fields.json';
import { canonicalDocumentRequestStatus } from '../../shared/documentRequestStatus';

const pageSize = 8;
const documentTypes = [
  'Barangay Clearance',
  'Indigency Certificate',
  'Business Clearance',
  'Solo Parent Certificate',
  'Good Moral Certificate',
  'Certificate of Residency',
];
const requestStatuses = ['Pending', 'Processing', 'Ready for Release', 'Released', 'Rejected'];

function RequestsPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(params.get('q') || '');
  const [status, setStatus] = useState(params.get('status') || 'All');
  const [documentType, setDocumentType] = useState(params.get('documentType') || 'All');
  const [fromDate, setFromDate] = useState(params.get('from') || '');
  const [toDate, setToDate] = useState(params.get('to') || '');
  const [page, setPage] = useState(Math.max(1, Number(params.get('page')) || 1));
  const [selectedId, setSelectedId] = useState(params.get('open') || '');
  const [note, setNote] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showReject, setShowReject] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [idPreviewUrl, setIdPreviewUrl] = useState('');
  const [showIdPreview, setShowIdPreview] = useState(false);
  const [feeValue, setFeeValue] = useState('');
  const [orNumberValue, setOrNumberValue] = useState('');
  const [idVerificationConfirmed, setIdVerificationConfirmed] = useState(false);
  const [printSettings, setPrintSettings] = useState({});
  const [savingPrintSettings, setSavingPrintSettings] = useState(false);
  const { notify } = useToast();
  const previousTotal = useRef(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setQuery(params.get('q') || '');
    setStatus(canonicalDocumentRequestStatus(params.get('status') || 'All'));
    setDocumentType(params.get('documentType') || 'All');
    setFromDate(params.get('from') || '');
    setToDate(params.get('to') || '');
    setPage(Math.max(1, Number(params.get('page')) || 1));
    setSelectedId(params.get('open') || '');
  }, [params]);

  const filterParams = useMemo(() => {
    const values = new URLSearchParams();
    if (debouncedQuery) values.set('q', debouncedQuery);
    if (status !== 'All') values.set('status', status);
    if (documentType !== 'All') values.set('documentType', documentType);
    if (fromDate) values.set('from', fromDate);
    if (toDate) values.set('to', toDate);
    return values;
  }, [debouncedQuery, status, documentType, fromDate, toDate]);
  const listParams = new URLSearchParams(filterParams);
  listParams.set('page', String(page));
  const listQuery = useAdminQuery(`/api/admin/requests?${listParams.toString()}`);
  const detailQuery = useAdminQuery(
    selectedId ? `/api/admin/requests/${encodeURIComponent(selectedId)}` : null,
    { enabled: Boolean(selectedId), polling: false },
  );
  const settingsQuery = useAdminQuery('/api/admin/settings/document-templates', { polling: false });
  const records = listQuery.data?.requests || [];
  const total = listQuery.data?.total || 0;
  const totalPages = Math.max(1, listQuery.data?.totalPages || 1);
  const selectedRequest = detailQuery.data?.request || records.find((request) => request._id === selectedId);
  const certificateStatuses = settingsQuery.data?.settings?.certificateStatuses || ['Ready for Release', 'Released'];
  const canPrintCertificate = (request) => certificateStatuses
    .map(canonicalDocumentRequestStatus)
    .includes(canonicalDocumentRequestStatus(request?.status));

  useEffect(() => {
    if (!settingsQuery.data) return;
    setPrintSettings({
      logoUrl: settingsQuery.data.settings?.logoUrl || '',
      punongBarangayName: settingsQuery.data.settings?.punongBarangayName || '',
      certificateStatuses: (settingsQuery.data.settings?.certificateStatuses || ['Ready for Release', 'Released']).join(', '),
    });
  }, [settingsQuery.data]);

  useEffect(() => {
    setFeeValue(selectedRequest?.fee ?? '');
    setOrNumberValue(selectedRequest?.orNumber || '');
  }, [selectedRequest?._id, selectedRequest?.fee, selectedRequest?.orNumber]);

  useEffect(() => {
    setIdVerificationConfirmed(false);
  }, [selectedRequest?._id, selectedRequest?.status]);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setIdPreviewUrl('');
    if (!selectedId || !selectedRequest?.idAttachment) return () => { active = false; };
    apiDownload(`/api/attachments/requests/${encodeURIComponent(selectedId)}`)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setIdPreviewUrl(objectUrl);
      })
      .catch((error) => {
        if (active) notify(error.message || 'Could not load the sensitive ID attachment.', 'error');
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedId, selectedRequest?.idAttachment, notify]);

  const updateParams = useCallback((nextPage = 1, openId = '') => {
    const next = new URLSearchParams(filterParams);
    next.set('page', String(nextPage));
    if (openId) next.set('open', openId);
    setParams(next, { replace: true });
  }, [filterParams, setParams]);
  useEffect(() => {
    if (!listQuery.data) return;
    if (previousTotal.current !== null && total > previousTotal.current && page > 1) {
      setPage(1);
      updateParams(1, selectedId);
    }
    previousTotal.current = total;
  }, [listQuery.data, page, selectedId, total, updateParams]);
  const refreshRequests = () => {
    if (page !== 1) {
      setPage(1);
      updateParams(1, selectedId);
    } else {
      listQuery.refresh();
    }
    detailQuery.refresh();
  };
  const clearFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setStatus('All');
    setDocumentType('All');
    setFromDate('');
    setToDate('');
    setPage(1);
    setParams({}, { replace: true });
  };
  const openRequest = (request) => {
    setSelectedId(request._id);
    setNote('');
    setRejectionReason('');
    setShowReject(false);
    updateParams(page, request._id);
  };
  const closeDrawer = () => {
    setSelectedId('');
    setShowReject(false);
    updateParams(page);
  };
  const saveStatus = async (request, nextStatus, extra = {}) => {
    setSaving(true);
    try {
      await apiRequest(`/api/admin/requests/${encodeURIComponent(request._id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, note, ...extra }),
      });
      notify(`${request.referenceNo}: ${nextStatus}.`);
      setNote('');
      setRejectionReason('');
      setShowReject(false);
      listQuery.refresh();
      detailQuery.refresh();
    } catch (error) {
      notify(error.message || 'Could not update this request.', 'error');
    } finally {
      setSaving(false);
    }
  };
  const releaseRequest = async (request) => {
    if (!idVerificationConfirmed) return;
    if (!window.confirm(`Confirm release of ${request.documentType} to ${request.resident?.fullName || 'this resident'}?`)) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/requests/${encodeURIComponent(request._id)}/release`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note, idVerificationConfirmed: true }),
      });
      notify(`${request.referenceNo} released.`);
      setNote('');
      setIdVerificationConfirmed(false);
      listQuery.refresh();
      detailQuery.refresh();
    } catch (error) {
      notify(error.message || 'Could not release this request.', 'error');
    } finally {
      setSaving(false);
    }
  };
  const rejectRequest = (event) => {
    event.preventDefault();
    if (!selectedRequest || !rejectionReason.trim()) return;
    saveStatus(selectedRequest, 'Rejected', { rejectionReason: rejectionReason.trim() });
  };
  const savePaymentDetails = async (event) => {
    event.preventDefault();
    if (!selectedRequest) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/requests/${encodeURIComponent(selectedRequest._id)}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fee: feeValue === '' ? null : Number(feeValue), orNumber: orNumberValue }),
      });
      notify('Fee and OR number saved.');
      detailQuery.refresh();
    } catch (error) {
      notify(error.message || 'Could not save payment details.', 'error');
    } finally {
      setSaving(false);
    }
  };
  const saveSettings = async (event) => {
    event.preventDefault();
    setSavingPrintSettings(true);
    try {
      await apiRequest('/api/admin/settings/document-templates/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...printSettings,
          certificateStatuses: printSettings.certificateStatuses.split(',').map((value) => value.trim()).filter(Boolean),
        }),
      });
      notify('Certificate settings saved.');
      settingsQuery.refresh();
    } catch (error) {
      notify(error.message || 'Could not save certificate settings.', 'error');
    } finally {
      setSavingPrintSettings(false);
    }
  };
  const openPrint = async (request, mode = 'summary') => {
    if (mode === 'certificate' && !canPrintCertificate(request)) {
      notify('Certificate printing is available only for eligible request statuses.', 'error');
      return;
    }
    const applicant = request.applicantDetails || {};
    const isEmailAddress = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
    const nameParts = [applicant.firstName, applicant.middleName, applicant.lastName]
      .filter((name) => name && !isEmailAddress(name));
    const hasName = nameParts.length || [applicant.fullName, request.resident?.fullName].some((name) => name && !isEmailAddress(name));
    const hasAddress = applicant.address || applicant.houseStreet || request.resident?.address;
    if (mode === 'certificate' && (!hasAddress || !hasName || !request.purpose?.trim())) {
      notify('A full name, address, and purpose are required before printing a certificate.', 'error');
      return;
    }
    const preview = window.open('about:blank', '_blank');
    if (!preview) {
      notify('Allow pop-ups to open the print preview.', 'error');
      return;
    }
    try {
      preview.document.title = 'Preparing print preview';
      preview.document.body.textContent = 'Preparing print preview…';
      const blob = await apiDownload(`/api/admin/requests/${encodeURIComponent(request._id)}/print?mode=${encodeURIComponent(mode)}`);
      const url = URL.createObjectURL(blob);
      preview.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 120000);
      detailQuery.refresh();
    } catch (error) {
      preview.close();
      notify(error.message || 'Could not prepare print preview.', 'error');
    }
  };
  const exportCsv = async () => {
    setExporting(true);
    try {
      const suffix = filterParams.toString();
      const blob = await apiDownload(`/api/admin/requests/export${suffix ? `?${suffix}` : ''}`);
      const objectUrl = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = objectUrl;
      link.download = 'document-requests.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      notify('CSV export downloaded.');
    } catch (error) {
      notify(error.message || 'Could not export requests.', 'error');
    } finally {
      setExporting(false);
    }
  };
  const setFilter = (setter, value) => {
    setter(value);
    setPage(1);
  };
  const firstItem = total ? (page - 1) * pageSize + 1 : 0;
  const lastItem = Math.min(page * pageSize, total);
  const hasFilters = Boolean(debouncedQuery || status !== 'All' || documentType !== 'All' || fromDate || toDate);
  const displayValue = (value) => value === undefined || value === null || value === '' ? '—' : String(value);

  return (
    <div className="admin-page">
      <section className="admin-panel">
        <details>
          <summary className="admin-panel-heading">Certificate print settings</summary>
          {settingsQuery.error && <p className="admin-query-error" role="alert">{settingsQuery.error} <button type="button" className="admin-text-button" onClick={settingsQuery.refresh}>Retry</button></p>}
          <form className="request-payment-form" onSubmit={saveSettings}>
            <h3>Print settings and eligibility</h3>
            {[
              ['logoUrl', 'Logo URL (HTTPS or site-relative path)'],
              ['punongBarangayName', 'Punong Barangay printed name'],
              ['certificateStatuses', 'Statuses eligible for certificate printing (comma-separated)'],
            ].map(([key, label]) => <label className="admin-label" htmlFor={`print-setting-${key}`} key={key}>{label}<input id={`print-setting-${key}`} className="admin-input" value={printSettings[key] || ''} onChange={(event) => setPrintSettings((current) => ({ ...current, [key]: event.target.value }))} maxLength="500" /></label>)}
            <button type="submit" className="admin-button primary" disabled={savingPrintSettings}>{savingPrintSettings ? 'Saving…' : 'Save barangay print settings'}</button>
          </form>
          <p className="admin-cell-sub">All document types use the same one-page certificate layout. Previously saved custom templates are no longer used for print or PDF.</p>
        </details>
      </section>
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><h2>Document requests</h2></div>
          <div className="admin-heading-actions"><button type="button" className="admin-button" onClick={refreshRequests}>Refresh</button><button type="button" className="admin-button" onClick={exportCsv} disabled={exporting}>{exporting ? 'Exporting…' : 'Export CSV'}</button></div>
        </div>
        <div className="admin-filter-bar">
          <input className="admin-input" type="search" aria-label="Search requests" placeholder="Search reference or resident" value={query} onChange={(event) => setFilter(setQuery, event.target.value)} />
          <select className="admin-input" aria-label="Filter by status" value={status} onChange={(event) => setFilter(setStatus, event.target.value)}>
            <option value="All">All statuses</option>{requestStatuses.map((value) => <option value={value} key={value}>{value}</option>)}
          </select>
          <select className="admin-input" aria-label="Filter by document" value={documentType} onChange={(event) => setFilter(setDocumentType, event.target.value)}>
            <option value="All">All documents</option>{documentTypes.map((value) => <option value={value} key={value}>{value}</option>)}
          </select>
          <label className="admin-date-filter">From<input className="admin-input" type="date" value={fromDate} onChange={(event) => setFilter(setFromDate, event.target.value)} /></label>
          <label className="admin-date-filter">To<input className="admin-input" type="date" value={toDate} onChange={(event) => setFilter(setToDate, event.target.value)} /></label>
        </div>
        {listQuery.error && <p className="admin-query-error" role="alert">{listQuery.error} <button type="button" className="admin-text-button" onClick={listQuery.refresh}>Retry</button></p>}
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead><tr><th>Reference</th><th>Resident</th><th>Document</th><th>Purpose</th><th>Submitted</th><th>Status</th><th>Waiting</th><th>Action</th></tr></thead>
            <tbody>
              {records.map((request) => <tr key={request._id}>
                <td className="admin-reference">{request.referenceNo}</td>
                <td>{request.applicantDetails?.fullName || request.resident?.fullName || 'Resident'}<small className="admin-cell-sub">{request.resident?.residentId}</small></td>
                <td>{request.documentType}</td><td>{request.purpose}</td><td>{formatDate(request.submittedAt)}</td><td><StatusBadge status={canonicalDocumentRequestStatus(request.status)} /></td>
                <td>{['Pending', 'Processing'].includes(canonicalDocumentRequestStatus(request.status)) ? `${request.waitingDays || 0}d` : '—'}</td>
                <td><div className="admin-row-actions"><button type="button" className="admin-icon-button" aria-label={`Print certificate for ${request.referenceNo}`} title={canPrintCertificate(request) ? 'Print certificate' : 'Available only when Ready for Release or Released'} disabled={!canPrintCertificate(request)} onClick={() => openPrint(request, 'certificate')}><Icon name="print" /></button><button type="button" className="admin-button small" onClick={() => openRequest(request)}>View</button></div></td>
              </tr>)}
              {listQuery.loading && !listQuery.data && <tr><td className="admin-empty-cell" colSpan="8" role="status">Loading document requests…</td></tr>}
              {!listQuery.loading && !listQuery.error && !records.length && <tr><td className="admin-empty-cell" colSpan="8">{hasFilters ? <>No requests match these filters. <button type="button" className="admin-text-button" onClick={clearFilters}>Clear filters</button></> : 'No document requests yet'}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="admin-pagination">
          <span>{firstItem ? `${firstItem}–${lastItem} of ${total} requests` : `0 of ${total} requests`}</span>
          <div><button type="button" className="admin-button small" disabled={page <= 1} onClick={() => { const nextPage = page - 1; setPage(nextPage); updateParams(nextPage); }}>Previous</button><span>Page {page} of {totalPages}</span><button type="button" className="admin-button small" disabled={page >= totalPages} onClick={() => { const nextPage = page + 1; setPage(nextPage); updateParams(nextPage); }}>Next</button></div>
        </div>
      </section>

      {selectedId && <div className="admin-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}>
        <aside className="admin-drawer" role="dialog" aria-modal="true" aria-labelledby="request-detail-title">
          <div className="admin-drawer-head">
            <div><p className="admin-eyebrow">{selectedRequest?.referenceNo || selectedId}</p><h2 id="request-detail-title">Document request</h2></div>
            <button type="button" className="admin-icon-button" aria-label="Close request details" onClick={closeDrawer}><Icon name="close" /></button>
          </div>
          <div className="admin-drawer-content">
            {detailQuery.loading && !selectedRequest && <p className="admin-empty" role="status">Loading request details…</p>}
            {detailQuery.error && <p className="admin-query-error" role="alert">{detailQuery.error} <button type="button" className="admin-text-button" onClick={detailQuery.refresh}>Retry</button></p>}
            {selectedRequest && <>
              <div className="admin-drawer-summary"><strong>{selectedRequest.applicantDetails?.fullName || selectedRequest.resident?.fullName || 'Resident'}</strong><StatusBadge status={canonicalDocumentRequestStatus(selectedRequest.status)} /></div>
              <h3>Personal Information</h3>
              <dl className="admin-detail-list">
                <dt>Resident ID</dt><dd>{displayValue(selectedRequest.resident?.residentId)}</dd>
                {fieldConfig.baseFields.map((field) => <React.Fragment key={field.key}>
                  <dt>{field.label}</dt><dd>{displayValue(selectedRequest.applicantDetails?.[field.key])}</dd>
                </React.Fragment>)}
                <dt>Full name</dt><dd>{displayValue(selectedRequest.applicantDetails?.fullName || selectedRequest.resident?.fullName)}</dd>
                <dt>Age</dt><dd>{displayValue(selectedRequest.applicantDetails?.age)}</dd>
                <dt>Complete address</dt><dd>{displayValue(selectedRequest.applicantDetails?.address || selectedRequest.applicantDetails?.houseStreet || selectedRequest.resident?.address)}</dd>
              </dl>
              <h3>Request Details</h3>
              <dl className="admin-detail-list">
                <dt>Document</dt><dd>{selectedRequest.documentType}</dd>
                <dt>Purpose</dt><dd>{selectedRequest.purpose}</dd>
                <dt>Submitted</dt><dd>{formatDate(selectedRequest.submittedAt)}</dd>
                <dt>Status</dt><dd>{canonicalDocumentRequestStatus(selectedRequest.status)}</dd>
                <dt>ID verification</dt><dd>{selectedRequest.idVerifiedAt
                  ? `Verified by ${selectedRequest.idVerifiedBy?.fullName || 'Admin'} · ${formatDate(selectedRequest.idVerifiedAt)}`
                  : 'Not verified'}</dd>
              </dl>
              {(fieldConfig.documentFields[selectedRequest.documentType] || []).length > 0 && <>
                <h3>Document-specific Details</h3>
                <dl className="admin-detail-list">
                  {(fieldConfig.documentFields[selectedRequest.documentType] || []).map((field) => <React.Fragment key={field.key}>
                    <dt>{field.label}</dt><dd>{displayValue(selectedRequest.documentDetails?.[field.key])}</dd>
                  </React.Fragment>)}
                </dl>
              </>}
              <h3>Valid ID <small>(Sensitive personal data — staff access only)</small></h3>
              {selectedRequest.idAttachment
                ? idPreviewUrl
                  ? <button type="button" className="request-id-thumbnail" onClick={() => setShowIdPreview(true)} aria-label="Enlarge resident ID image"><img src={idPreviewUrl} alt="Sensitive resident government ID" /></button>
                  : <p className="admin-empty" role="status">Loading protected ID attachment…</p>
                : <p className="admin-empty">No ID uploaded</p>}
              <h3>Fee / OR number</h3>
              <form className="request-payment-form" onSubmit={savePaymentDetails}>
                <label className="admin-label" htmlFor="request-fee">Fee (PHP)</label>
                <input id="request-fee" className="admin-input" type="number" min="0" step="0.01" value={feeValue} onChange={(event) => setFeeValue(event.target.value)} />
                <label className="admin-label" htmlFor="request-or-number">OR number</label>
                <input id="request-or-number" className="admin-input" value={orNumberValue} maxLength="80" onChange={(event) => setOrNumberValue(event.target.value)} />
                <button type="submit" className="admin-button small" disabled={saving}>{saving ? 'Saving…' : 'Save fee / OR'}</button>
              </form>
              <p className="admin-cell-sub">Printed {selectedRequest.printedCount || 0} time(s){selectedRequest.latestPrint ? `, last by ${selectedRequest.latestPrint.printedBy?.fullName || 'Staff'} on ${formatDate(selectedRequest.latestPrint.printedAt)}` : ''}.</p>
              {selectedRequest.rejectionReason && <p><strong>Rejection reason:</strong> {selectedRequest.rejectionReason}</p>}
              <h3>Status history</h3>
              {selectedRequest.statusHistory?.length
                ? <ol className="admin-timeline">{selectedRequest.statusHistory.slice().reverse().map((entry, index) => <li key={`${entry.changedAt}-${index}`}><span className="admin-timeline-dot" /><strong>{canonicalDocumentRequestStatus(entry.status)}</strong>{entry.note && <span>{entry.note}</span>}<small>{entry.changedBy?.fullName || 'System'} · {formatDate(entry.changedAt)}</small></li>)}</ol>
                : <p className="admin-empty">No status history yet.</p>}
              {['Pending', 'Processing'].includes(canonicalDocumentRequestStatus(selectedRequest.status)) && <label className="admin-label" htmlFor="request-review-note">Review note</label>}
              {['Pending', 'Processing'].includes(canonicalDocumentRequestStatus(selectedRequest.status)) && <textarea id="request-review-note" className="admin-input" rows="3" value={note} onChange={(event) => setNote(event.target.value)} />}
              {canonicalDocumentRequestStatus(selectedRequest.status) === 'Ready for Release' && <>
                <label className="admin-label" htmlFor="request-release-note">Release note</label>
                <textarea id="request-release-note" className="admin-input" rows="3" value={note} onChange={(event) => setNote(event.target.value)} />
                <label className="admin-id-verify">
                  <input type="checkbox" checked={idVerificationConfirmed} onChange={(event) => setIdVerificationConfirmed(event.target.checked)} disabled={saving} />
                  <span>I confirm I verified the resident&apos;s ID online or at the barangay hall.</span>
                </label>
              </>}
              <div className="admin-drawer-actions">
                <button type="button" className="admin-button" onClick={() => openPrint(selectedRequest, 'summary')}>Print Request Summary</button>
                <button type="button" className="admin-button primary" onClick={() => openPrint(selectedRequest, 'certificate')} disabled={!canPrintCertificate(selectedRequest)} title={canPrintCertificate(selectedRequest) ? 'Print certificate' : 'Available only when Ready for Release or Released'}><Icon name="print" /> Print certificate</button>
                {canonicalDocumentRequestStatus(selectedRequest.status) === 'Pending' && <button type="button" className="admin-button primary" disabled={saving} onClick={() => saveStatus(selectedRequest, 'Processing')}>{saving ? 'Saving…' : 'Start processing'}</button>}
                {canonicalDocumentRequestStatus(selectedRequest.status) === 'Processing' && <button type="button" className="admin-button primary" disabled={saving} onClick={() => saveStatus(selectedRequest, 'Ready for Release')}>{saving ? 'Saving…' : 'Mark ready for release'}</button>}
                {canonicalDocumentRequestStatus(selectedRequest.status) === 'Ready for Release' && <button type="button" className="admin-button primary" disabled={saving || !idVerificationConfirmed} onClick={() => releaseRequest(selectedRequest)}>{saving ? 'Saving…' : 'Release'}</button>}
                {['Pending', 'Processing', 'Ready for Release'].includes(canonicalDocumentRequestStatus(selectedRequest.status)) && <button type="button" className="admin-button danger" disabled={saving} onClick={() => setShowReject((shown) => !shown)}>Reject</button>}
              </div>
              {showReject && <form className="admin-reject-form" onSubmit={rejectRequest}>
                <label className="admin-label" htmlFor="request-rejection-reason">Rejection reason</label>
                <textarea id="request-rejection-reason" className="admin-input" rows="3" value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} required />
                <button type="submit" className="admin-button danger" disabled={saving || !rejectionReason.trim()}>{saving ? 'Saving…' : 'Confirm rejection'}</button>
              </form>}
            </>}
          </div>
        </aside>
      </div>}
      {showIdPreview && idPreviewUrl && <div className="admin-photo-viewer-backdrop" role="dialog" aria-modal="true" aria-label="Sensitive ID preview" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowIdPreview(false); }}>
        <div className="admin-photo-viewer">
          <header><span>Sensitive resident ID</span><button type="button" className="admin-icon-button" aria-label="Close ID preview" onClick={() => setShowIdPreview(false)}><Icon name="close" /></button></header>
          <div className="admin-photo-viewer-image"><img src={idPreviewUrl} alt="Enlarged government-issued ID" /></div>
        </div>
      </div>}
    </div>
  );
}

export default RequestsPage;
