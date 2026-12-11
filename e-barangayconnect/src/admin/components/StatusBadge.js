import React from 'react';
import { statusLabel } from '../utils';

const statusClassNames = {
  Submitted: 'submitted',
  'Under review': 'review',
  Processing: 'processing',
  'Ready for Release': 'ready-for-release',
  Responding: 'responding',
  Resolved: 'resolved',
  Rejected: 'rejected',
  Received: 'received',
  Dispatched: 'dispatched',
  'On the way': 'on-the-way',
  Completed: 'completed',
  Cancelled: 'cancelled',
};

function StatusBadge({ status }) {
  const statusClass = statusClassNames[status] || status;
  return <span className={`admin-status status-${statusClass.toLowerCase().replace(/\s+/g, '-')}`}>{statusLabel(status)}</span>;
}

export default StatusBadge;
