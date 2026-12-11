const legacyStatuses = {
  'Under review': 'Processing',
  'Ready for pickup': 'Ready for Release',
};

export function canonicalDocumentRequestStatus(status) {
  return legacyStatuses[status] || status;
}
