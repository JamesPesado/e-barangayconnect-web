import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import useAdminQuery from '../api/useAdminQuery';
import { useToast } from '../../shared/Toast';
import Icon from '../components/Icon';
import StatusBadge from '../components/StatusBadge';
import { formatDate } from '../utils';

function ResidentsPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(params.get('q') || '');
  const [selectedId, setSelectedId] = useState('');
  const [savingId, setSavingId] = useState('');
  const { notify } = useToast();
  const listUrl = `/api/admin/residents${debouncedQuery ? `?q=${encodeURIComponent(debouncedQuery)}` : ''}`;
  const residentsQuery = useAdminQuery(listUrl);
  const historyQuery = useAdminQuery(
    selectedId ? `/api/admin/residents/${encodeURIComponent(selectedId)}/history` : null,
    { enabled: Boolean(selectedId), polling: false },
  );
  const residents = residentsQuery.data?.residents || [];
  const history = historyQuery.data || null;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setQuery(params.get('q') || '');
  }, [params]);

  const updateVerification = async (resident, status) => {
    const action = status === 'Verified' ? 'verify' : 'reject';
    const prompt = status === 'Verified'
      ? `Verify ${resident.fullName}'s residency?`
      : `Reject ${resident.fullName}'s residency verification?`;
    if (!window.confirm(prompt)) return;
    setSavingId(resident._id);
    try {
      await apiRequest(`/api/admin/residents/${encodeURIComponent(resident._id)}/verify`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      notify(`${resident.fullName} was ${action === 'verify' ? 'verified' : 'rejected'}.`);
      residentsQuery.refresh();
    } catch (error) {
      notify(error.message || `Could not ${action} this resident.`, 'error');
    } finally {
      setSavingId('');
    }
  };

  const openHistory = (resident) => {
    setSelectedId((current) => current === resident._id ? '' : resident._id);
    setParams((current) => {
      current.delete('open');
      return current;
    }, { replace: true });
  };

  const historyEntries = history ? [
    { label: 'Document requests', rows: history.requests || [], reference: (row) => row.referenceNo, description: (row) => row.documentType, date: (row) => row.submittedAt },
    { label: 'Bookings', rows: history.bookings || [], reference: (row) => row.facility, description: (row) => `${formatDate(row.date)} · ${row.startTime}–${row.endTime}`, date: (row) => row.createdAt },
    { label: 'Ambulance requests', rows: history.ambulance || [], reference: (row) => row.patientName, description: (row) => row.location, date: (row) => row.timeReceived },
    { label: 'Community reports', rows: history.reports || [], reference: (row) => row.referenceNo, description: (row) => row.reportType, date: (row) => row.submittedAt },
  ] : [];
  const historyCount = historyEntries.reduce((total, entry) => total + entry.rows.length, 0);

  return (
    <div className="admin-page">
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><h2>Resident directory</h2></div>
          <span className="admin-count-label">{residents.length} registered residents</span>
        </div>
        <div className="admin-filter-bar">
          <input className="admin-input" type="search" aria-label="Search residents" placeholder="Search name or contact" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {residentsQuery.error && <p className="admin-query-error" role="alert">{residentsQuery.error} <button type="button" className="admin-text-button" onClick={residentsQuery.refresh}>Retry</button></p>}
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead><tr><th>Resident</th><th>Address</th><th>Contact</th><th>Registered</th><th>Requests</th><th>Verification</th><th>Action</th></tr></thead>
            <tbody>
              {residents.map((resident) => (
                <tr key={resident._id}>
                  <td><strong>{resident.fullName}</strong><small className="admin-cell-sub">{resident.residentId}</small></td>
                  <td>{resident.address}</td>
                  <td>{resident.contactNumber}</td>
                  <td>{formatDate(resident.registeredAt)}</td>
                  <td>{resident.requestCount || 0} {(resident.requestCount || 0) === 1 ? 'request' : 'requests'}</td>
                  <td><StatusBadge status={resident.verificationStatus} /></td>
                  <td><div className="admin-row-actions">
                    {resident.verificationStatus === 'Pending' && <>
                      <button type="button" className="admin-button small primary" disabled={savingId === resident._id} onClick={() => updateVerification(resident, 'Verified')}>{savingId === resident._id ? 'Saving…' : 'Verify'}</button>
                      <button type="button" className="admin-button small danger" disabled={savingId === resident._id} onClick={() => updateVerification(resident, 'Rejected')}>Reject</button>
                    </>}
                    <button type="button" className="admin-button small" onClick={() => openHistory(resident)}>{selectedId === resident._id ? 'Close history' : 'Request history'}</button>
                  </div></td>
                </tr>
              ))}
              {residentsQuery.loading && !residentsQuery.data && <tr><td className="admin-empty-cell" colSpan="7" role="status">Loading residents…</td></tr>}
              {!residentsQuery.loading && !residentsQuery.error && !residents.length && (
                <tr><td className="admin-empty-cell" colSpan="7">{debouncedQuery ? 'No residents match this search.' : 'No residents registered yet'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedId && <section className="admin-panel admin-resident-history">
        <div className="admin-panel-heading">
          <div><h2>Request history{history?.resident ? ` — ${history.resident.fullName}` : ''}</h2></div>
          <button type="button" className="admin-icon-button" aria-label="Close request history" onClick={() => setSelectedId('')}><Icon name="close" /></button>
        </div>
        {historyQuery.error && <p className="admin-query-error" role="alert">{historyQuery.error} <button type="button" className="admin-text-button" onClick={historyQuery.refresh}>Retry</button></p>}
        {historyQuery.loading && !history && <p className="admin-empty" role="status">Loading request history…</p>}
        {history && (historyCount ? historyEntries.filter((entry) => entry.rows.length > 0).map((entry) => (
          <section key={entry.label}>
            <h3>{entry.label}</h3>
            <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Record</th><th>Details</th><th>Date</th><th>Status</th></tr></thead>
              <tbody>{entry.rows.map((row) => <tr key={row._id}><td>{entry.reference(row)}</td><td>{entry.description(row)}</td><td>{formatDate(entry.date(row))}</td><td><StatusBadge status={row.status} /></td></tr>)}</tbody>
            </table></div>
          </section>
        )) : <p className="admin-empty">No request history is recorded for this resident.</p>)}
      </section>}
    </div>
  );
}

export default ResidentsPage;
