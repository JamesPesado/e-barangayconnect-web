import React, { useEffect } from 'react';
import barangayLogo from '../../../assets/logo.png';
import useTheme from '../../../shared/useTheme';
import { usePublicLanguage } from '../../../i18n/PublicLanguageContext';
import { useResidentAuth } from '../../../shared/context/ResidentAuthContext';
import './Navbar.css';

const themeToggleMarkup = `<button class="theme-toggle" type="button" aria-label="Toggle dark mode" aria-pressed="false">
  <svg class="theme-icon theme-icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/></svg>
  <svg class="theme-icon theme-icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>
</button>`;

const languageToggleMarkup = `<div class="language-toggle" role="group" aria-label="Language">
  <button type="button" data-language="en" aria-pressed="true">EN</button>
  <button type="button" data-language="tl" aria-pressed="false">TL</button>
</div>`;

function escapeMarkup(value) {
  return String(value || '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

function buildMarkup(resident, t) {
  return `<!-- ===== NAVBAR ===== -->
<nav id="navbar">
  <div class="container">
    <div class="nav-inner">
      <a href="#home" class="nav-logo">
        <img class="nav-logo-icon" src="${barangayLogo}" alt="" />
        <div class="nav-logo-text">
          <strong>eBarangay Connect</strong>
          <span>Digital Barangay Services</span>
        </div>
      </a>
      <ul class="nav-links">
        <li><a href="#home" class="active">Home</a></li>
        <li><a href="#services">Services</a></li>
        <li><a href="#request">Request</a></li>
        <li><a href="#track-request">Track Request</a></li>
        <li><a href="#report">Report</a></li>
        <li><a href="#ambulance">Ambulance</a></li>
        <li><a href="#facilities">Facilities</a></li>
        <li><a href="#about">About</a></li>
        <li><a href="#contact">Contact</a></li>
      </ul>
      <div class="nav-actions">
        ${languageToggleMarkup}
        ${themeToggleMarkup}
        <a class="btn emergency-nav-button" href="#ambulance">Emergency</a>
        ${resident
    ? `<span class="resident-nav-account">${escapeMarkup(resident.fullName)} · ${t(`auth.status.${resident.verificationStatus}`)}</span><button class="btn btn-secondary" data-resident-logout>${t('auth.logout')}</button>`
    : `<button class="btn btn-secondary" data-auth-tab="login">${t('auth.login')}</button><button class="btn btn-primary" data-auth-tab="register">${t('nav.register')}</button>`}
      </div>
      <button class="nav-toggle" id="navToggle" aria-label="Open navigation menu" aria-controls="mobileMenu" aria-expanded="false">
        <span></span><span></span><span></span>
      </button>
    </div>
  </div>
  <div class="mobile-menu" id="mobileMenu">
    <a href="#home">Home</a>
    <a href="#services">Services</a>
    <a href="#request">Request</a>
    <a href="#track-request">Track Request</a>
    <a href="#report">Report</a>
    <a href="#ambulance">Ambulance</a>
    <a href="#facilities">Facilities</a>
    <a href="#about">About</a>
    <a href="#contact">Contact</a>
    <div class="mobile-actions">
      ${languageToggleMarkup}
      <a class="btn emergency-nav-button" href="#ambulance">Emergency</a>
      <div class="mobile-auth-actions">
        ${resident
    ? `<span class="resident-nav-account">${escapeMarkup(resident.fullName)} · ${t(`auth.status.${resident.verificationStatus}`)}</span><button class="btn btn-secondary" data-resident-logout>${t('auth.logout')}</button>`
    : `<button class="btn btn-secondary" data-auth-tab="login">${t('auth.login')}</button><button class="btn btn-primary" data-auth-tab="register">${t('nav.register')}</button>`}
      </div>
    </div>
  </div>
  </nav>`;
}

function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const { language, setLanguage, t } = usePublicLanguage();
  const { resident, logout } = useResidentAuth();

  useEffect(() => {
    const navbar = document.getElementById('navbar');
    const mobileMenu = document.getElementById('mobileMenu');
    const navToggle = document.getElementById('navToggle');
    const themeButtons = navbar.querySelectorAll('.theme-toggle');
    const languageButtons = navbar.querySelectorAll('.language-toggle button');
    const authButtons = navbar.querySelectorAll('[data-auth-tab]');
    const logoutButtons = navbar.querySelectorAll('[data-resident-logout]');
    const handleLanguageChange = (event) => setLanguage(event.currentTarget.dataset.language);
    const openAuth = (event) => window.dispatchEvent(new CustomEvent('ebc:open-auth', { detail: event.currentTarget.dataset.authTab }));
    const logoutResident = () => logout();
    themeButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(theme === 'dark'));
      button.addEventListener('click', toggleTheme);
    });
    languageButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.language === language));
      button.addEventListener('click', handleLanguageChange);
    });
    authButtons.forEach((button) => button.addEventListener('click', openAuth));
    logoutButtons.forEach((button) => button.addEventListener('click', logoutResident));

    const closeMobileMenu = () => {
      mobileMenu.classList.remove('open');
      navToggle.setAttribute('aria-expanded', 'false');
      navToggle.setAttribute('aria-label', t('nav.openMenu'));
    };
    const toggleMobileMenu = () => {
      const isOpen = mobileMenu.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(isOpen));
      navToggle.setAttribute('aria-label', t(isOpen ? 'nav.closeMenu' : 'nav.openMenu'));
    };
    const handleOutsideClick = (event) => {
      if (!navbar.contains(event.target) && mobileMenu.classList.contains('open')) closeMobileMenu();
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && mobileMenu.classList.contains('open')) closeMobileMenu();
    };
    const handleResize = () => {
      if (window.innerWidth > 1024 && mobileMenu.classList.contains('open')) closeMobileMenu();
    };
    const updateNavigation = () => {
      navbar.classList.toggle('scrolled', window.scrollY > 20);
      const sections = ['home', 'services', 'request', 'track-request', 'report', 'ambulance', 'facilities', 'about', 'contact'];
      let currentSection = 'home';

      sections.forEach((id) => {
        const section = document.getElementById(id);
        if (section && window.scrollY >= section.offsetTop - 100) {
          currentSection = id;
        }
      });

      navbar.querySelectorAll('.nav-links a').forEach((link) => {
        link.classList.toggle('active', link.getAttribute('href') === `#${currentSection}`);
      });
    };

    navToggle.addEventListener('click', toggleMobileMenu);
    mobileMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMobileMenu);
    });
    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', updateNavigation);
    updateNavigation();

    return () => {
      navToggle.removeEventListener('click', toggleMobileMenu);
      themeButtons.forEach((button) => {
        button.removeEventListener('click', toggleTheme);
      });
      languageButtons.forEach((button) => {
        button.removeEventListener('click', handleLanguageChange);
      });
      authButtons.forEach((button) => button.removeEventListener('click', openAuth));
      logoutButtons.forEach((button) => button.removeEventListener('click', logoutResident));
      mobileMenu.querySelectorAll('a').forEach((link) => {
        link.removeEventListener('click', closeMobileMenu);
      });
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', updateNavigation);
    };
  }, [language, setLanguage, t, theme, toggleTheme, resident, logout]);

  return <div className="site-markup" dangerouslySetInnerHTML={{ __html: buildMarkup(resident, t) }} />;
}

export default Navbar;
