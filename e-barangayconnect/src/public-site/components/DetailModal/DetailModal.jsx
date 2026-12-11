import React from 'react';
import '../Modals/Modals.css';

const markup = `<!-- ===== DETAIL MODAL ===== -->
<div class="modal-overlay" id="detailModal"><div class="modal" style="max-width:540px;" id="detailModalBox"></div></div>`;

function DetailModal() {
  return <div className="site-markup" dangerouslySetInnerHTML={{ __html: markup }} />;
}

export default DetailModal;
