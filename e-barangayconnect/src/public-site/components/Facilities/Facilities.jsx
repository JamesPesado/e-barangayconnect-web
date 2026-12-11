import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';
import { useResidentAuth } from '../../../shared/context/ResidentAuthContext';
import { apiRequest } from '../../../shared/api';
import basketballCourtImage from '../../../assets/basketball court.jpg';
import multipurposeHallImage from '../../../assets/multipurpose hall.jpg';
import './Facilities.css';

const facilities = [
  { value: 'Barangay Basketball Court', title: 'Barangay Basketball Court', slotKey: 'court', capacity: 70, fee: 0 },
  { value: 'Multipurpose Hall', title: 'Multipurpose Hall', slotKey: 'hall', capacity: 120, fee: 500 },
];
const slots = {
  court: [
    ['06:00', '08:00'], ['08:00', '10:00'], ['10:00', '12:00'],
    ['14:00', '16:00'], ['16:00', '18:00'], ['18:00', '20:00'],
  ],
  hall: [['08:00', '12:00'], ['13:00', '17:00'], ['08:00', '17:00']],
};

function formatTime(value, locale) {
  const [hours, minutes] = value.split(':').map(Number);
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' })
    .format(new Date(2020, 0, 1, hours, minutes));
}

function formatDate(value, locale) {
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(value));
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function FacilityCardImage({ src, alt, label, className }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`fac-img ${className}`}>
      {failed ? <span>{label}</span> : <img src={src} alt={alt} onError={() => setFailed(true)} />}
    </div>
  );
}

function Facilities() {
  const { t, language } = usePublicLanguage();
  const { resident } = useResidentAuth();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [facility, setFacility] = useState(facilities[0].value);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [purpose, setPurpose] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [serverError, setServerError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const locale = language === 'tl' ? 'fil-PH' : 'en-PH';
  const todayKey = dateKey(new Date());
  const verified = resident?.verificationStatus === 'Verified';
  const activeFacility = facilities.find((item) => item.value === facility) || facilities[0];
  const availableSlots = slots[activeFacility.slotKey];
  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const bookedDates = useMemo(() => new Set(bookings
    .filter((booking) => booking.facility === facility && ['Pending', 'Confirmed'].includes(booking.status))
    .map((booking) => new Date(booking.date).toISOString().slice(0, 10))), [bookings, facility]);

  const loadBookings = useCallback(async () => {
    if (!resident) {
      setBookings([]);
      setListLoading(false);
      setListError('');
      return;
    }
    setListLoading(true);
    try {
      const result = await apiRequest('/api/bookings/mine');
      setBookings(result.bookings || []);
      setListError('');
    } catch (error) {
      setListError(error.message || t('tracking.bookingListError'));
    } finally {
      setListLoading(false);
    }
  }, [resident, t]);

  useEffect(() => {
    loadBookings();
    if (!resident) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadBookings();
    }, 20000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadBookings();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadBookings, resident]);

  const selectDate = (date) => {
    setSelectedDate(date);
    setSelectedSlot(null);
    setSuccess('');
    setServerError('');
  };
  const submitBooking = async (event) => {
    event.preventDefault();
    setServerError('');
    if (!facility) return setFieldError(t('facilities.selectFacilityError'));
    if (!selectedDate || selectedDate < todayKey) return setFieldError(t('facilities.selectDateError'));
    if (!selectedSlot) return setFieldError(t('facilities.selectTimeError'));
    if (!purpose.trim()) return setFieldError(t('facilities.purposeError'));
    if (!verified) return;
    setFieldError('');
    setSaving(true);
    try {
      const body = {
        facility,
        date: `${selectedDate}T00:00:00.000Z`,
        startTime: selectedSlot[0],
        endTime: selectedSlot[1],
        purpose: purpose.trim(),
      };
      const result = await apiRequest('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setSuccess(result.booking._id);
      setPurpose('');
      setSelectedSlot(null);
      await loadBookings();
    } catch (error) {
      setServerError(error.status === 409 ? error.message : error.message || t('request.saveError'));
    } finally {
      setSaving(false);
    }
  };
  const moveMonth = (amount) => {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
    setSelectedDate('');
    setSelectedSlot(null);
  };
  const openAuth = () => window.dispatchEvent(new CustomEvent('ebc:open-auth', { detail: 'login' }));

  return (
    <section id="facilities">
      <div className="container">
        <div className="fac-head section-header">
          <div className="section-label">{t('facilities.eyebrow')}</div>
          <h2 className="section-title">{t('facilities.title')}</h2>
          <p className="section-sub">{t('facilities.description')}</p>
        </div>
        <div className="fac-grid">
          <div className="card fac-card"><FacilityCardImage src={basketballCourtImage} alt="Barangay basketball court" label={t('facilities.courtLabel')} className="fac-img-court" /><div className="fac-body">
            <h3>{t('facilities.court')}</h3><p>{t('facilities.courtRequestDescription')}</p>
            <div className="fac-details"><div className="fac-detail">{t('facilities.capacityLabel')}: {facilities[0].capacity}</div><div className="fac-detail">{t('facilities.feeLabel')}: {facilities[0].fee === 0 ? t('facilities.free') : `₱${facilities[0].fee}`}</div></div>
            <button type="button" className="btn btn-primary" onClick={() => { setFacility(facilities[0].value); document.getElementById('bookingSection')?.scrollIntoView({ behavior: 'smooth' }); }}>{t('facilities.bookCourt')}</button>
          </div></div>
          <div className="card fac-card"><FacilityCardImage src={multipurposeHallImage} alt="Barangay multipurpose hall" label={t('facilities.hallLabel')} className="fac-img-hall" /><div className="fac-body">
            <h3>{t('facilities.hall')}</h3><p>{t('facilities.hallRequestDescription')}</p>
            <div className="fac-details"><div className="fac-detail">{t('facilities.capacityLabel')}: {facilities[1].capacity}</div><div className="fac-detail">{t('facilities.feeLabel')}: {facilities[1].fee === 0 ? t('facilities.free') : `₱${facilities[1].fee}`}</div></div>
            <button type="button" className="btn btn-primary" onClick={() => { setFacility(facilities[1].value); document.getElementById('bookingSection')?.scrollIntoView({ behavior: 'smooth' }); }}>{t('facilities.bookHall')}</button>
          </div></div>
        </div>

        <div className="card booking-card" id="bookingSection">
          <div className="booking-section">
            <h3>{t('facilities.bookingTitle')}</h3>
            <p>{t('facilities.bookingDescription')}</p>
            {resident && resident.verificationStatus !== 'Verified' && <p className="resident-service-blocked" role="status">{t('facilities.verificationRequired')}</p>}
            {!resident && <p className="resident-service-blocked" role="status">{t('facilities.loginToBook')} <button type="button" className="resident-inline-button" onClick={openAuth}>{t('auth.login')}</button></p>}
            <label className="form-label" htmlFor="facilitySelect">{t('facilities.selectFacility')}</label>
            <select id="facilitySelect" className="form-control booking-facility-select" value={facility} onChange={(event) => { setFacility(event.target.value); setSelectedSlot(null); }}>
              {facilities.map((item, index) => <option value={item.value} key={item.value}>{index === 0 ? t('facilities.basketballCourt') : t('facilities.hall')}</option>)}
            </select>
            <div className="booking-layout">
              <div className="calendar-wrap">
                <div className="cal-header">
                  <button type="button" className="cal-nav" aria-label={t('facilities.previousMonth')} onClick={() => moveMonth(-1)}>‹</button>
                  <h4>{new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(month)}</h4>
                  <button type="button" className="cal-nav" aria-label={t('facilities.nextMonth')} onClick={() => moveMonth(1)}>›</button>
                </div>
                <div className="cal-grid">
                  {Array.from({ length: 7 }, (_, index) => <div className="cal-day-name" key={index}>{new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(2020, 0, 5 + index))}</div>)}
                  {Array.from({ length: firstDay }, (_, index) => <div className="cal-day empty" key={`empty-${index}`} />)}
                  {Array.from({ length: daysInMonth }, (_, index) => {
                    const day = index + 1;
                    const date = `${monthKey}-${String(day).padStart(2, '0')}`;
                    const past = date < todayKey;
                    const selected = date === selectedDate;
                    return <button type="button" key={date} className={`cal-day${past ? ' past' : ''}${selected ? ' selected' : ''}${bookedDates.has(date) ? ' has-booking' : ''}`} disabled={past} aria-pressed={selected} onClick={() => selectDate(date)}>{day}{bookedDates.has(date) && <i aria-label={t('facilities.booked')} />}</button>;
                  })}
                </div>
                <div className="cal-legend"><div className="cal-legend-item">{t('facilities.today')}</div><div className="cal-legend-item">{t('facilities.selected')}</div><div className="cal-legend-item">{t('facilities.booked')}</div></div>
              </div>
              <div className="booking-form-panel">
                {!selectedDate ? <div className="booking-date-empty"><strong>{t('facilities.selectDate')}</strong><p>{t('facilities.availableSlots')}</p></div> : <form onSubmit={submitBooking} noValidate>
                  <h4>{t('facilities.selectTimeSlot')}</h4>
                  <p>{formatDate(`${selectedDate}T00:00:00Z`, locale)} · {facility}</p>
                  <div className="time-slots">{availableSlots.map((slot) => {
                    const key = `${slot[0]}-${slot[1]}`;
                    const taken = bookings.some((booking) => booking.facility === facility
                      && new Date(booking.date).toISOString().slice(0, 10) === selectedDate
                      && booking.startTime === slot[0]
                      && ['Pending', 'Confirmed'].includes(booking.status));
                    const label = `${formatTime(slot[0], locale)}–${formatTime(slot[1], locale)}`;
                    return <button type="button" key={key} className={`time-slot${selectedSlot === slot ? ' selected' : ''}`} disabled={taken || !verified} aria-pressed={selectedSlot === slot} onClick={() => setSelectedSlot(slot)}>{label}{taken ? ` · ${t('facilities.booked')}` : ''}</button>;
                  })}</div>
                  <label className="form-label" htmlFor="booking-purpose">{t('facilities.purpose')}</label>
                  <input id="booking-purpose" className="form-control" value={purpose} onChange={(event) => setPurpose(event.target.value)} maxLength="1000" disabled={!verified || saving} required />
                  {fieldError && <p className="resident-form-error" role="alert">{fieldError}</p>}
                  {serverError && <p className="resident-form-error" role="alert">{serverError}</p>}
                  {success && <p className="resident-form-success" role="status">{t('facilities.bookingSuccessMessage')}</p>}
                  <button type="submit" className="btn btn-primary resident-auth-submit" disabled={!verified || saving}>{saving ? t('facilities.bookingLoading') : t('facilities.confirmBooking')}</button>
                </form>}
              </div>
            </div>
          </div>
        </div>
        <section className="card resident-bookings">
          <h3>{t('facilities.myBookings')}</h3>
          {!resident ? <p>{t('tracking.loginToSeeBookings')} <button type="button" className="resident-inline-button" onClick={openAuth}>{t('auth.login')}</button></p>
            : listError ? <p className="resident-form-error" role="alert">{listError} <button type="button" className="resident-inline-button" onClick={loadBookings}>{t('request.reload')}</button></p>
              : listLoading && !bookings.length ? <p role="status">{t('facilities.loadingBookings')}</p>
                : !bookings.length ? <p>{t('tracking.noBookings')}</p>
                  : <div className="table-responsive"><table className="resident-list-table"><thead><tr><th>{t('facilities.selectFacility')}</th><th>{t('facilities.bookingDate')}</th><th>{t('facilities.startTime')}</th><th>{t('facilities.endTime')}</th><th>{t('facilities.bookingPurpose')}</th><th>{t('facilities.bookingStatus')}</th></tr></thead>
                    <tbody>{bookings.map((booking) => <tr key={booking._id}><td>{booking.facility}</td><td>{formatDate(booking.date, locale)}</td><td>{formatTime(booking.startTime, locale)}</td><td>{formatTime(booking.endTime, locale)}</td><td>{booking.purpose}</td><td><span className={`tracking-badge request-${booking.status.toLowerCase().replace(/\s+/g, '-')}`}>{t(`facilities.status.${booking.status}`)}</span></td></tr>)}</tbody>
                  </table></div>}
        </section>
      </div>
    </section>
  );
}

export default Facilities;
