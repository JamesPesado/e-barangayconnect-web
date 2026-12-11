import React from 'react';
import './HowItWorks.css';

const markup = `<!-- ===== HOW IT WORKS ===== -->
<section id="how-it-works">
  <div class="container">
    <div class="how-head section-header">
      <div class="section-label">Document requests</div>
      <h2 class="section-title">How to request a document</h2>
      <p class="section-sub">Submit a request online, then follow its status using your reference number.</p>
    </div>
    <ol class="steps-list">
      <li><span>1</span><div><h3>Choose a document</h3><p>Select the document, fill in the request form, and submit your details.</p></div></li>
      <li><span>2</span><div><h3>Wait for staff review</h3><p>Barangay staff will review the information and update the request status.</p></div></li>
      <li><span>3</span><div><h3>Track and collect</h3><p>Use your reference number to check progress. Follow the staff instructions when the document is ready.</p></div></li>
    </ol>
  </div>
</section>`;

function HowItWorks() {
  return <div className="site-markup" dangerouslySetInnerHTML={{ __html: markup }} />;
}

export default HowItWorks;
