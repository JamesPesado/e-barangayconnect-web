import React, { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../shared/context/AuthContext';
import { useToast } from '../shared/Toast';
import { apiRequest } from './api/client';
import useAdminQuery from './api/useAdminQuery';
import Icon from './components/Icon';
import { formatDate, getStaffInitials } from './utils';
import './styles/admin.css';

const pageTitles = {
  '/admin': 'Office overview',
  '/admin/requests': 'Document requests',
  '/admin/bookings': 'Facility bookings',
  '/admin/reports': 'Community reports',
  '/admin/ambulance': 'Ambulance requests',
  '/admin/residents': 'Resident directory',
};

function searchTarget(item) {
  const id = item._id;
  if (item.recordType === 'documentRequest') return `/admin/requests?open=${encodeURIComponent(id)}`;
  if (item.recordType === 'report') return `/admin/reports?open=${encodeURIComponent(id)}`;
  if (item.recordType === 'booking') return `/admin/bookings?month=${encodeURIComponent(new Date(item.date).toISOString().slice(0, 7))}&open=${encodeURIComponent(id)}`;
  if (item.recordType === 'ambulance') return `/admin/ambulance?open=${encodeURIComponent(id)}`;
  return `/admin/residents?q=${encodeURIComponent(item.fullName || '')}`;
}

function searchTitle(item) {
  if (item.recordType === 'documentRequest' || item.recordType === 'report') {
    return `${item.referenceNo} · ${item.resident?.fullName || (item.isAnonymous ? 'Anonymous' : 'Resident')}`;
  }
  if (item.recordType === 'booking') return `${item.facility} · ${item.resident?.fullName || 'Resident'}`;
  if (item.recordType === 'ambulance') return `${item.patientName} · Ambulance`;
  return `${item.fullName} · ${item.residentId}`;
}

function notificationTarget(item) {
  const id = encodeURIComponent(item.relatedId || '');
  if (item.relatedModel === 'DocumentRequest') return `/admin/requests?open=${id}`;
  if (item.relatedModel === 'Report') return `/admin/reports?open=${id}`;
  if (item.relatedModel === 'Booking') return `/admin/bookings?open=${id}`;
  if (item.relatedModel === 'Ambulance') return `/admin/ambulance?open=${id}`;
  if (item.relatedModel === 'Resident') return `/admin/residents`;
  return item.link || '/admin';
}

function AdminLayout() {
  const { session, logout } = useAuth();
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const title = pageTitles[location.pathname] || 'Staff console';
  const statsQuery = useAdminQuery('/api/admin/stats');
  const notificationsQuery = useAdminQuery('/api/admin/notifications');
  const searchUrl = debouncedSearch.length >= 2
    ? `/api/admin/search?q=${encodeURIComponent(debouncedSearch)}`
    : null;
  const searchQuery = useAdminQuery(searchUrl, { enabled: Boolean(searchUrl), polling: false });
  const stats = statsQuery.data || {};
  const notifications = notificationsQuery.data?.notifications || [];
  const unreadCount = notificationsQuery.data?.unreadCount || 0;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setNow(new Date());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const openNotification = async (item) => {
    try {
      if (!item.isRead) await apiRequest(`/api/admin/notifications/${encodeURIComponent(item._id)}/read`, { method: 'PATCH' });
      notificationsQuery.refresh();
      setShowNotifications(false);
      navigate(notificationTarget(item));
    } catch (error) {
      notify(error.message || 'Could not open this notification.', 'error');
    }
  };
  const logoutAdmin = () => {
    logout();
    navigate('/admin/login', { replace: true });
  };
  const openSearchTarget = (item) => {
    navigate(searchTarget(item));
    setSearch('');
    setDebouncedSearch('');
  };
  const timeLabel = new Intl.DateTimeFormat('en-PH', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  }).format(now);

  return (
    <div className="admin-root">
      <aside className="admin-sidebar">
        <Link className="admin-brand" to="/admin">
          <span className="admin-brand-mark">EB</span>
          <span><strong>eBarangay Connect</strong><small>Staff Console</small></span>
        </Link>
        <div className="admin-staff">
          <span className="admin-avatar" aria-hidden="true">{getStaffInitials(session?.fullName)}</span>
          <span><strong>{session?.fullName || 'Administrator'}</strong><small>{session?.role || 'admin'}</small></span>
        </div>
        <nav className="admin-nav" aria-label="Staff navigation">
          <Link className={location.pathname === '/admin' ? 'active' : ''} to="/admin"><Icon name="overview" />Overview</Link>
          <Link className={location.pathname === '/admin/requests' ? 'active' : ''} to="/admin/requests"><Icon name="requests" />Requests{stats.pendingRequests > 0 && <b>{stats.pendingRequests}</b>}</Link>
          <Link className={location.pathname === '/admin/bookings' ? 'active' : ''} to="/admin/bookings"><Icon name="bookings" />Bookings{stats.pendingBookings > 0 && <b>{stats.pendingBookings}</b>}</Link>
          <Link className={location.pathname === '/admin/reports' ? 'active' : ''} to="/admin/reports"><Icon name="reports" />Reports{stats.openReports > 0 && <b>{stats.openReports}</b>}</Link>
          <Link className={location.pathname === '/admin/ambulance' ? 'active' : ''} to="/admin/ambulance"><Icon name="ambulance" />Ambulance{stats.activeAmbulance > 0 && <b>{stats.activeAmbulance}</b>}</Link>
          <Link className={location.pathname === '/admin/residents' ? 'active' : ''} to="/admin/residents"><Icon name="residents" />Residents</Link>
        </nav>
        <div className="admin-side-bottom">
          <a href="/"><Icon name="home" />Back to Website</a>
          <button type="button" onClick={logoutAdmin}><Icon name="logout" />Log Out</button>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-page-heading"><span className="admin-location">Barangay Benjamin Tirona · Office portal</span><h1>{title}</h1></div>
          <div className="admin-topbar-tools">
            <time dateTime={now.toISOString()}>{timeLabel}</time>
            <div className="admin-global-search-wrap">
              <form className="admin-global-search" role="search" onSubmit={(event) => event.preventDefault()}>
                <Icon name="search" />
                <input aria-label="Search reference or resident" placeholder="Reference or resident" value={search} onChange={(event) => setSearch(event.target.value)} />
              </form>
              {debouncedSearch.length >= 2 && <div className="admin-search-results" role="region" aria-label="Search results">
                {searchQuery.loading && !searchQuery.data && <p>Searching…</p>}
                {searchQuery.error && <p className="admin-form-error">{searchQuery.error} <button type="button" className="admin-text-button" onClick={searchQuery.refresh}>Retry</button></p>}
                {!searchQuery.loading && !searchQuery.error && (searchQuery.data?.results || []).map((item) => (
                  <button type="button" key={`${item.recordType}-${item._id}`} onClick={() => openSearchTarget(item)}>
                    <strong>{searchTitle(item)}</strong><small>{item.recordType}</small>
                  </button>
                ))}
                {!searchQuery.loading && !searchQuery.error && !searchQuery.data?.results?.length && <p>No matching records.</p>}
              </div>}
            </div>
            <div className="admin-notification-wrap">
              <button type="button" className="admin-bell" aria-label={`${unreadCount} unread staff notifications`} title="Staff notifications" aria-expanded={showNotifications} onClick={() => setShowNotifications((shown) => !shown)}>
                <Icon name="bell" />{unreadCount > 0 && <span>{unreadCount}</span>}
              </button>
              {showNotifications && <div className="admin-notification-menu" role="region" aria-label="Staff notifications">
                <strong>Staff notifications</strong>
                {notificationsQuery.error && <p className="admin-form-error">{notificationsQuery.error} <button type="button" className="admin-text-button" onClick={notificationsQuery.refresh}>Retry</button></p>}
                {notificationsQuery.loading && !notificationsQuery.data && <p>Loading notifications…</p>}
                {!notificationsQuery.loading && notifications.map((item) => (
                  <button key={item._id} type="button" className={item.isRead ? 'read' : ''} onClick={() => openNotification(item)}>
                    <span>{item.message}</span><small>{formatDate(item.createdAt)}</small>
                  </button>
                ))}
                {!notificationsQuery.loading && !notificationsQuery.error && !notifications.length && <p>No notifications yet.</p>}
              </div>}
            </div>
            {statsQuery.error && <button className="admin-text-button" type="button" onClick={statsQuery.refresh}>Stats unavailable · Retry</button>}
          </div>
        </header>
        <main className="admin-content"><Outlet context={{ stats, statsLoading: statsQuery.loading, statsError: statsQuery.error, refreshStats: statsQuery.refresh }} /></main>
      </div>
    </div>
  );
}

export default AdminLayout;
