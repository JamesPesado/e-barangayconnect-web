import React, { useEffect } from 'react';
import './Services.css';

const markup = `<!-- ===== SERVICES ===== -->
<section id="services">
  <div class="container">
    <div class="services-head section-header">
      <div class="section-label">Document services</div>
      <h2 class="section-title">Barangay documents</h2>
      <p class="section-sub">Choose a document to start a request. Staff will confirm any requirements or fees that are not listed here.</p>
    </div>
    <div class="services-table-wrap">
      <table class="services-table">
        <thead><tr><th>Document</th><th>Requirements</th><th>Fee</th><th></th></tr></thead>
        <tbody>
          <tr><th scope="row">Barangay Clearance</th><td><span class="services-cell-label">Requirements</span>Valid ID and proof of residency.</td><td><span class="services-cell-label">Fee</span>FREE</td><td><button type="button" class="services-document-link" data-document-type="Barangay Clearance">Request</button></td></tr>
          <tr><th scope="row">Certificate of Residency</th><td><span class="services-cell-label">Requirements</span>Valid ID and proof of address (e.g., utility bill).</td><td><span class="services-cell-label">Fee</span>FREE</td><td><button type="button" class="services-document-link" data-document-type="Certificate of Residency">Request</button></td></tr>
          <tr><th scope="row">Indigency Certificate</th><td><span class="services-cell-label">Requirements</span>Valid ID and purpose of request.</td><td><span class="services-cell-label">Fee</span>FREE</td><td><button type="button" class="services-document-link" data-document-type="Indigency Certificate">Request</button></td></tr>
          <tr><th scope="row">Business Clearance</th><td><span class="services-cell-label">Requirements</span>Valid ID, DTI or SEC registration, and proof of business address.</td><td><span class="services-cell-label">Fee</span>FREE</td><td><button type="button" class="services-document-link" data-document-type="Business Clearance">Request</button></td></tr>
          <tr><th scope="row">Good Moral Certificate</th><td><span class="services-cell-label">Requirements</span>Valid ID and proof of residency.</td><td><span class="services-cell-label">Fee</span>FREE</td><td><button type="button" class="services-document-link" data-document-type="Good Moral Certificate">Request</button></td></tr>
          <tr><th scope="row">Solo Parent Certificate</th><td><span class="services-cell-label">Requirements</span>Valid ID, child's birth certificate, and proof of solo parent status.</td><td><span class="services-cell-label">Fee</span>FREE</td><td><button type="button" class="services-document-link" data-document-type="Solo Parent Certificate">Request</button></td></tr>
        </tbody>
      </table>
    </div>
    <div class="services-other">
      <h3>Other services</h3>
      <a href="#report">Report an Incident</a>
      <a href="#ambulance">Ambulance Service</a>
    </div>
  </div>
</section>`;

function Services() {
  useEffect(() => {
    const buttons = document.querySelectorAll('#services [data-document-type]');
    const selectDocument = (event) => {
      window.dispatchEvent(new CustomEvent('ebc:select-document', {
        detail: event.currentTarget.dataset.documentType,
      }));
    };
    buttons.forEach((button) => button.addEventListener('click', selectDocument));
    return () => buttons.forEach((button) => button.removeEventListener('click', selectDocument));
  }, []);
  return <div className="site-markup" dangerouslySetInnerHTML={{ __html: markup }} />;
}

export default Services;
