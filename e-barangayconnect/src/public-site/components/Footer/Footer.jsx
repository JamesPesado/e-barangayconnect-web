import React from 'react';
import barangayLogo from '../../../assets/logo.png';
import './Footer.css';

const markup = `<!-- ===== FOOTER ===== -->
<footer>
  <div class="container">
    <div class="footer-grid">
      <div class="footer-brand">
        <a href="#home" class="nav-logo"><img class="nav-logo-icon" src="${barangayLogo}" alt="" /><div class="nav-logo-text"><strong>eBarangay Connect</strong><span>Digital Barangay Services</span></div></a>
        <p>Request barangay documents, track a request, book a facility, or report an incident.</p>
      </div>
      <div class="footer-col"><h5>Services</h5><ul>
        <li><a href="#request">Barangay Clearance</a></li>
        <li><a href="#request">Certificate of Residency</a></li>
        <li><a href="#request">Indigency Certificate</a></li>
        <li><a href="#request">Business Clearance</a></li>
        <li><a href="#request">Good Moral Certificate</a></li>
        <li><a href="#report">Report an Incident</a></li>
        <li><a href="#ambulance">Ambulance Service</a></li>
      </ul></div>
      <div class="footer-col"><h5>Quick Links</h5><ul>
        <li><a href="#home">Home</a></li>
        <li><a href="#facilities">Book Facilities</a></li>
        <li><a href="#report">Report an Incident</a></li>
        <li><a href="#ambulance">Emergency Ambulance</a></li>
        <li><a href="#about">About</a></li>
        <li><a href="#contact">Contact</a></li>
      </ul></div>
      <div class="footer-col"><h5>Information</h5><ul>
        <li><a href="#about">About the barangay</a></li>
        <li><a href="#contact">Office Hours</a></li>
        <li><a href="/admin/login">Staff login</a></li>
      </ul></div>
    </div>
    <div class="footer-bottom">
      <span>© 2026 eBarangay Connect — Barangay Benjamin Tirona, Cavite. <span>All rights reserved.</span></span>
    </div>
  </div>
</footer>`;

function Footer() {
  return <div className="site-markup" dangerouslySetInnerHTML={{ __html: markup }} />;
}

export default Footer;
