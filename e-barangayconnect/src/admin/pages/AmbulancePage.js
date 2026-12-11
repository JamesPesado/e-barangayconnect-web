import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import useAdminQuery from '../api/useAdminQuery';
import { useToast } from '../../shared/Toast';
import Icon from '../components/Icon';
import StatusBadge from '../components/StatusBadge';
import { formatDate } from '../utils';

const emergencyLabels = {
  accident_injury: 'Accident / injury',
  difficulty_breathing: 'Difficulty breathing',
  elderly_pwd: 'Elderly / PWD',
  fever_illness: 'Fever / illness',
  pregnancy: 'Pregnancy',
  other: 'Other',
};

function allowedStatuses(status) {
  if (status === 'Pending') return ['Pending', 'Dispatched', 'Cancelled'];
  if (status === 'Dispatched') return ['Dispatched', 'Completed', 'Cancelled'];
  return [status];
}

function AmbulancePage() {
  const query = useAdminQuery('/api/admin/ambulance');
  const requests = query.data?.ambulance || [];
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState(() => new URLSearchParams(location.search).get('open') || '');
  const [nextStatus, setNextStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const selectedRequest = requests.find((request) => request._id === selectedId);
  const statusChanged = Boolean(selectedRequest && nextStatus !== selectedRequest.status);

  useEffect(() => {
    if (selectedRequest && !nextStatus) setNextStatus(selectedRequest.status);
  }, [selectedRequest, nextStatus]);

  const openRequest = (request) => {
    setSelectedId(request._id);
    setNextStatus(request.status);
    navigate(`/admin/ambulance?open=${encodeURIComponent(request._id)}`, { replace: true });
  };
  const closeRequest = () => {
    setSelectedId('');
    navigate('/admin/ambulance', { replace: true });
  };
  const saveUpdate = async (event) => {
    event.preventDefault();
    if (!selectedRequest || !nextStatus || !statusChanged) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/ambulance/${encodeURIComponent(selectedRequest._id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      notify(`Ambulance request updated to ${nextStatus}.`);
      query.refresh();
    } catch (error) {
      notify(error.message || 'Could not update the ambulance request.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-page">
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><h2>Ambulance requests</h2></div>
          <span className="admin-count-label">{query.data?.activeCount || 0} active requests</span>
        </div>
        {query.error && <p className="admin-query-error" role="alert">{query.error} <button type="button" className="admin-text-button" onClick={query.refresh}>Retry</button></p>}
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead><tr><th>Requester / patient</th><th>Contact</th><th>Location</th><th>Emergency type</th><th>Time received</th><th>Status</th><th /></tr></thead>
            <tbody>
              {requests.map((request) => {
                const active = ['Pending', 'Dispatched'].includes(request.status);
                return <tr key={request._id} className={active ? 'admin-ambulance-active' : ''}>
                  <td>{request.requester?.fullName || request.requesterName || 'Guest requester'}<small className="admin-cell-sub">Patient: {request.patientName}</small></td>
                  <td>{request.contactNumber || 'Not provided'}</td>
                  <td>{request.location}</td>
                  <td>{emergencyLabels[request.emergencyType] || 'Other'}</td>
                  <td>{formatDate(request.timeReceived)}</td>
                  <td><StatusBadge status={request.status} /></td>
                  <td><button className="admin-table-link" type="button" onClick={() => openRequest(request)}>Review</button></td>
                </tr>;
              })}
              {query.loading && !query.data && <tr><td className="admin-empty-cell" colSpan="7" role="status">Loading ambulance requests…</td></tr>}
              {!query.loading && !query.error && !requests.length && <tr><td className="admin-empty-cell" colSpan="7">No ambulance requests yet</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {selectedRequest && <div className="admin-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeRequest(); }}>
        <aside className="admin-drawer" role="dialog" aria-modal="true" aria-labelledby="ambulance-detail-title">
          <div className="admin-drawer-head">
            <div><p className="admin-eyebrow">{selectedRequest._id}</p><h2 id="ambulance-detail-title">Ambulance request</h2></div>
            <button type="button" className="admin-icon-button" aria-label="Close ambulance request details" onClick={closeRequest}><Icon name="close" /></button>
          </div>
          <div className="admin-drawer-content">
            <div className="admin-drawer-summary"><strong>{selectedRequest.requester?.fullName || selectedRequest.requesterName || 'Guest requester'}</strong><StatusBadge status={selectedRequest.status} /></div>
            <dl className="admin-detail-list">
              <dt>Patient</dt><dd>{selectedRequest.patientName}</dd>
              <dt>Contact number</dt><dd>{selectedRequest.contactNumber}</dd>
              <dt>Location</dt><dd>{selectedRequest.location}</dd>
              <dt>Emergency type</dt><dd>{emergencyLabels[selectedRequest.emergencyType] || 'Other'}</dd>
              <dt>Time received</dt><dd>{formatDate(selectedRequest.timeReceived)}</dd>
              {selectedRequest.timeDispatched && <><dt>Dispatched</dt><dd>{formatDate(selectedRequest.timeDispatched)}</dd></>}
              {selectedRequest.timeCompleted && <><dt>Completed</dt><dd>{formatDate(selectedRequest.timeCompleted)}</dd></>}
            </dl>
            {selectedRequest.description && <><h3>Additional details</h3><p>{selectedRequest.description}</p></>}
            <form onSubmit={saveUpdate}>
              <label className="admin-label" htmlFor="ambulance-status">Update status</label>
              <select id="ambulance-status" className="admin-input" value={nextStatus} disabled={!['Pending', 'Dispatched'].includes(selectedRequest.status)} onChange={(event) => setNextStatus(event.target.value)}>
                {allowedStatuses(selectedRequest.status).map((status) => <option value={status} key={status}>{status}</option>)}
              </select>
              <div className="admin-drawer-actions admin-drawer-sticky-actions">
                <button className="admin-button primary" type="submit" disabled={saving || !statusChanged || !['Pending', 'Dispatched'].includes(selectedRequest.status)}>{saving ? 'Saving…' : 'Save update'}</button>
              </div>
            </form>
          </div>
        </aside>
      </div>}
    </div>
  );
}

export default AmbulancePage;
