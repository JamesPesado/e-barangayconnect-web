import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import useAdminQuery from '../api/useAdminQuery';
import { useToast } from '../../shared/Toast';
import Icon from '../components/Icon';
import StatusBadge from '../components/StatusBadge';
import { formatDate } from '../utils';

const reportTypes = [
  'Crime / suspicious activity',
  'Damaged road',
  'Flooding / clogged drainage',
  'Fire / hazard',
  'Disturbance',
  'Damaged post / streetlight',
  'Stray animal',
  'Garbage / cleanliness',
  'Other',
];
const reportStatuses = ['Submitted', 'Under review', 'Responding', 'Resolved', 'Rejected'];

function ReportsPage() {
  const [typeFilter, setTypeFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [photosFilter, setPhotosFilter] = useState('');
  const [selectedId, setSelectedId] = useState(() => new URLSearchParams(window.location.search).get('open') || '');
  const [nextStatus, setNextStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [viewerPhoto, setViewerPhoto] = useState('');
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const filters = new URLSearchParams();
  if (typeFilter) filters.set('reportType', typeFilter);
  if (priorityFilter) filters.set('priority', priorityFilter);
  if (statusFilter) filters.set('status', statusFilter);
  if (photosFilter) filters.set('photos', photosFilter);
  const suffix = filters.toString();
  const listQuery = useAdminQuery(`/api/admin/reports${suffix ? `?${suffix}` : ''}`);
  const reports = listQuery.data?.reports || [];
  const detailQuery = useAdminQuery(
    selectedId ? `/api/admin/reports/${encodeURIComponent(selectedId)}` : null,
    { enabled: Boolean(selectedId), polling: false },
  );
  const selectedReport = detailQuery.data?.report || reports.find((report) => report._id === selectedId);
  const statusChanged = Boolean(selectedReport && nextStatus !== selectedReport.status);

  useEffect(() => {
    const urlId = new URLSearchParams(location.search).get('open') || '';
    if (urlId !== selectedId) setSelectedId(urlId);
  }, [location.search, selectedId]);

  useEffect(() => {
    if (selectedReport && !nextStatus) setNextStatus(selectedReport.status);
  }, [selectedReport, nextStatus]);

  const openReport = async (report) => {
    setSelectedId(report._id);
    setNextStatus(report.status);
    navigate(`/admin/reports?open=${encodeURIComponent(report._id)}`, { replace: true });
    try {
      const { report: openedReport } = await apiRequest(`/api/admin/reports/${encodeURIComponent(report._id)}/open`, { method: 'POST' });
      if (openedReport) setNextStatus((current) => current === report.status ? openedReport.status : current);
      listQuery.refresh();
      detailQuery.refresh();
    } catch (error) {
      notify(error.message || 'Could not open this report.', 'error');
    }
  };
  const closeReport = () => {
    setSelectedId('');
    setNextStatus('');
    navigate('/admin/reports', { replace: true });
  };
  const saveUpdate = async (event) => {
    event.preventDefault();
    if (!selectedReport || !nextStatus || !statusChanged) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/reports/${encodeURIComponent(selectedReport._id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      notify(`Report ${selectedReport.referenceNo} updated.`);
      listQuery.refresh();
      detailQuery.refresh();
    } catch (error) {
      notify(error.message || 'Could not save report updates.', 'error');
    } finally {
      setSaving(false);
    }
  };
  const filterActive = Boolean(typeFilter || priorityFilter || statusFilter || photosFilter);

  return (
    <div className="admin-page">
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><h2>Community reports</h2></div>
          <span className="admin-count-label">{reports.length} reports</span>
          {viewerPhoto && <div className="admin-photo-viewer-backdrop" role="dialog" aria-modal="true" aria-label="Report photo viewer" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewerPhoto(''); }}>
            <div className="admin-photo-viewer">
              <header><span>Attached photo</span><button type="button" className="admin-icon-button" aria-label="Close photo viewer" onClick={() => setViewerPhoto('')}>✕</button></header>
              <div className="admin-photo-viewer-image"><img src={viewerPhoto} alt="Enlarged attached report" /></div>
              <footer><span>Attached report image</span><a className="admin-button small" href={viewerPhoto} download target="_blank" rel="noreferrer">Download</a></footer>
            </div>
          </div>}
        </div>
        <div className="admin-filter-bar">
          <label className="admin-label" htmlFor="report-type-filter">Report type</label>
          <select id="report-type-filter" className="admin-input" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
            <option value="">All types</option>
            {reportTypes.map((type) => <option value={type} key={type}>{type}</option>)}
          </select>
          <label className="admin-label" htmlFor="report-priority-filter">Priority</label>
          <select id="report-priority-filter" className="admin-input" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}>
            <option value="">All priorities</option>
            {['High', 'Medium', 'Low'].map((priority) => <option value={priority} key={priority}>{priority}</option>)}
          </select>
          <label className="admin-label" htmlFor="report-photos-filter">Photos</label>
          <select id="report-photos-filter" className="admin-input" value={photosFilter} onChange={(event) => setPhotosFilter(event.target.value)}>
            <option value="">All photos</option><option value="with">With photos</option><option value="without">Without photos</option>
          </select>
          <label className="admin-label" htmlFor="report-status-filter">Status</label>
          <select id="report-status-filter" className="admin-input" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">All statuses</option>
            {reportStatuses.map((status) => <option value={status} key={status}>{status}</option>)}
          </select>
        </div>
        {listQuery.error && <p className="admin-query-error" role="alert">{listQuery.error} <button type="button" className="admin-text-button" onClick={listQuery.refresh}>Retry</button></p>}
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead><tr><th>Reference</th><th>Type / description</th><th>Resident</th><th>Priority</th><th>Submitted</th><th>Photo</th><th>Status</th><th /></tr></thead>
            <tbody>
              {reports.map((report) => {
                const photo = report.photos?.[0];
                return <tr key={report._id} className={report.priority === 'High' ? 'admin-report-high-priority' : ''}>
                  <td className="admin-reference">{report.referenceNo}</td>
                  <td>{report.reportType}<small className="admin-cell-sub">{report.description}</small></td>
                  <td>{report.isAnonymous ? 'Anonymous' : report.resident?.fullName || 'Resident'}</td>
                  <td><span className={`admin-priority priority-${String(report.priority).toLowerCase()}`}>{report.priority}</span></td>
                  <td>{formatDate(report.submittedAt)}</td>
                  <td>{photo ? <button type="button" className="admin-report-table-photo" onClick={() => setViewerPhoto(photo)} aria-label="Open report photo"><img src={photo} alt="Report thumbnail" loading="lazy" /></button> : 'None'}</td>
                  <td><StatusBadge status={report.status} /></td>
                  <td><button className="admin-table-link" type="button" onClick={() => openReport(report)}>Open report</button></td>
                </tr>;
              })}
              {listQuery.loading && !listQuery.data && <tr><td className="admin-empty-cell" colSpan="8" role="status">Loading reports…</td></tr>}
              {!listQuery.loading && !listQuery.error && !reports.length && <tr><td className="admin-empty-cell" colSpan="8">{filterActive ? 'No reports match these filters.' : 'No community reports yet'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {selectedId && <div className="admin-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeReport(); }}>
        <aside className="admin-drawer" role="dialog" aria-modal="true" aria-labelledby="report-detail-title">
          <div className="admin-drawer-head">
            <div><p className="admin-eyebrow">{selectedReport?.referenceNo || selectedId}</p><h2 id="report-detail-title">Community report</h2></div>
            <button type="button" className="admin-icon-button" aria-label="Close report details" onClick={closeReport}><Icon name="close" /></button>
          </div>
          <div className="admin-drawer-content">
            {detailQuery.loading && !selectedReport && <p className="admin-empty" role="status">Loading report details…</p>}
            {detailQuery.error && <p className="admin-query-error" role="alert">{detailQuery.error} <button type="button" className="admin-text-button" onClick={detailQuery.refresh}>Retry</button></p>}
            {selectedReport && <>
              <div className="admin-drawer-summary"><strong>{selectedReport.isAnonymous ? 'Anonymous' : selectedReport.resident?.fullName || 'Resident'}</strong><StatusBadge status={selectedReport.status} /></div>
              <dl className="admin-detail-list">
                <dt>Report type</dt><dd>{selectedReport.reportType}</dd>
                <dt>Priority</dt><dd>{selectedReport.priority}</dd>
                <dt>Location</dt><dd>{selectedReport.location}</dd>
                <dt>Submitted</dt><dd>{formatDate(selectedReport.submittedAt)}</dd>
              </dl>
              <h3>Description</h3><p className="admin-report-description">{selectedReport.description}</p>
              <h3>Photos</h3>
              {selectedReport.photos?.length
                ? <div className="admin-report-photos">{selectedReport.photos.map((photo) => <button type="button" className="admin-report-photo-open" key={photo} onClick={() => setViewerPhoto(photo)}><img src={photo} alt="Attached report" loading="lazy" /></button>)}</div>
                : <p className="admin-empty">No photos attached.</p>}
              <h3>Status history</h3>
              {selectedReport.statusHistory?.length
                ? <ol className="admin-timeline">{selectedReport.statusHistory.slice().reverse().map((entry, index) => <li key={`${entry.changedAt}-${index}`}><span className="admin-timeline-dot" /><strong>{entry.status}</strong>{entry.note && <span>{entry.note}</span>}<small>{entry.changedBy?.fullName || 'System'} · {formatDate(entry.changedAt)}</small></li>)}</ol>
                : <p className="admin-empty">No status history yet.</p>}
              <form onSubmit={saveUpdate}>
                <label className="admin-label" htmlFor="report-status">Update status</label>
                <select id="report-status" className="admin-input" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
                  {reportStatuses.map((status) => <option value={status} key={status}>{status}</option>)}
                </select>
                <div className="admin-drawer-actions"><button className="admin-button primary" type="submit" disabled={saving || !statusChanged}>{saving ? 'Saving…' : 'Save update'}</button></div>
              </form>
            </>}
          </div>
        </aside>
      </div>}
    </div>
  );
}

export default ReportsPage;
