import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { apiRequest } from './shared/api';
import { formatAdminLabel, formatDate, getStaffActor, getStaffInitials } from './admin/utils';
import { profileApplicant, validateDocumentRequest } from './public-site/components/RequestForm/RequestForm';

jest.mock('./shared/api', () => ({ apiRequest: jest.fn() }));
jest.mock('@vercel/blob/client', () => ({ upload: jest.fn() }), { virtual: true });

const resident = {
  _id: 'resident-1',
  fullName: 'Test Resident',
  role: 'resident',
  verificationStatus: 'Pending',
};
const originalFetch = global.fetch;
const validJpegFile = () => new File([Uint8Array.from([0xff, 0xd8, 0xff, 0x00])], 'id.jpg', { type: 'image/jpeg' });

function fillBaseRequestFields() {
  const values = {
    'Date of Birth *': '1990-01-15',
    'Sex *': 'Male',
    'Civil Status *': 'Single',
    'Citizenship / Nationality *': 'Filipino',
    'House No., Street *': '12 Sample Street',
    'Contact Number *': '09171234567',
    'Email Address *': 'juan@example.test',
  };
  Object.entries(values).forEach(([label, value]) => fireEvent.change(screen.getByLabelText(label), { target: { value } }));
}

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  window.localStorage.clear();
  apiRequest.mockReset();
  apiRequest.mockImplementation(async (url, options = {}) => {
    if (url === '/api/auth/me') return { user: resident };
    if (url === '/api/auth/login') {
      return { token: 'resident-token', user: { ...resident, verificationStatus: 'Verified' } };
    }
    if (url === '/api/auth/register') return { user: resident };
    if (url === '/api/requests/mine') return { requests: [] };
    if (url === '/api/bookings/mine') return { bookings: [] };
    if (url === '/api/requests' && options.method === 'POST') {
      return { request: { referenceNo: 'EBC-2026-000001' } };
    }
    return {};
  });
});

afterEach(() => {
  global.fetch = originalFetch;
});

function mockAdminApi() {
  const dataFor = (path) => {
    if (path === '/api/auth/me') return { user: { _id: 'admin-1', fullName: 'Test Administrator', role: 'admin' } };
    if (path === '/api/auth/login') return { token: 'test-admin-token', user: { _id: 'admin-1', fullName: 'Test Administrator', role: 'admin' } };
    if (path === '/api/admin/stats') return { pendingRequests: 0, openReports: 0, activeAmbulance: 0, pendingBookings: 0, pendingResidents: 0 };
    if (path === '/api/admin/notifications') return { notifications: [], unreadCount: 0 };
    if (path === '/api/admin/residents') return { residents: [] };
    if (path.startsWith('/api/admin/requests')) return { requests: [], total: 0, totalPages: 0, page: 1 };
    if (path.startsWith('/api/admin/reports')) return { reports: [] };
    if (path.startsWith('/api/admin/ambulance')) return { ambulance: [], activeCount: 0 };
    if (path.startsWith('/api/admin/bookings')) return { bookings: [] };
    return {};
  };
  global.fetch = jest.fn(async (url) => {
    const path = new URL(url, window.location.origin).pathname;
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: dataFor(path) }),
    };
  });
}

function mockStatusUpdateAdminApi({ ambulance, report }) {
  const jsonResponse = (data) => ({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data }),
  });
  global.fetch = jest.fn(async (url, options = {}) => {
    const path = new URL(url, window.location.origin).pathname;
    if (path === '/api/auth/me') return jsonResponse({ user: { _id: 'admin-1', fullName: 'Test Administrator', role: 'admin' } });
    if (path === '/api/admin/stats') return jsonResponse({ pendingRequests: 0, openReports: 0, activeAmbulance: 0, pendingBookings: 0, pendingResidents: 0 });
    if (path === '/api/admin/notifications') return jsonResponse({ notifications: [], unreadCount: 0 });
    if (path === '/api/admin/ambulance') return jsonResponse({ ambulance: ambulance ? [{ ...ambulance }] : [], activeCount: ambulance ? 1 : 0 });
    if (path === `/api/admin/ambulance/${ambulance?._id}` && options.method === 'PATCH') {
      ambulance.status = JSON.parse(options.body).status;
      return jsonResponse({ ambulance: { ...ambulance } });
    }
    if (path === '/api/admin/reports') return jsonResponse({ reports: report ? [{ ...report }] : [] });
    if (path === `/api/admin/reports/${report?._id}/open`) return jsonResponse({ report: { ...report } });
    if (path === `/api/admin/reports/${report?._id}` && options.method === 'PATCH') {
      report.status = JSON.parse(options.body).status;
      report.statusHistory.push({ status: report.status, note: '' });
      return jsonResponse({ report: { ...report } });
    }
    if (path === `/api/admin/reports/${report?._id}`) return jsonResponse({ report: { ...report } });
    return jsonResponse({});
  });
}

test('public portal renders without legacy mock data or admin UI', () => {
  const { container } = render(<App />);

  expect(container.querySelector('#navbar')).toBeInTheDocument();
  expect(container.querySelector('#request')).toBeInTheDocument();
  expect(container.querySelector('#facilities')).toBeInTheDocument();
  expect(container.querySelector('.admin-sidebar')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Track Your Request' })).toBeInTheDocument();
});

test('tracking defaults to Documents and only offers Documents and Reports tabs', () => {
  render(<App />);

  expect(screen.getByRole('tab', { name: 'Documents' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: 'Reports' })).toHaveAttribute('aria-selected', 'false');
  expect(screen.queryByRole('tab', { name: 'Ambulance' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Ambulance requests do not have a public tracking reference/)).not.toBeInTheDocument();
});

test('document tracking requires resident sign-in before reference lookup', () => {
  render(<App />);

  expect(screen.queryByLabelText('Reference Number')).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Log In' }).length).toBeGreaterThan(0);
});

test('resident tracking displays the new document request statuses', async () => {
  window.localStorage.setItem('ebc-resident-token', 'resident-token');
  apiRequest.mockImplementation(async (url) => {
    if (url === '/api/auth/me') return { user: { ...resident, verificationStatus: 'Verified' } };
    if (url === '/api/requests/mine') return {
      requests: [
        { _id: 'request-1', referenceNo: 'EBC-2026-000001', documentType: 'Barangay Clearance', status: 'Processing' },
        { _id: 'request-2', referenceNo: 'EBC-2026-000002', documentType: 'Indigency Certificate', status: 'Ready for Release' },
      ],
    };
    return {};
  });
  render(<App />);

  expect(await screen.findByText('Processing')).toBeInTheDocument();
  expect(screen.getByText('Ready for Release')).toBeInTheDocument();
});

test('admin display helpers format enum values, dates, and staff identity', () => {
  expect(formatAdminLabel('accident_injury')).toBe('Accident / injury');
  expect(formatAdminLabel('difficulty_breathing')).toBe('Difficulty breathing');
  expect(formatDate('2026-11-28T01:17:00+08:00')).toBe('Nov 28, 2026, 1:17 AM');
  expect(formatDate('not-a-date')).toBe('—');
  expect(getStaffActor({ id: 'juan', name: 'Juan Dela Cruz' })).toEqual({ id: 'juan', name: 'Juan Dela Cruz' });
  expect(getStaffInitials('Juan Dela Cruz')).toBe('JC');
});

test('document request validation rejects invalid phone numbers and email addresses used as names', () => {
  const errors = validateDocumentRequest({
    firstName: 'resident@example.test',
    lastName: 'Dela Cruz',
    dateOfBirth: '1990-01-15',
    sex: 'Male',
    civilStatus: 'Single',
    citizenship: 'Filipino',
    houseStreet: '12 Sample Street',
    contactNumber: '0917-123-4567',
    email: 'juan@example.test',
  }, 'Barangay Clearance', {}, 'Employment', validJpegFile());

  expect(errors.contactNumber).toMatch(/Philippine mobile number/);
  expect(errors.firstName).toMatch(/not an email address/);
  expect(errors.placeOfBirth).toBeUndefined();
});

test('document request accepts no ID but still rejects an invalid uploaded file', () => {
  const applicant = {
    firstName: 'Juan',
    lastName: 'Dela Cruz',
    dateOfBirth: '1990-01-15',
    sex: 'Male',
    civilStatus: 'Single',
    citizenship: 'Filipino',
    houseStreet: '12 Sample Street',
    contactNumber: '09171234567',
    email: 'juan@example.test',
  };
  expect(validateDocumentRequest(applicant, 'Barangay Clearance', {}, 'Employment', null)).toEqual({});
  expect(validateDocumentRequest(
    applicant,
    'Barangay Clearance',
    {},
    'Employment',
    new File(['invalid'], 'id.txt', { type: 'text/plain' }),
  ).idAttachment).toMatch(/JPG, PNG, or WEBP/);
});

test('request form profile autofill uses profile names and leaves email-only profiles blank', () => {
  expect(profileApplicant({ fullName: 'Juan Miguel Dela Cruz', email: 'juan@example.test' })).toMatchObject({
    firstName: 'Juan',
    middleName: 'Miguel Dela',
    lastName: 'Cruz',
  });
  expect(profileApplicant({ fullName: 'juan@example.test', email: 'juan@example.test' }).firstName).toBe('');
  expect(profileApplicant({ email: 'juan@example.test' }).firstName).toBe('');
});

test('admin login remains API-backed and clears its separate session token', async () => {
  mockAdminApi();
  window.history.replaceState({}, '', '/admin/login');
  render(<App />);

  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(await screen.findByText('Test Administrator')).toBeInTheDocument();
  expect(window.localStorage.getItem('ebc-admin-token')).toBe('test-admin-token');
  expect(global.fetch).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({ method: 'POST' }));
  fireEvent.click(screen.getByRole('button', { name: /Log Out/ }));

  expect(await screen.findByRole('heading', { name: 'Staff sign in' })).toBeInTheDocument();
  expect(window.localStorage.getItem('ebc-admin-token')).toBeNull();
});

test('a direct admin route still redirects logged-out staff to sign in', async () => {
  window.history.replaceState({}, '', '/admin/residents');
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'Staff sign in' })).toBeInTheDocument();
});

test('admin can update ambulance status without an admin note', async () => {
  const ambulance = {
    _id: 'ambulance-1',
    patientName: 'Test Patient',
    contactNumber: '09171234567',
    location: '12 Sample Street',
    emergencyType: 'other',
    status: 'Pending',
    timeReceived: '2026-12-11T00:00:00.000Z',
    adminNotes: 'Keep existing note data',
  };
  window.localStorage.setItem('ebc-admin-token', 'test-admin-token');
  mockStatusUpdateAdminApi({ ambulance });
  window.history.replaceState({}, '', '/admin/ambulance');
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
  expect(await screen.findByRole('heading', { name: 'Ambulance request' })).toBeInTheDocument();
  expect(screen.queryByText('Admin notes')).not.toBeInTheDocument();
  expect(screen.queryByPlaceholderText('Add a note for staff records')).not.toBeInTheDocument();
  const saveButton = screen.getByRole('button', { name: 'Save update' });
  expect(saveButton).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Update status'), { target: { value: 'Dispatched' } });
  expect(saveButton).toBeEnabled();
  fireEvent.click(saveButton);

  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
    '/api/admin/ambulance/ambulance-1',
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status: 'Dispatched' }) }),
  ));
  expect(ambulance.adminNotes).toBe('Keep existing note data');
});

test('admin can update report status without a note and retain system history', async () => {
  const report = {
    _id: 'report-1',
    referenceNo: 'RPT-2026-000001',
    reportType: 'Damaged road',
    description: 'Pothole on the road.',
    location: '12 Sample Street',
    priority: 'Medium',
    isAnonymous: true,
    photos: [],
    status: 'Under review',
    statusHistory: [{ status: 'Submitted', note: 'Report submitted.', changedAt: '2026-12-11T00:00:00.000Z' }],
    submittedAt: '2026-12-11T00:00:00.000Z',
  };
  window.localStorage.setItem('ebc-admin-token', 'test-admin-token');
  mockStatusUpdateAdminApi({ report });
  window.history.replaceState({}, '', '/admin/reports');
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Open report' }));
  expect(await screen.findByRole('heading', { name: 'Community report' })).toBeInTheDocument();
  expect(await screen.findByText('Report submitted.')).toBeInTheDocument();
  await waitFor(() => expect(global.fetch.mock.calls.filter(([url]) => new URL(url, window.location.origin).pathname === '/api/admin/reports/report-1').length).toBeGreaterThanOrEqual(2));
  expect(screen.queryByLabelText('Note')).not.toBeInTheDocument();
  const saveButton = screen.getByRole('button', { name: 'Save update' });
  expect(saveButton).toBeDisabled();
  const reportStatus = screen.getByLabelText('Update status');
  fireEvent.change(reportStatus, { target: { value: 'Responding' } });
  expect(screen.getByLabelText('Update status')).toHaveValue('Responding');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save update' })).toBeEnabled());
  fireEvent.click(saveButton);

  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
    '/api/admin/reports/report-1',
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status: 'Responding' }) }),
  ));
  expect(report.statusHistory[0].note).toBe('Report submitted.');
});

test('admin can view request details and see when no ID was uploaded', async () => {
  const record = {
    _id: 'request-1',
    referenceNo: 'EBC-2026-000001',
    resident: { _id: 'resident-1', fullName: 'Test Resident', residentId: 'BT-001' },
    applicantDetails: { fullName: 'Test Resident', firstName: 'Test', lastName: 'Resident', houseStreet: '12 Sample Street' },
    documentType: 'Barangay Clearance',
    purpose: 'Employment',
    submittedAt: '2026-12-10T00:00:00.000Z',
    status: 'Pending',
    idAttachment: null,
    statusHistory: [],
  };
  window.localStorage.setItem('ebc-admin-token', 'test-admin-token');
  global.fetch = jest.fn(async (url) => {
    const path = new URL(url, window.location.origin).pathname;
    const data = path === '/api/auth/me'
      ? { user: { _id: 'admin-1', fullName: 'Test Administrator', role: 'admin' } }
      : path === '/api/admin/requests'
        ? { requests: [record], total: 1, totalPages: 1, page: 1 }
        : path === '/api/admin/requests/request-1'
          ? { request: record }
          : path === '/api/admin/settings/document-templates'
            ? { settings: { certificateStatuses: ['Ready for Release', 'Released'] }, templates: [] }
            : {};
    return { ok: true, status: 200, json: async () => ({ success: true, data }) };
  });
  window.history.replaceState({}, '', '/admin/requests');
  render(<App />);

  await screen.findByText('EBC-2026-000001');
  fireEvent.click(screen.getByRole('button', { name: 'View' }));

  expect(await screen.findByRole('heading', { name: 'Document request' })).toBeInTheDocument();
  expect(screen.getByText('No ID uploaded')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start processing' })).toBeInTheDocument();
});

test('public language toggle translates only public content', async () => {
  render(<App />);

  fireEvent.click(screen.getAllByRole('button', { name: 'TL' })[0]);
  expect(await screen.findByRole('heading', { name: 'Magsumbong ng Insidente' })).toBeInTheDocument();
  expect(document.documentElement).toHaveAttribute('lang', 'tl');
});

test('public theme toggle persists its selection', () => {
  render(<App />);
  const themeButton = screen.getByRole('button', { name: 'Toggle dark mode' });

  fireEvent.click(themeButton);
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(window.localStorage.getItem('theme')).toBe('dark');
});

test('registration creates a pending account and shows the verification message', async () => {
  render(<App />);
  fireEvent.click(screen.getAllByRole('button', { name: 'Register' })[0]);
  fireEvent.change(screen.getByLabelText('Complete Name *'), { target: { value: 'Test Resident' } });
  fireEvent.change(document.getElementById('regEmail'), { target: { value: 'resident@example.test' } });
  fireEvent.change(screen.getByLabelText('Password *'), { target: { value: 'safe-password' } });
  fireEvent.change(screen.getByLabelText('Contact number *'), { target: { value: '09171234567' } });
  fireEvent.change(screen.getByLabelText('Address in Barangay *'), { target: { value: '12 Sample Street' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

  expect(await screen.findByText(/Your account is pending verification by the barangay/)).toBeInTheDocument();
  expect(apiRequest).toHaveBeenCalledWith('/api/auth/register', expect.objectContaining({ method: 'POST' }));
  const registrationCall = apiRequest.mock.calls.find(([url]) => url === '/api/auth/register');
  const submittedDetails = JSON.parse(registrationCall[1].body);
  expect(submittedDetails.fullName).toBe('Test Resident');
  expect(submittedDetails.email).toBe('resident@example.test');
  expect(submittedDetails).not.toHaveProperty('purok');
  expect(document.querySelector('#regPurok')).not.toBeInTheDocument();
});

test('pending residents cannot submit document requests', async () => {
  window.localStorage.setItem('ebc-resident-token', 'pending-token');
  render(<App />);

  expect(await screen.findByText(/Your account is pending verification by the barangay/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Submit Document Request/ })).toBeDisabled();
  expect(apiRequest).not.toHaveBeenCalledWith('/api/requests', expect.objectContaining({ method: 'POST' }));
});

test('verified residents can submit a document request and receive its API reference', async () => {
  window.localStorage.setItem('ebc-resident-token', 'verified-token');
  apiRequest.mockImplementation(async (url, options = {}) => {
    if (url === '/api/auth/me') return { user: { ...resident, verificationStatus: 'Verified' } };
    if (url === '/api/requests' && options.method === 'POST') {
      return { request: { _id: 'request-1', referenceNo: 'EBC-2026-000001', documentType: 'Barangay Clearance', status: 'Pending' } };
    }
    if (url === '/api/requests/mine') return { requests: [] };
    if (url === '/api/bookings/mine') return { bookings: [] };
    return {};
  });
  render(<App />);

  await waitFor(() => expect(screen.getByLabelText('Document Type *')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Document Type *'), { target: { value: 'Barangay Clearance' } });
  fireEvent.change(screen.getByLabelText('Purpose / Reason *'), { target: { value: 'Employment requirement' } });
  fillBaseRequestFields();
  fireEvent.change(document.getElementById('idAttachment-input'), { target: { files: [validJpegFile()] } });
  await waitFor(() => expect(screen.getByText('Valid ID selected.')).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: /Submit Document Request/ }));

  expect(await screen.findByRole('heading', { name: 'Request Submitted!' })).toBeInTheDocument();
  expect(screen.getByText('Your request has been received. Your reference number is:')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /EBC-2026-000001/ })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /EBC-2026-000001/ })).toBeInTheDocument();
  const requestCall = apiRequest.mock.calls.find(([url]) => url === '/api/requests');
  expect(requestCall[1].method).toBe('POST');
  expect(requestCall[1].body).toBeInstanceOf(FormData);
  expect(requestCall[1].body.get('documentType')).toBe('Barangay Clearance');
  expect(requestCall[1].body.get('purpose')).toBe('Employment requirement');
  expect(requestCall[1].body.get('idAttachment')).toBeInstanceOf(File);
  const applicant = JSON.parse(requestCall[1].body.get('applicantDetails'));
  expect(applicant.firstName).toBe('Test');
  expect(applicant.middleName).toBe('');
  expect(applicant.lastName).toBe('Resident');
  expect(applicant).toMatchObject({
    dateOfBirth: '1990-01-15',
    sex: 'Male',
    civilStatus: 'Single',
    citizenship: 'Filipino',
  });
  expect(['suffix', 'yearsOfResidency', 'purok', 'placeOfBirth', 'cedulaNumber'].some((key) => key in applicant)).toBe(false);
  expect(JSON.parse(requestCall[1].body.get('documentDetails'))).toEqual({});
  expect(screen.queryByLabelText('Suffix (optional)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Purok *')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Place of birth *')).not.toBeInTheDocument();
});

test('verified residents can submit a request without an ID upload', async () => {
  window.localStorage.setItem('ebc-resident-token', 'verified-token');
  apiRequest.mockImplementation(async (url, options = {}) => {
    if (url === '/api/auth/me') return { user: { ...resident, verificationStatus: 'Verified' } };
    if (url === '/api/requests' && options.method === 'POST') {
      return { request: { _id: 'request-2', referenceNo: 'EBC-2026-000002', documentType: 'Barangay Clearance', status: 'Pending', submittedAt: new Date().toISOString() } };
    }
    if (url === '/api/requests/mine') return { requests: [] };
    if (url === '/api/bookings/mine') return { bookings: [] };
    return {};
  });
  render(<App />);

  await waitFor(() => expect(screen.getByLabelText('Document Type *')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Document Type *'), { target: { value: 'Barangay Clearance' } });
  fireEvent.change(screen.getByLabelText('Purpose / Reason *'), { target: { value: 'School requirement' } });
  fillBaseRequestFields();
  const idInput = screen.getByLabelText('Valid Government-Issued ID');
  expect(idInput).not.toHaveAttribute('required');
  expect(screen.getByText('Optional. Maaaring ipakita ang valid ID sa barangay hall bago i-release ang dokumento.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Submit Document Request/ }));

  expect(await screen.findByRole('heading', { name: 'Request Submitted!' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /EBC-2026-000002/ })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /EBC-2026-000002/ })).toBeInTheDocument();
  const requestCall = apiRequest.mock.calls.find(([url]) => url === '/api/requests');
  expect(requestCall[1].body.get('idAttachment')).toBeNull();
});

test('a repeated submit while the first request is pending sends only one API request', async () => {
  window.localStorage.setItem('ebc-resident-token', 'verified-token');
  let resolveSubmission;
  apiRequest.mockImplementation((url, options = {}) => {
    if (url === '/api/auth/me') return Promise.resolve({ user: { ...resident, verificationStatus: 'Verified' } });
    if (url === '/api/requests' && options.method === 'POST') {
      return new Promise((resolve) => { resolveSubmission = resolve; });
    }
    if (url === '/api/requests/mine') return Promise.resolve({ requests: [] });
    if (url === '/api/bookings/mine') return Promise.resolve({ bookings: [] });
    return Promise.resolve({});
  });
  render(<App />);

  await waitFor(() => expect(screen.getByLabelText('Document Type *')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Document Type *'), { target: { value: 'Barangay Clearance' } });
  fireEvent.change(screen.getByLabelText('Purpose / Reason *'), { target: { value: 'Employment requirement' } });
  fillBaseRequestFields();
  const form = document.getElementById('requestForm');
  fireEvent.submit(form);
  fireEvent.submit(form);

  expect(apiRequest.mock.calls.filter(([url]) => url === '/api/requests')).toHaveLength(1);
  resolveSubmission({ request: { _id: 'request-3', referenceNo: 'EBC-2026-000003', documentType: 'Barangay Clearance', status: 'Pending' } });
  expect(await screen.findByRole('button', { name: /EBC-2026-000003/ })).toBeInTheDocument();
});

test('a failed document request shows an error and keeps all entered form values', async () => {
  window.localStorage.setItem('ebc-resident-token', 'verified-token');
  apiRequest.mockImplementation(async (url, options = {}) => {
    if (url === '/api/auth/me') return { user: { ...resident, verificationStatus: 'Verified' } };
    if (url === '/api/requests' && options.method === 'POST') {
      const error = new Error('SERVER_ERROR');
      error.code = 'SERVER_ERROR';
      throw error;
    }
    if (url === '/api/requests/mine') return { requests: [] };
    if (url === '/api/bookings/mine') return { bookings: [] };
    return {};
  });
  render(<App />);

  await waitFor(() => expect(screen.getByLabelText('Document Type *')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Document Type *'), { target: { value: 'Barangay Clearance' } });
  fireEvent.change(screen.getByLabelText('Purpose / Reason *'), { target: { value: 'Employment requirement' } });
  fillBaseRequestFields();
  fireEvent.click(screen.getByRole('button', { name: /Submit Document Request/ }));

  expect(await screen.findByText('Your request could not be saved. Please try again.')).toBeInTheDocument();
  expect(screen.getByLabelText('Purpose / Reason *')).toHaveValue('Employment requirement');
  expect(screen.getByLabelText('First Name *')).toHaveValue('Test');
  expect(screen.getByLabelText('Email Address *')).toHaveValue('juan@example.test');
});

test('facility booking submits through the API and refreshes the resident list', async () => {
  window.localStorage.setItem('ebc-resident-token', 'verified-token');
  apiRequest.mockImplementation(async (url, options = {}) => {
    if (url === '/api/auth/me') return { user: { ...resident, verificationStatus: 'Verified' } };
    if (url === '/api/bookings/mine') return { bookings: [] };
    if (url === '/api/bookings' && options.method === 'POST') return { booking: { _id: 'booking-1' } };
    return {};
  });
  const { container } = render(<App />);

  const futureDays = Array.from(container.querySelectorAll('#bookingSection .cal-grid button:not(:disabled)'));
  fireEvent.click(futureDays[1]);
  await waitFor(() => expect(container.querySelector('.time-slot')).toBeEnabled());
  fireEvent.click(container.querySelector('.time-slot'));
  fireEvent.change(screen.getByLabelText('Purpose of Booking *'), { target: { value: 'Community meeting' } });
  fireEvent.change(document.getElementById('bookingIdAttachment-input'), { target: { files: [validJpegFile()] } });
  await waitFor(() => expect(screen.getByText('Valid ID selected.')).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: /Confirm Booking/ }));

  await waitFor(() => expect(apiRequest.mock.calls.some(([url]) => url === '/api/bookings')).toBe(true));
  const bookingCall = apiRequest.mock.calls.find(([url]) => url === '/api/bookings');
  expect(bookingCall[1].method).toBe('POST');
  expect(bookingCall[1].body).toBeInstanceOf(FormData);
  expect(bookingCall[1].body.get('purpose')).toBe('Community meeting');
  expect(await screen.findByText('Your booking request was submitted.')).toBeInTheDocument();
  expect(apiRequest).toHaveBeenCalledWith('/api/bookings/mine');
});

test('guest reports are posted anonymously and display the generated reference', async () => {
  apiRequest.mockImplementation(async (url, options = {}) => {
    if (url === '/api/reports' && options.method === 'POST') {
      return { report: { referenceNo: 'RPT-2026-000001', reportType: 'Flooding / clogged drainage', location: 'Purok 2', status: 'Submitted', submittedAt: new Date().toISOString() } };
    }
    return {};
  });
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: /Flooding \/ clogged drainage/ }));
  fireEvent.change(screen.getByLabelText('Short title *'), { target: { value: 'Drain blocked near footbridge' } });
  fireEvent.change(screen.getByLabelText('Detailed description *'), { target: { value: 'Water is collecting near the footbridge after the heavy rain.' } });
  fireEvent.change(screen.getByLabelText('Purok / street / landmark *'), { target: { value: 'Purok 2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

  expect(await screen.findByText('RPT-2026-000001')).toBeInTheDocument();
  const options = apiRequest.mock.calls.find(([url]) => url === '/api/reports')[1];
  const payload = JSON.parse(options.body.get('report'));
  expect(payload).toMatchObject({ reportType: 'Flooding / clogged drainage', isAnonymous: true });
  expect(options.body.getAll('photos')).toHaveLength(0);
});

test('ambulance submission is unauthenticated and tells callers to use the hotline for emergencies', async () => {
  window.history.replaceState({}, '', '/#ambulance-request');
  apiRequest.mockImplementation(async (url, options = {}) => {
    if (url === '/api/ambulance') {
      return { ambulance: { patientName: 'Test Patient', location: 'Purok 2', timeReceived: new Date().toISOString() } };
    }
    return {};
  });
  render(<App />);

  expect(await screen.findByText('Ambulance transport request')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Patient name *'), { target: { value: 'Test Patient' } });
  fireEvent.change(screen.getByLabelText('Age *'), { target: { value: '30' } });
  fireEvent.change(document.getElementById('ambulance-sex'), { target: { value: 'female' } });
  fireEvent.change(screen.getByLabelText('Contact person name *'), { target: { value: 'Caller' } });
  fireEvent.change(screen.getByLabelText('Contact person phone *'), { target: { value: '09171234567' } });
  fireEvent.change(screen.getByLabelText('Patient condition / reason *'), { target: { value: 'accident_injury' } });
  fireEvent.change(screen.getByLabelText('Purok / street / landmark'), { target: { value: 'Purok 2' } });
  fireEvent.change(screen.getByLabelText('Destination hospital / clinic *'), { target: { value: 'GMA District Hospital' } });
  fireEvent.click(screen.getByLabelText(/I understand false requests may be penalized/));
  fireEvent.change(document.getElementById('ambulanceIdAttachment-input'), { target: { files: [validJpegFile()] } });
  await waitFor(() => expect(screen.getByText('Valid ID selected.')).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

  await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/api/ambulance', expect.objectContaining({
    method: 'POST',
    skipAuth: true,
  })));
  expect(await screen.findByText(/For life-threatening cases, call the barangay or emergency hotline now/)).toBeInTheDocument();
});
