import type {
  ApplicationStatus,
  AttachmentCategory,
  AttachmentMeta,
  LetterApplication,
  PasswordResetRequest,
  SessionUser,
  SignatoryId,
  StaffAccountSummary,
} from '../types/lantera';

// Session token held strictly in JS memory (never localStorage/sessionStorage).
let memoryToken: string | null = null;
let googleTokenRefresher: (() => Promise<string | null>) | null = null;

export function setSessionToken(token: string | null): void {
  memoryToken = token;
}

export function setGoogleTokenRefresher(fn: (() => Promise<string | null>) | null): void {
  googleTokenRefresher = fn;
}

export function getSessionToken(): string | null {
  return memoryToken;
}

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  allowRetry = true
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { ...options, headers });
  if (
    res.status === 401 &&
    allowRetry &&
    googleTokenRefresher &&
    !url.startsWith('/api/auth/')
  ) {
    const refreshed = await googleTokenRefresher().catch(() => null);
    if (refreshed) {
      memoryToken = refreshed;
      return apiFetch<T>(url, options, false);
    }
  }
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    throw new Error(data?.error || `Permintaan gagal (${res.status}).`);
  }
  return data as T;
}

export const api = {
  getSetupStatus: () =>
    apiFetch<{ needsAdminSetup: boolean; adminUsernameHint: string; staffCount: number }>(
      '/api/auth/setup-status'
    ),

  setupInitialAdmin: (payload: { username: string; password: string; displayName: string }) =>
    apiFetch<{ token: string; user: SessionUser }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginLocal: (username: string, password: string) =>
    apiFetch<{ token: string; user: SessionUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  exchangeGoogleToken: (idToken: string) =>
    apiFetch<{ token: string; user: SessionUser }>('/api/auth/google-session', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),

  getMe: () => apiFetch<{ user: SessionUser }>('/api/auth/me'),

  submitForgotPassword: (payload: { username: string; contact: string; note?: string }) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEventTicket: () =>
    apiFetch<{ ticket: string }>('/api/events/ticket', { method: 'POST' }),

  listSupervisors: () =>
    apiFetch<{
      supervisors: { username: string; displayName: string; signatoryId?: SignatoryId }[];
    }>('/api/supervisors'),

  listApplications: () =>
    apiFetch<{ applications: LetterApplication[] }>('/api/applications'),

  getApplication: (id: string) =>
    apiFetch<{ application: LetterApplication }>(`/api/applications/${encodeURIComponent(id)}`),

  createApplication: (payload: Record<string, unknown>) =>
    apiFetch<{ application: LetterApplication }>('/api/applications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resubmitApplication: (id: string, payload: Record<string, unknown>) =>
    apiFetch<{ application: LetterApplication }>(
      `/api/applications/${encodeURIComponent(id)}/resubmit`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  uploadAttachment: (
    appId: string,
    payload: {
      category: AttachmentCategory;
      fileName: string;
      mimeType: string;
      contentBase64: string;
    }
  ) =>
    apiFetch<{ attachment: AttachmentMeta }>(
      `/api/applications/${encodeURIComponent(appId)}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  fetchAttachmentBlob: async (appId: string, attachmentId: string): Promise<Blob> => {
    const res = await fetch(
      `/api/uploads/${encodeURIComponent(appId)}/${encodeURIComponent(attachmentId)}`,
      {
        headers: memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {},
      }
    );
    if (!res.ok) {
      throw new Error('Gagal mengunduh berkas lampiran.');
    }
    return res.blob();
  },

  verifyApplication: (
    id: string,
    payload: {
      decision: 'APPROVE' | 'REJECT';
      note?: string;
      declarationChecked?: boolean;
      assignedSignatoryId?: SignatoryId;
      assignedSupervisorUsername?: string;
    }
  ) =>
    apiFetch<{ application: LetterApplication }>(
      `/api/applications/${encodeURIComponent(id)}/verify`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  bypassApplication: (
    id: string,
    payload: {
      targetStatus: ApplicationStatus;
      note: string;
      assignedSignatoryId?: SignatoryId;
    }
  ) =>
    apiFetch<{ application: LetterApplication }>(
      `/api/applications/${encodeURIComponent(id)}/bypass`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  markPrinted: (id: string) =>
    apiFetch<{ application: LetterApplication }>(
      `/api/applications/${encodeURIComponent(id)}/mark-printed`,
      { method: 'POST' }
    ),

  saveDriveArchive: (id: string, payload: { driveFileId: string; drivePdfUrl: string }) =>
    apiFetch<{ application: LetterApplication }>(
      `/api/applications/${encodeURIComponent(id)}/drive-archive`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  deleteApplication: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/applications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listStaff: () => apiFetch<{ staff: StaffAccountSummary[] }>('/api/admin/staff'),

  createStaff: (payload: Record<string, unknown>) =>
    apiFetch<{ staff: StaffAccountSummary }>('/api/admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStaff: (id: string, payload: Record<string, unknown>) =>
    apiFetch<{ staff: StaffAccountSummary }>(`/api/admin/staff/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteStaff: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listResetRequests: () =>
    apiFetch<{ requests: PasswordResetRequest[] }>('/api/admin/reset-requests'),

  resolveResetRequest: (id: string) =>
    apiFetch<{ request: PasswordResetRequest }>(
      `/api/admin/reset-requests/${encodeURIComponent(id)}/resolve`,
      { method: 'POST' }
    ),

  getWilayahProvinces: () =>
    apiFetch<{ data: { code: string; name: string }[] }>('/api/wilayah/provinces'),

  getWilayahRegencies: (provinceCode: string) =>
    apiFetch<{ data: { code: string; name: string }[] }>(
      `/api/wilayah/regencies/${encodeURIComponent(provinceCode)}`
    ),

  getWilayahDistricts: (regencyCode: string) =>
    apiFetch<{ data: { code: string; name: string }[] }>(
      `/api/wilayah/districts/${encodeURIComponent(regencyCode)}`
    ),

  getWilayahVillages: (districtCode: string) =>
    apiFetch<{ data: { code: string; name: string; postalCode?: string }[] }>(
      `/api/wilayah/villages/${encodeURIComponent(districtCode)}`
    ),
};
