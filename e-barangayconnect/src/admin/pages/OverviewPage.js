import React from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import useAdminQuery from '../api/useAdminQuery';
import { useAuth } from '../../shared/context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import { formatDate, getStaffActor, getStaffFirstName } from '../utils';

function QueryError({ error, retry }) {
  return error ? <p className="admin-query-error" role="alert">{error} <button type="button" className="admin-text-button" onClick={retry}>Retry</button></p> : null;
}

function OverviewPage() {
  const { stats, statsLoading, statsError, refreshStats } = useOutletContext();
  const totals = stats || {};
  const { session } = useAuth();
  const staff = getStaffActor(session);
  const requestsQuery = useAdminQuery('/api/admin/requests?page=1');
  const ambulanceQuery = useAdminQuery('/api/admin/ambulance');
  const reportsQuery = useAdminQuery('/api/admin/reports');
  const requests = requestsQuery.data?.requests || [];
  const ambulance = ambulanceQuery.data?.ambulance || [];
  const reports = reportsQuery.data?.reports || [];
  const hour = Number(new Intl.DateTimeFormat('en-PH', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Manila' }).format(new Date()));
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="admin-page">
      <p className="admin-greeting">{greeting}, {getStaffFirstName(staff.name)}</p>
      {statsLoading && <p className="admin-empty" role="status">Loading office totals…</p>}
      {statsError && <QueryError error={statsError} retry={refreshStats} />}
      <section className="admin-stat-grid" aria-label="Office totals">
        <Link className="admin-stat priority" to="/admin/requests?status=Pending"><strong>{statsLoading ? '…' : totals.pendingRequests || 0}</strong><span>Requests needing attention</span></Link>
        <Link className="admin-stat priority" to="/admin/reports"><strong>{statsLoading ? '…' : totals.openReports || 0}</strong><span>Open reports</span></Link>
        <Link className="admin-stat" to="/admin/ambulance"><strong>{statsLoading ? '…' : totals.activeAmbulance || 0}</strong><span>Active ambulance requests</span></Link>
        <Link className="admin-stat" to="/admin/bookings"><strong>{statsLoading ? '…' : totals.pendingBookings || 0}</strong><span>Bookings to confirm</span></Link>
        <Link className="admin-stat" to="/admin/residents"><strong>{statsLoading ? '…' : totals.pendingResidents || 0}</strong><span>Residents awaiting verification</span></Link>
      </section>

      <section className="admin-panel">
        <div className="admin-panel-heading"><div><h2>Recent document requests</h2></div><Link to="/admin/requests">View requests</Link></div>
        <QueryError error={requestsQuery.error} retry={requestsQuery.refresh} />
        <div className="admin-table-scroll">
          <table className="admin-table"><thead><tr><th>Reference</th><th>Resident</th><th>Document</th><th>Submitted</th><th>Status</th></tr></thead>
            <tbody>
              {requests.map((request) => <tr key={request._id}><td className="admin-reference">{request.referenceNo}</td><td>{request.resident?.fullName || 'Resident'}</td><td>{request.documentType}</td><td>{formatDate(request.submittedAt)}</td><td><StatusBadge status={request.status} /></td></tr>)}
              {requestsQuery.loading && !requestsQuery.data && <tr><td className="admin-empty-cell" colSpan="5" role="status">Loading requests…</td></tr>}
              {!requestsQuery.loading && !requestsQuery.error && !requests.length && <tr><td className="admin-empty-cell" colSpan="5">No document requests yet</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="admin-chart-grid">
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><h2>Latest ambulance requests</h2></div><Link to="/admin/ambulance">View ambulance</Link></div>
          <QueryError error={ambulanceQuery.error} retry={ambulanceQuery.refresh} />
          {ambulanceQuery.loading && !ambulanceQuery.data && <p className="admin-empty" role="status">Loading ambulance requests…</p>}
          {!ambulanceQuery.loading && !ambulanceQuery.error && !ambulance.length && <p className="admin-empty">No ambulance requests yet</p>}
          {ambulance.slice(0, 5).map((request) => <article className="admin-queue-row" key={request._id}>
            <div><strong>{request.patientName}</strong><span>{request.location} · {formatDate(request.timeReceived)}</span></div><StatusBadge status={request.status} />
          </article>)}
        </section>
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><h2>Latest community reports</h2></div><Link to="/admin/reports">View reports</Link></div>
          <QueryError error={reportsQuery.error} retry={reportsQuery.refresh} />
          {reportsQuery.loading && !reportsQuery.data && <p className="admin-empty" role="status">Loading community reports…</p>}
          {!reportsQuery.loading && !reportsQuery.error && !reports.length && <p className="admin-empty">No community reports yet</p>}
          {reports.slice(0, 5).map((report) => <article className="admin-queue-row" key={report._id}>
            <div><strong>{report.referenceNo}</strong><span>{report.reportType} · {formatDate(report.submittedAt)}</span></div><StatusBadge status={report.status} />
          </article>)}
        </section>
      </div>
    </div>
  );
}

export default OverviewPage;
