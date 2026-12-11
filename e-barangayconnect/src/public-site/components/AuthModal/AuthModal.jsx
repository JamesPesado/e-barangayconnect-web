import React, { useEffect, useState } from 'react';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';
import { useResidentAuth } from '../../../shared/context/ResidentAuthContext';
import '../Modals/Modals.css';

const initialRegistration = {
  fullName: '', email: '', password: '', contactNumber: '', address: '',
};

function AuthModal() {
  const { t } = usePublicLanguage();
  const { resident, login, register, logout } = useResidentAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [details, setDetails] = useState(initialRegistration);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const show = (event) => {
      setTab(event.detail === 'register' ? 'register' : 'login');
      setOpen(true);
      setErrors({});
      setMessage('');
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('ebc:open-auth', show);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('ebc:open-auth', show);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const close = () => setOpen(false);
  const switchTab = (next) => {
    setTab(next);
    setErrors({});
    setMessage('');
    setIsError(false);
  };
  const validateRegistration = () => {
    const next = {};
    const fullName = details.fullName.trim();
    if (fullName.length < 2 || fullName.length > 120 || !/^[A-Za-zÀ-ÿ .'-]+$/.test(fullName)) {
      next.fullName = t('auth.validationName');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())) next.email = t('auth.validationEmail');
    if (details.password.length < 8) next.password = t('auth.passwordError');
    if (!/^(?:\+?63|0)9\d{9}$/.test(details.contactNumber.replace(/[\s-]/g, ''))) next.contactNumber = t('auth.validationPhone');
    if (details.address.trim().length < 5) next.address = t('auth.validationAddress');
    setErrors(next);
    return !Object.keys(next).length;
  };
  const submitLogin = async (event) => {
    event.preventDefault();
    setErrors({});
    setMessage('');
    if (!email.trim() || !password) {
      setErrors({ form: t('auth.fillFields') });
      return;
    }
    setSaving(true);
    try {
      await login(email.trim(), password);
      setMessage(t('auth.welcome'));
      setIsError(false);
      close();
    } catch (error) {
      setMessage(error.message || t('auth.loginError'));
      setIsError(true);
    } finally {
      setSaving(false);
    }
  };
  const submitRegistration = async (event) => {
    event.preventDefault();
    setMessage('');
    if (!validateRegistration()) return;
    setSaving(true);
    try {
      await register({
        ...details,
        fullName: details.fullName.trim(),
        email: details.email.trim(),
        contactNumber: details.contactNumber.trim(),
        address: details.address.trim(),
      });
      setMessage(t('auth.pendingRegistration'));
      setIsError(false);
      setDetails(initialRegistration);
    } catch (error) {
      console.error('Resident registration failed:', error);
      setMessage(error.message || t('auth.registerError'));
      setIsError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`modal-overlay${open ? ' active' : ''}`} id="authModal" onMouseDown={(event) => {
      if (event.target === event.currentTarget) close();
    }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="resident-auth-title">
        <div className="modal-header">
          <h3 id="resident-auth-title">{t('auth.residentPortal')}</h3>
          <button type="button" className="modal-close" aria-label={t('nav.closeDialog')} onClick={close}>✕</button>
        </div>
        <div className="modal-body">
          {resident ? <div className="resident-account">
            <p><strong>{resident.fullName}</strong></p>
            <p>{t('auth.verificationStatus')}: <strong>{t(`auth.status.${resident.verificationStatus}`)}</strong></p>
            {resident.verificationStatus !== 'Verified' && <p role="status">{t('auth.verificationRequired')}</p>}
            <button type="button" className="btn btn-secondary" onClick={() => { logout(); close(); }}>{t('auth.logout')}</button>
          </div> : <>
            <div className="modal-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'login'} className={`modal-tab${tab === 'login' ? ' active' : ''}`} onClick={() => switchTab('login')}>{t('auth.login')}</button>
              <button type="button" role="tab" aria-selected={tab === 'register'} className={`modal-tab${tab === 'register' ? ' active' : ''}`} onClick={() => switchTab('register')}>{t('nav.register')}</button>
            </div>
            {tab === 'login' ? <form className="auth-form active" onSubmit={submitLogin} noValidate>
              <label className="form-label" htmlFor="loginEmail">{t('auth.email')}</label>
              <input id="loginEmail" type="email" autoComplete="username" className="form-control" value={email} onChange={(event) => setEmail(event.target.value)} required />
              <label className="form-label" htmlFor="loginPass">{t('auth.password')}</label>
              <input id="loginPass" type="password" autoComplete="current-password" className="form-control" value={password} onChange={(event) => setPassword(event.target.value)} required />
              {errors.form && <p className="resident-form-error" role="alert">{errors.form}</p>}
              <button type="submit" className="btn btn-primary resident-auth-submit" disabled={saving}>{saving ? t('features.submitting') : t('auth.login')}</button>
              <p>{t('auth.noAccount')} <button type="button" className="resident-inline-button" onClick={() => switchTab('register')}>{t('auth.registerHere')}</button></p>
            </form> : <form className="auth-form active" onSubmit={submitRegistration} noValidate>
              <label className="form-label" htmlFor="regFullName">Complete Name *</label>
              <input id="regFullName" name="fullName" type="text" autoComplete="name" className="form-control" placeholder="Juan Dela Cruz" value={details.fullName} onChange={(event) => setDetails({ ...details, fullName: event.target.value })} required />
              {errors.fullName && <span className="resident-form-error">{errors.fullName}</span>}
              <label className="form-label" htmlFor="regEmail">{t('auth.emailRequired')}</label>
              <input id="regEmail" name="email" type="email" autoComplete="email" className="form-control" value={details.email} onChange={(event) => setDetails({ ...details, email: event.target.value })} required />
              {errors.email && <span className="resident-form-error">{errors.email}</span>}
              <label className="form-label" htmlFor="regPassword">{t('auth.passwordRequired')}</label>
              <input id="regPassword" type="password" autoComplete="new-password" className="form-control" value={details.password} onChange={(event) => setDetails({ ...details, password: event.target.value })} minLength="8" required />
              {errors.password && <span className="resident-form-error">{errors.password}</span>}
              <label className="form-label" htmlFor="regContact">{t('auth.contactNumber')}</label>
              <input id="regContact" type="tel" autoComplete="tel" className="form-control" value={details.contactNumber} onChange={(event) => setDetails({ ...details, contactNumber: event.target.value })} required />
              {errors.contactNumber && <span className="resident-form-error">{errors.contactNumber}</span>}
              <label className="form-label" htmlFor="regAddress">{t('auth.address')}</label>
              <input id="regAddress" autoComplete="street-address" className="form-control" value={details.address} onChange={(event) => setDetails({ ...details, address: event.target.value })} required />
              {errors.address && <span className="resident-form-error">{errors.address}</span>}
              <button type="submit" className="btn btn-primary resident-auth-submit" disabled={saving}>{saving ? t('features.submitting') : t('auth.createAccount')}</button>
              <p>{t('auth.existingAccount')} <button type="button" className="resident-inline-button" onClick={() => switchTab('login')}>{t('auth.loginHere')}</button></p>
            </form>}
          </>}
          {message && <p className={isError ? 'resident-form-error' : 'resident-form-success'} role={isError ? 'alert' : 'status'}>{message}</p>}
        </div>
      </section>
    </div>
  );
}

export default AuthModal;
