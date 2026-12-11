import React from 'react';
import heroBackground from '../../../assets/hero-bg.jpg';
import './About.css';

const markup = `<!-- ===== ABOUT ===== -->
<section id="about">
  <div class="container">
    <div class="about-layout">
      <figure class="about-visual"><img src="${heroBackground}" alt="" aria-hidden="true" /></figure>
      <div class="about-content">
        <div class="about-header section-header">
          <div class="section-label">About the barangay</div>
          <h2 class="section-title">Barangay Benjamin Tirona</h2>
          <p class="section-sub">This site lets residents send document and facility requests, track a request, or report an incident. Barangay staff review submissions and provide updates.</p>
        </div>
        <p class="about-confirm">Have questions about requirements, fees, or office hours? Send us a message through eBarangay Connect, and our staff will get back to you.</p>
      </div>
    </div>
  </div>
</section>`;

function About() {
  return <div className="site-markup" dangerouslySetInnerHTML={{ __html: markup }} />;
}

export default About;
