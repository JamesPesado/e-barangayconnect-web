export function getStaffActor(session) {
  const identifier = String(session?._id || session?.id || session?.email || 'staff').trim();
  const name = String(session?.fullName || session?.name || '').trim();
  return {
    id: identifier,
    name: name || 'Staff',
  };
}

function nameParts(name) {
  return String(name || '').trim()
    .replace(/^(?:sec(?:retary)?\.?|hon\.?|mr\.?|mrs\.?|ms\.?|dr\.?|atty\.?)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean);
}

export function getStaffInitials(name) {
  const parts = nameParts(name);
  if (!parts.length) return 'S';
  return parts.length > 1
    ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
    : parts[0][0].toUpperCase();
}

export function getStaffFirstName(name) {
  return nameParts(name)[0] || 'there';
}

const adminValueLabels = {
  verified: 'Verified',
  'not verified': 'Not verified',
  processing: 'Processing',
  'ready for release': 'Ready for Release',
  ready_for_release: 'Ready for Release',
  'ready for pickup': 'Ready for pickup',
  accident_injury: 'Accident / injury',
  difficulty_breathing: 'Difficulty breathing',
  elderly_pwd: 'Elderly / PWD',
  fever_illness: 'Fever / illness',
  pregnancy: 'Pregnancy',
  under_review: 'Under review',
  ready_for_pickup: 'Ready for pickup',
  pending: 'Pending',
  'under review': 'Under review',
  submitted: 'Submitted',
  received: 'Received',
  released: 'Released',
  rejected: 'Rejected',
  responding: 'Responding',
  resolved: 'Resolved',
  dispatched: 'Dispatched',
  completed: 'Completed',
  cancelled: 'Cancelled',
  confirmed: 'Confirmed',
  admin: 'Administrator',
};

export function formatAdminLabel(value) {
  const raw = String(value || '').trim();
  if (!raw) return '—';
  return adminValueLabels[raw.toLowerCase()]
    || raw.replace(/[_-]+/g, ' ').toLowerCase().replace(/^./, (letter) => letter.toUpperCase());
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const options = { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' };
  const dateLabel = new Intl.DateTimeFormat('en-PH', options).format(date);
  const hasTime = value instanceof Date || typeof value === 'number' || /\d{2}:\d{2}/.test(String(value));
  if (!hasTime) return dateLabel;
  const timeLabel = new Intl.DateTimeFormat('en-PH', {
    hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
  }).format(date);
  return `${dateLabel}, ${timeLabel}`;
}

export function statusLabel(status) {
  return adminValueLabels[String(status || '').toLowerCase()]
    || adminValueLabels[String(status || '').toLowerCase().replace(/[\s-]+/g, '_')]
    || formatAdminLabel(status);
}

