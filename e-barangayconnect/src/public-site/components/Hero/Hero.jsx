import React from 'react';
import heroBackground from '../../../assets/hero-bg.jpg';
import './Hero.css';

const markup = `<!-- ===== HERO ===== -->
<section id="home">
  <div class="hero-bg" style="background-image: linear-gradient(rgba(20, 27, 35, 0.44), rgba(20, 27, 35, 0.44)), url('${heroBackground}')"></div>
  <div class="hero-dots"></div>
  <div class="container">
    <div class="hero-inner">
      <div class="hero-content">
        <h1 class="hero-h1">Barangay Benjamin Tirona<br><em>Services for residents.</em></h1>
        <p class="hero-desc">Use this site to request a barangay document, track a request, book a facility, or report a concern. Barangay staff will review your submission.</p>
        <div class="hero-actions">
          <a href="#request" class="btn btn-primary">Request a Document</a>
          <a href="#report" class="btn btn-secondary">Report an Incident</a>
        </div>
      </div>
    </div>
  </div>
</section>`;

function Hero() {
  return <div className="site-markup" dangerouslySetInnerHTML={{ __html: markup }} />;
}

export default Hero;
