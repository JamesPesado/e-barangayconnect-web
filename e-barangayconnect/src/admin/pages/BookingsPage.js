import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import useAdminQuery from '../api/useAdminQuery';
import { useToast } from '../../shared/Toast';
import Icon from '../components/Icon';
import StatusBadge from '../components/StatusBadge';
import { formatDate } from '../utils';

function dateKey(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function BookingsPage() {
  const [params, setParams] = useSearchParams();
  const [currentMonth, setCurrentMonth] = useState(() => {
    const fromUrl = params.get('month');
    if (fromUrl && /^\d{4}-\d{2}$/.test(fromUrl)) {
      const [year, month] = fromUrl.split('-').map(Number);
      return new Date(year, month - 1, 1);
    }
    return new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  });
  const [statusFilter, setStatusFilter] = useState(params.get('status') || 'Pending');
  const [selectedDay, setSelectedDay] = useState(params.get('day') || '');
  const [savingId, setSavingId] = useState('');
  const [actionError, setActionError] = useState('');
  const { notify } = useToast();
  const year = currentMonth.getFullYear();
  const monthIndex = currentMonth.getMonth();
  const monthKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const apiStatus = statusFilter === 'All' ? 'All' : statusFilter;
  const query = useAdminQuery(`/api/admin/bookings?month=${monthKey}&status=${encodeURIComponent(apiStatus)}`);
  const bookings = useMemo(() => query.data?.bookings || [], [query.data]);
  const [selectedId, setSelectedId] = useState(params.get('open') || '');
  const selectedBooking = bookings.find((booking) => booking._id === selectedId);
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const selectedBookings = useMemo(() => bookings.filter((booking) => !selectedDay || dateKey(booking.date) === selectedDay), [bookings, selectedDay]);
  const moveMonth = (amount) => {
    const next = new Date(year, monthIndex + amount, 1);
    setCurrentMonth(next);
    setSelectedDay('');
    setParams({ month: `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`, status: statusFilter }, { replace: true });
  };
  const countForDate = (key) => bookings.filter((booking) => dateKey(booking.date) === key).length;

  useEffect(() => {
    const open = params.get('open') || '';
    setSelectedId((current) => current === open ? current : open);
  }, [params]);

  useEffect(() => {
    if (!selectedId) return;
    const record = bookings.find((booking) => booking._id === selectedId);
    if (record) setSelectedDay(dateKey(record.date));
  }, [bookings, selectedId]);

  const setTab = (tab) => {
    setStatusFilter(tab);
    setParams((current) => {
      current.set('month', monthKey);
      current.set('status', tab);
      current.delete('open');
      return current;
    }, { replace: true });
    setSelectedId('');
    setActionError('');
  };
  const setDay = (day) => {
    const next = selectedDay === day ? '' : day;
    setSelectedDay(next);
    setParams((current) => {
      current.set('month', monthKey);
      current.set('status', statusFilter);
      if (next) current.set('day', next);
      else current.delete('day');
      return current;
    }, { replace: true });
  };
  const reviewBooking = async (booking, status) => {
    setSavingId(booking._id);
    setActionError('');
    try {
      await apiRequest(`/api/admin/bookings/${encodeURIComponent(booking._id)}/${status === 'Confirmed' ? 'confirm' : 'reject'}`, { method: 'PATCH' });
      notify(`Booking ${status.toLowerCase()}.`);
      query.refresh();
    } catch (error) {
      setActionError(error.message || 'Could not update this booking.');
      notify(error.message || 'Could not update this booking.', 'error');
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="admin-page admin-bookings-page">
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><h2>Facility reservations</h2></div>
          <div className="admin-calendar-nav">
            <button type="button" className="admin-button small" onClick={() => moveMonth(-1)} aria-label="Previous month">‹</button>
            <strong>{new Intl.DateTimeFormat('en-PH', { month: 'short', year: 'numeric', timeZone: 'Asia/Manila' }).format(currentMonth)}</strong>
            <button type="button" className="admin-button small" onClick={() => moveMonth(1)} aria-label="Next month">›</button>
          </div>
        </div>
        {query.error && <p className="admin-query-error" role="alert">{query.error} <button type="button" className="admin-text-button" onClick={query.refresh}>Retry</button></p>}
        {actionError && <p className="admin-query-error" role="alert">{actionError}</p>}
        <div className="admin-booking-layout">
          <div className="admin-calendar">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span className="admin-calendar-label" key={day}>{day}</span>)}
            {Array.from({ length: firstDay }, (_, index) => <span className="admin-calendar-blank" key={`blank-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const date = `${monthKey}-${String(index + 1).padStart(2, '0')}`;
              const count = countForDate(date);
              return <button type="button" key={date} className={`admin-calendar-day ${count ? 'has-bookings' : ''} ${selectedDay === date ? 'selected' : ''}`} onClick={() => setDay(date)} aria-label={`${date}${count ? `, ${count} bookings` : ''}`}>
                <span>{index + 1}</span>{count > 0 && <small>{count} {count === 1 ? 'booking' : 'bookings'}</small>}
              </button>;
            })}
          </div>
          <div className="admin-booking-list">
            <div className="admin-panel-heading compact"><div><p className="admin-calendar-selection">{selectedDay ? formatDate(selectedDay) : 'This month'}</p><h3>{statusFilter === 'Pending' ? 'Bookings to confirm' : statusFilter === 'Confirmed' ? 'Confirmed bookings' : 'All bookings'}</h3></div></div>
            <div className="admin-booking-filters">
              <button type="button" className={statusFilter === 'Pending' ? 'active' : ''} onClick={() => setTab('Pending')}>To confirm</button>
              <button type="button" className={statusFilter === 'Confirmed' ? 'active' : ''} onClick={() => setTab('Confirmed')}>Confirmed</button>
              <button type="button" className={statusFilter === 'All' ? 'active' : ''} onClick={() => setTab('All')}>All</button>
            </div>
            {query.loading && !query.data && <p className="admin-empty" role="status">Loading bookings…</p>}
            {!query.loading && !query.error && !selectedBookings.length && <p className="admin-empty">No bookings for this date and filter</p>}
            {selectedBookings.map((booking) => <article className="admin-booking-item" key={booking._id}>
              <div className="admin-booking-item-head"><strong>{booking.facility}</strong><StatusBadge status={booking.status} /></div>
              <p>{booking.resident?.fullName || 'Resident'} · {booking.purpose}</p>
              <p>{formatDate(booking.date)} · {booking.startTime}–{booking.endTime}</p>
              <small>{booking.resident?.residentId || ''}</small>
              {booking.status === 'Pending' && <div className="admin-row-actions">
                <button type="button" className="admin-button small primary" disabled={savingId === booking._id} onClick={() => reviewBooking(booking, 'Confirmed')}>{savingId === booking._id ? 'Saving…' : 'Confirm'}</button>
                <button type="button" className="admin-button small danger" disabled={savingId === booking._id} onClick={() => reviewBooking(booking, 'Rejected')}>Reject</button>
              </div>}
            </article>)}
          </div>
        </div>
      </section>
      <p className="admin-footnote">Bookings for the same facility, date and time cannot be confirmed twice.</p>

      {selectedBooking && <div className="admin-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSelectedId(''); setParams({ month: monthKey, status: statusFilter }, { replace: true }); } }}>
        <aside className="admin-drawer" role="dialog" aria-modal="true" aria-labelledby="booking-detail-title">
          <div className="admin-drawer-head"><div><p className="admin-eyebrow">{selectedBooking._id}</p><h2 id="booking-detail-title">Facility booking</h2></div><button type="button" className="admin-icon-button" aria-label="Close booking details" onClick={() => { setSelectedId(''); setParams({ month: monthKey, status: statusFilter }, { replace: true }); }}><Icon name="close" /></button></div>
          <div className="admin-drawer-content">
            <div className="admin-drawer-summary"><strong>{selectedBooking.facility}</strong><StatusBadge status={selectedBooking.status} /></div>
            <dl className="admin-detail-list"><dt>Resident</dt><dd>{selectedBooking.resident?.fullName || 'Resident'}</dd><dt>Date</dt><dd>{formatDate(selectedBooking.date)}</dd><dt>Time</dt><dd>{selectedBooking.startTime}–{selectedBooking.endTime}</dd><dt>Purpose</dt><dd>{selectedBooking.purpose}</dd></dl>
          </div>
        </aside>
      </div>}
    </div>
  );
}

export default BookingsPage;
