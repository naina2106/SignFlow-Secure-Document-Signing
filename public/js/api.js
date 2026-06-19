// SignFlow Client API Helper
const API = {
  baseUrl: '', // relative
  
  // Set current simulated user email in localStorage or memory
  getUserEmail() {
    return localStorage.getItem('signflow_user_email') || '';
  },

  getHeaders() {
    const headers = {
      'Content-Type': 'application/json'
    };
    const email = this.getUserEmail();
    if (email) {
      headers['x-user-email'] = email;
    }
    return headers;
  },

  async handleResponse(response) {
    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Unknown server error' }));
      throw new Error(err.error || `HTTP ${response.status}`);
    }
    return response.json();
  },

  // 1. Get all documents for simulated user
  async getDocuments() {
    const res = await fetch(`${this.baseUrl}/api/documents`, {
      method: 'GET',
      headers: this.getHeaders()
    });
    return this.handleResponse(res);
  },

  // 2. Upload a PDF
  async uploadDocument(file) {
    const formData = new FormData();
    formData.append('document', file);

    const headers = {};
    const email = this.getUserEmail();
    if (email) {
      headers['x-user-email'] = email;
    }

    const res = await fetch(`${this.baseUrl}/api/documents/upload`, {
      method: 'POST',
      headers: headers, // Do not set Content-Type header so browser sets multipart boundary
      body: formData
    });
    return this.handleResponse(res);
  },

  // 3. Get specific document details
  async getDocument(id) {
    const res = await fetch(`${this.baseUrl}/api/documents/${id}`, {
      method: 'GET',
      headers: this.getHeaders()
    });
    return this.handleResponse(res);
  },

  // 4. Save setup (signers and coordinates placement)
  async setupDocument(id, signers) {
    const res = await fetch(`${this.baseUrl}/api/documents/${id}/setup`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ signers })
    });
    return this.handleResponse(res);
  },

  // 5. Get invitation details (Public)
  async getInvitation(inviteId) {
    const res = await fetch(`${this.baseUrl}/api/invitations/${inviteId}`, {
      method: 'GET'
    });
    return this.handleResponse(res);
  },

  // 6. Submit signature (Public)
  async submitSignature(inviteId, signatureData) {
    const res = await fetch(`${this.baseUrl}/api/invitations/${inviteId}/sign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ signatureData })
    });
    return this.handleResponse(res);
  },

  // Get the URL to retrieve document binary PDF
  getDocumentFileUrl(id, inviteId = '') {
    let url = `${this.baseUrl}/api/documents/${id}/file`;
    if (inviteId) {
      url += `?inviteId=${inviteId}`;
    }
    return url;
  }
};
