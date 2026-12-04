import type {
  Associate,
  AuthUser,
  BenefitCategory,
  DiscountRedemption,
  PartnerAssociateItem,
  PartnerBenefit,
  LdapUserSearchResult,
  LdapUser,
  RegisterLdapUserPayload,
  HomeContent,
} from '../types';

const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && envUrl !== 'http://localhost:3000') {
    return envUrl;
  }
  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return '/central-associacao-api';
  }
  return envUrl || 'http://localhost:3000';
};

const API_BASE_URL = getApiBaseUrl();

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const token = localStorage.getItem('hrsj_token');
  const headers: Record<string, string> = {};
  
  if (options?.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ message: 'Erro na requisição' }));
    const message = Array.isArray(errorData.message)
      ? errorData.message.join(', ')
      : errorData.message || 'Erro inesperado no servidor';
    throw new Error(message);
  }

  return response.json();
}

export const api = {
  // Auth
  login: (credentials: { username: string; password: string }) => {
    return fetchJson<{ access_token: string; user: AuthUser }>(
      `${API_BASE_URL}/auth/login`,
      {
        method: 'POST',
        body: JSON.stringify(credentials),
      },
    );
  },

  // Associates
  getAssociates: (params?: {
    search?: string;
    active?: boolean;
    cardRetrieved?: boolean;
    giftReceived?: boolean;
    maternityLeave?: boolean;
    inssLeave?: boolean;
    department?: string;
    birthDate?: string;
    admissionDate?: string;
    letter?: string;
    page?: number;
    limit?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.active !== undefined) query.append('active', String(params.active));
    if (params?.cardRetrieved !== undefined) query.append('cardRetrieved', String(params.cardRetrieved));
    if (params?.giftReceived !== undefined) query.append('giftReceived', String(params.giftReceived));
    if (params?.maternityLeave !== undefined) query.append('maternityLeave', String(params.maternityLeave));
    if (params?.inssLeave !== undefined) query.append('inssLeave', String(params.inssLeave));
    if (params?.department && params.department !== 'all') query.append('department', params.department);
    if (params?.birthDate) query.append('birthDate', params.birthDate);
    if (params?.admissionDate) query.append('admissionDate', params.admissionDate);
    if (params?.letter && params.letter !== 'all') query.append('letter', params.letter);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));

    const queryString = query.toString() ? `?${query.toString()}` : '';
    return fetchJson<{
      data: Associate[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }>(`${API_BASE_URL}/associates${queryString}`);
  },

  getPartnerAssociates: (params?: {
    search?: string;
    active?: boolean;
    page?: number;
    limit?: number;
    partnerBenefitId?: string | null;
  }) => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.active !== undefined) query.append('active', String(params.active));
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));
    if (params?.partnerBenefitId) query.append('partnerBenefitId', params.partnerBenefitId);

    const queryString = query.toString() ? `?${query.toString()}` : '';
    return fetchJson<{
      data: PartnerAssociateItem[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }>(`${API_BASE_URL}/associates/partner-view${queryString}`);
  },

  getDepartments: () => {
    return fetchJson<string[]>(`${API_BASE_URL}/associates/departments`);
  },

  createAssociate: (data: Partial<Associate>) => {
    return fetchJson<Associate>(`${API_BASE_URL}/associates`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateAssociate: (id: string, data: Partial<Associate>) => {
    return fetchJson<Associate>(`${API_BASE_URL}/associates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  toggleCardRetrieved: (id: string, cardRetrieved?: boolean) => {
    return fetchJson<Associate>(`${API_BASE_URL}/associates/${id}/toggle-card`, {
      method: 'PATCH',
      body: JSON.stringify({ cardRetrieved }),
    });
  },

  toggleGiftReceived: (id: string, giftReceived?: boolean) => {
    return fetchJson<Associate>(`${API_BASE_URL}/associates/${id}/toggle-gift`, {
      method: 'PATCH',
      body: JSON.stringify({ giftReceived }),
    });
  },

  deleteAssociate: (id: string) => {
    return fetchJson<Associate>(`${API_BASE_URL}/associates/${id}`, {
      method: 'DELETE',
    });
  },

  importAllLdapUsers: () => {
    return fetchJson<{
      totalLdap: number;
      imported: number;
      skipped: number;
      reactivated: number;
      errors: string[];
    }>(`${API_BASE_URL}/associates/import-ldap`, {
      method: 'POST',
    });
  },

  // Benefits
  getBenefits: (params?: { search?: string; category?: BenefitCategory; active?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.category) query.append('category', params.category);
    if (params?.active !== undefined) query.append('active', String(params.active));

    const queryString = query.toString() ? `?${query.toString()}` : '';
    return fetchJson<PartnerBenefit[]>(`${API_BASE_URL}/benefits${queryString}`);
  },

  createBenefit: (data: Partial<PartnerBenefit>) => {
    return fetchJson<PartnerBenefit>(`${API_BASE_URL}/benefits`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateBenefit: (id: string, data: Partial<PartnerBenefit>) => {
    return fetchJson<PartnerBenefit>(`${API_BASE_URL}/benefits/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  deleteBenefit: (id: string) => {
    return fetchJson<PartnerBenefit>(`${API_BASE_URL}/benefits/${id}`, {
      method: 'DELETE',
    });
  },

  redeemDiscount: (payload: { associateId: string; partnerBenefitId: string; notes?: string }) => {
    return fetchJson<DiscountRedemption>(`${API_BASE_URL}/benefits/redeem`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getRedemptions: (params?: { partnerBenefitId?: string | null; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.partnerBenefitId) query.append('partnerBenefitId', params.partnerBenefitId);
    if (params?.limit) query.append('limit', String(params.limit));
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return fetchJson<DiscountRedemption[]>(`${API_BASE_URL}/benefits/redemptions${queryString}`);
  },

  // LDAP Integration
  searchLdap: (query: string) => {
    const searchParams = new URLSearchParams({ query });
    return fetchJson<LdapUserSearchResult[]>(`${API_BASE_URL}/ldap/search?${searchParams.toString()}`);
  },

  registerLdapUser: (data: RegisterLdapUserPayload) => {
    return fetchJson<LdapUser>(`${API_BASE_URL}/ldap/register`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  getLdapUsers: (search?: string) => {
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    return fetchJson<LdapUser[]>(`${API_BASE_URL}/ldap/users${query}`);
  },

  deleteLdapUser: (id: string) => {
    return fetchJson<LdapUser>(`${API_BASE_URL}/ldap/users/${id}`, {
      method: 'DELETE',
    });
  },

  // Home Content
  getHomeContent: () => {
    return fetchJson<HomeContent>(`${API_BASE_URL}/home-content`);
  },

  updateHomeContent: (data: Partial<HomeContent>) => {
    return fetchJson<HomeContent>(`${API_BASE_URL}/home-content`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  // PDF Export (LGPD-compliant)
  getAssociatesPdfUrl: (params?: { search?: string; active?: boolean; partner?: string }) => {
    const query = new URLSearchParams();
    if (params?.search && params.search.trim()) query.append('search', params.search.trim());
    if (params?.active !== undefined) query.append('active', String(params.active));
    if (params?.partner && params.partner.trim()) query.append('partner', params.partner.trim());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return `${API_BASE_URL}/associates/export/pdf${qs}`;
  },

  // Christmas Gift Control Spreadsheet Export (.xlsx - ADMIN only)
  downloadGiftSpreadsheet: async (params?: {
    scope?: 'active' | 'all' | 'filtered';
    groupBy?: 'none' | 'department' | 'initial';
    title?: string;
    subtitle?: string;
    includeDepartment?: boolean;
    sortBy?: 'name' | 'department';
    extraBlankRows?: number;
    search?: string;
    active?: boolean;
    cardRetrieved?: boolean;
    giftReceived?: boolean;
    maternityLeave?: boolean;
    inssLeave?: boolean;
    department?: string;
    birthDate?: string;
    admissionDate?: string;
    letter?: string;
  }): Promise<{ blob: Blob; filename: string }> => {
    const query = new URLSearchParams();
    if (params?.scope) query.append('scope', params.scope);
    if (params?.groupBy) query.append('groupBy', params.groupBy);
    if (params?.title && params.title.trim()) query.append('title', params.title.trim());
    if (params?.subtitle && params.subtitle.trim()) query.append('subtitle', params.subtitle.trim());
    if (params?.includeDepartment !== undefined) {
      query.append('includeDepartment', String(params.includeDepartment));
    }
    if (params?.sortBy) query.append('sortBy', params.sortBy);
    if (params?.extraBlankRows !== undefined) {
      query.append('extraBlankRows', String(params.extraBlankRows));
    }
    if (params?.search && params.search.trim()) query.append('search', params.search.trim());
    if (params?.active !== undefined) query.append('active', String(params.active));
    if (params?.cardRetrieved !== undefined) query.append('cardRetrieved', String(params.cardRetrieved));
    if (params?.giftReceived !== undefined) query.append('giftReceived', String(params.giftReceived));
    if (params?.maternityLeave !== undefined) query.append('maternityLeave', String(params.maternityLeave));
    if (params?.inssLeave !== undefined) query.append('inssLeave', String(params.inssLeave));
    if (params?.department && params.department !== 'all') query.append('department', params.department);
    if (params?.birthDate) query.append('birthDate', params.birthDate);
    if (params?.admissionDate) query.append('admissionDate', params.admissionDate);
    if (params?.letter && params.letter !== 'all') query.append('letter', params.letter);

    const qs = query.toString() ? `?${query.toString()}` : '';
    const token = localStorage.getItem('hrsj_token');
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}/associates/export/gift-xlsx${qs}`, {
      method: 'GET',
      headers,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: 'Erro ao exportar planilha.' }));
      const message = Array.isArray(errorData.message)
        ? errorData.message.join(', ')
        : errorData.message || 'Erro ao exportar planilha.';
      throw new Error(message);
    }

    const disposition = response.headers.get('Content-Disposition') || '';
    const filenameMatch = disposition.match(/filename="([^"]+)"/i);
    const filename =
      filenameMatch?.[1] || `controle_brinde_natal_hrsj_${new Date().getFullYear()}.xlsx`;

    const blob = await response.blob();
    return { blob, filename };
  },
};


