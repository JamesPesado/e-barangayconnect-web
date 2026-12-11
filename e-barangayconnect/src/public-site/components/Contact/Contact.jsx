import React from 'react';
import './Contact.css';

const markup = `<!-- ===== CONTACT ===== -->
<section id="contact">
  <div class="container">
    <div class="contact-layout">
      <div class="contact-info">
        <div class="contact-header section-header">
          <div class="section-label">Contact</div>
          <h2>Barangay office information</h2>
        </div>
        <div class="contact-items">
          <div class="contact-item"><div class="contact-item-text"><h5>Office address</h5><p>Area D, Bkl 3, Lot 20, General Mariano Alvarez, Cavite </p></div></div>
          <div class="contact-item"><div class="contact-item-text"><h5>Telephone</h5><p>09123456789</p></div></div>
          <div class="contact-item"><div class="contact-item-text"><h5>Email</h5><p>barangaybenjamintirona@email.com</p></div></div>
          <div class="contact-item"><div class="contact-item-text"><h5>Official social media</h5><p>facebook.com/barangaybenjamintirona</p></div></div>
        </div>
        <div class="contact-feature-links">
          <a href="#report">Report an Incident</a>
          <a href="#ambulance">Ambulance Service &amp; Hotlines</a>
        </div>
      </div>
      <div class="office-hours">
        <strong class="office-hours-title">Office hours</strong>
        <div class="office-hours-section">
          <strong class="office-hours-heading">Barangay Hall</strong>
          <ul>
            <li>Monday to Friday: 8:00 AM – 5:00 PM</li>
            <li>No noon break for frontline services</li>
            <li>Saturday, Sunday and Holidays: Closed</li>
          </ul>
        </div>
        <div class="office-hours-section">
          <strong class="office-hours-heading">Document Requests</strong>
          <p class="office-hours-note">(Barangay Clearance, Certificate of Residency, Certificate of Indigency, and others)</p>
          <ul>
            <li>Walk-in: Monday to Friday, 8:00 AM – 5:00 PM</li>
            <li>Online: You may submit requests anytime through eBarangay Connect. Requests sent after office hours, on weekends, or on holidays will be processed on the next working day.</li>
          </ul>
        </div>
        <div class="office-hours-section">
          <strong class="office-hours-heading">Emergencies and Peace and Order</strong>
          <ul>
            <li>Barangay Tanod on duty: 24/7</li>
            <li>Emergency hotline: [09123456789]</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</section>`;

function Contact() {
  return <div className="site-markup" dangerouslySetInnerHTML={{ __html: markup }} />;
}

export default Contact;
