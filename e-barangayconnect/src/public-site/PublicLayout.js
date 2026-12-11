import React from 'react';
import './styles/base.css';
import '../shared/styles/tokens.css';
import Navbar from './components/Navbar/Navbar';
import Hero from './components/Hero/Hero';
import Services from './components/Services/Services';
import HowItWorks from './components/HowItWorks/HowItWorks';
import RequestForm from './components/RequestForm/RequestForm';
import RequestTracking from './components/RequestTracking/RequestTracking';
import Facilities from './components/Facilities/Facilities';
import About from './components/About/About';
import Contact from './components/Contact/Contact';
import Footer from './components/Footer/Footer';
import AuthModal from './components/AuthModal/AuthModal';
import DetailModal from './components/DetailModal/DetailModal';
import { PublicLanguageProvider } from '../i18n/PublicLanguageContext';
import ReportFeature from './components/ReportFeature/ReportFeature';
import AmbulanceFeature from './components/AmbulanceFeature/AmbulanceFeature';
import './components/FeatureMap/features.css';
import './styles/site-overrides.css';

function PublicLayout() {
  return (
    <PublicLanguageProvider>
      <div className="public-root">
        <a className="skip-link" href="#services">Skip to content</a>
        <Navbar />
        <main>
          <Hero />
          <Services />
          <ReportFeature />
          <AmbulanceFeature />
          <HowItWorks />
          <RequestForm />
          <RequestTracking />
          <Facilities />
          <About />
          <Contact />
        </main>
        <Footer />
        <AuthModal />
        <DetailModal />
      </div>
    </PublicLanguageProvider>
  );
}

export default PublicLayout;
