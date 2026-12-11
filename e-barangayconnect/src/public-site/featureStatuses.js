export const reportStatusSteps = ['Submitted', 'Under review', 'Responding', 'Resolved'];
export const ambulanceStatusSteps = ['Received', 'Dispatched', 'On the way', 'Completed'];

export const reportStatusKeys = {
  Submitted: 'submitted',
  'Under review': 'review',
  Responding: 'responding',
  Resolved: 'resolved',
  Rejected: 'rejected',
};

export const ambulanceStatusKeys = {
  Received: 'pending',
  Dispatched: 'dispatched',
  'On the way': 'picked_up',
  Completed: 'completed',
  Cancelled: 'cancelled',
};
