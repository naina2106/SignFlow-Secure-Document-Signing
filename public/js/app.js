// SignFlow Main SPA Application Controller
class AppController {
  constructor() {
    this.currentUser = { email: '', name: '' };
    this.currentView = 'login';
    
    // Upload state
    this.selectedFile = null;
    
    // Setup state
    this.currentSetupDocId = null;
    this.setupSignersCount = 0;

    // Signing state
    this.currentInviteId = null;
    this.currentSigningDoc = null;
    this.signingFieldToApply = null; // field being signed currently
  }

  init() {
    // Check local storage for session
    const savedEmail = localStorage.getItem('signflow_user_email');
    const savedName = localStorage.getItem('signflow_user_name');
    
    // Listen to hash changes for sharing links (e.g., #/sign/invite-id)
    window.addEventListener('hashchange', () => this.handleRouting());

    // Drag and drop setup for upload modal
    this.initDragAndDrop();

    if (savedEmail && savedName) {
      this.currentUser = { email: savedEmail, name: savedName };
      this.updateNavbar();
      this.handleRouting();
    } else {
      this.navigateTo('login');
      this.handleRouting(); // check if hash has invite
    }
  }

  // Visual SPA Router
  navigateTo(viewId) {
    this.currentView = viewId;
    
    // Hide all views
    document.querySelectorAll('.app-view').forEach(view => {
      view.classList.add('hidden');
    });

    // Show targets
    const target = document.getElementById(`view-${viewId}`);
    if (target) {
      target.classList.remove('hidden');
    }

    // Load data based on view
    if (viewId === 'dashboard') {
      this.loadDashboardData();
    }
  }

  handleRouting() {
    const hash = window.location.hash;
    if (hash.startsWith('#/sign/')) {
      const inviteId = hash.replace('#/sign/', '');
      this.loadSigningSession(inviteId);
    } else {
      if (this.currentUser.email) {
        this.navigateTo('dashboard');
      } else {
        this.navigateTo('login');
      }
    }
  }

  // Auth Functions
  loginAs(email, name) {
    localStorage.setItem('signflow_user_email', email);
    localStorage.setItem('signflow_user_name', name);
    this.currentUser = { email, name };
    
    this.updateNavbar();
    
    // Reset window hash in case it's set
    if (window.location.hash.startsWith('#/sign/')) {
      this.handleRouting();
    } else {
      this.navigateTo('dashboard');
    }
  }

  handleCustomLogin(e) {
    e.preventDefault();
    const name = document.getElementById('login-name').value.trim();
    const email = document.getElementById('login-email').value.trim();
    this.loginAs(email, name);
  }

  logout() {
    localStorage.removeItem('signflow_user_email');
    localStorage.removeItem('signflow_user_name');
    this.currentUser = { email: '', name: '' };
    
    // Reset inputs
    document.getElementById('custom-login-form').reset();
    
    this.updateNavbar();
    window.location.hash = '';
    this.navigateTo('login');
  }

  updateNavbar() {
    const nav = document.getElementById('main-nav');
    const profile = document.getElementById('user-profile-menu');
    
    if (!this.currentUser.email) {
      nav.innerHTML = '';
      profile.innerHTML = '';
      return;
    }

    nav.innerHTML = `
      <button class="btn btn-outline btn-sm" onclick="app.navigateTo('dashboard')">
        <i data-lucide="layout-dashboard" style="width:16px;height:16px;"></i> Dashboard
      </button>
    `;

    profile.innerHTML = `
      <div class="user-info">
        <span class="user-name">${this.currentUser.name}</span>
        <span class="user-email">${this.currentUser.email}</span>
      </div>
      <button class="btn-logout" onclick="app.logout()" title="Logout Sandbox">
        <i data-lucide="log-out"></i>
      </button>
    `;

    lucide.createIcons();
  }

  // Dashboard Data loading
  async loadDashboardData() {
    try {
      const documents = await API.getDocuments();
      this.renderDocumentsTable(documents);
      this.updateStats(documents);
    } catch (e) {
      console.error(e);
      alert('Error fetching documents list.');
    }
  }

  updateStats(docs) {
    const pending = docs.filter(d => d.status === 'pending').length;
    const signed = docs.filter(d => d.status === 'signed').length;
    const draft = docs.filter(d => d.status === 'draft').length;

    document.getElementById('stat-pending').textContent = pending;
    document.getElementById('stat-signed').textContent = signed;
    document.getElementById('stat-draft').textContent = draft;
  }

  renderDocumentsTable(docs) {
    const body = document.getElementById('documents-list-body');
    const emptyState = document.getElementById('no-docs-message');
    body.innerHTML = '';

    if (docs.length === 0) {
      emptyState.classList.remove('hidden');
      return;
    }

    emptyState.classList.add('hidden');

    docs.forEach(doc => {
      const tr = document.createElement('tr');
      
      // Document metadata
      const date = new Date(doc.createdAt).toLocaleDateString(undefined, { 
        year: 'numeric', month: 'short', day: 'numeric' 
      });

      // Signers progress calculation
      let signersProgress = '-';
      if (doc.signers.length > 0) {
        const completedCount = doc.signers.filter(s => s.status === 'signed').length;
        signersProgress = `${completedCount} / ${doc.signers.length} Signed`;
      }

      // Action buttons based on status
      let actionButtons = '';
      if (doc.status === 'draft' && doc.owner === this.currentUser.email) {
        actionButtons = `
          <button class="btn btn-outline btn-sm" onclick="app.loadSetupDocument('${doc.id}')">
            <i data-lucide="edit" style="width:14px;height:14px;"></i> Setup
          </button>
        `;
      } else if (doc.status === 'pending') {
        // Find if current user needs to sign
        const myInvite = doc.signers.find(s => s.email === this.currentUser.email && s.status === 'pending');
        if (myInvite) {
          actionButtons += `
            <button class="btn btn-primary btn-sm" onclick="window.location.hash = '#/sign/${myInvite.inviteId}'">
              <i data-lucide="pen-tool" style="width:14px;height:14px;"></i> Sign File
            </button>
          `;
        }
        
        // Show share links to owner
        if (doc.owner === this.currentUser.email) {
          actionButtons += `
            <button class="btn btn-outline btn-sm" onclick="app.showShareInfo('${doc.id}')">
              <i data-lucide="share-2" style="width:14px;height:14px;"></i> Share
            </button>
          `;
        }
      } else if (doc.status === 'signed') {
        const fileUrl = API.getDocumentFileUrl(doc.id);
        actionButtons = `
          <a class="btn btn-primary btn-sm" href="${fileUrl}" target="_blank">
            <i data-lucide="download" style="width:14px;height:14px;"></i> Get Signed PDF
          </a>
          <button class="btn btn-outline btn-sm" onclick="app.showAuditTrail('${doc.id}')">
            <i data-lucide="shield-check" style="width:14px;height:14px;"></i> Verification Certificate
          </button>
        `;
      }

      tr.innerHTML = `
        <td style="font-weight: 600;">
          <i data-lucide="file-text" style="width:16px;height:16px;vertical-align:-3px;margin-right:8px;color:var(--text-secondary);"></i>
          ${doc.name}
        </td>
        <td><span class="badge badge-${doc.status}">${doc.status}</span></td>
        <td style="color: var(--text-secondary);">${doc.owner === this.currentUser.email ? 'Me' : doc.owner}</td>
        <td>${signersProgress}</td>
        <td style="color: var(--text-muted);">${date}</td>
        <td>
          <div style="display:flex;gap:8px;">
            ${actionButtons}
          </div>
        </td>
      `;

      body.appendChild(tr);
    });

    lucide.createIcons();
  }

  // Upload actions
  showUploadModal() {
    document.getElementById('upload-modal').classList.remove('hidden');
    this.clearSelectedFile();
  }

  hideUploadModal() {
    document.getElementById('upload-modal').classList.add('hidden');
  }

  initDragAndDrop() {
    const zone = document.getElementById('upload-dropzone');
    
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.style.borderColor = 'var(--primary)';
      zone.style.background = 'rgba(37, 99, 235, 0.05)';
    });

    zone.addEventListener('dragleave', () => {
      zone.style.borderColor = 'var(--border-glass)';
      zone.style.background = 'transparent';
    });

    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.style.borderColor = 'var(--border-glass)';
      zone.style.background = 'transparent';
      
      const files = e.dataTransfer.files;
      if (files.length > 0 && files[0].type === 'application/pdf') {
        this.selectFile(files[0]);
      } else {
        alert('Only PDF documents are supported.');
      }
    });
  }

  handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) {
      this.selectFile(file);
    }
  }

  selectFile(file) {
    this.selectedFile = file;
    document.getElementById('selected-file-name').textContent = file.name;
    document.getElementById('selected-file-info').classList.remove('hidden');
    document.getElementById('btn-upload-submit').removeAttribute('disabled');
  }

  clearSelectedFile() {
    this.selectedFile = null;
    document.getElementById('file-input').value = '';
    document.getElementById('selected-file-info').classList.add('hidden');
    document.getElementById('btn-upload-submit').setAttribute('disabled', 'true');
  }

  async uploadDocument() {
    if (!this.selectedFile) return;

    try {
      const doc = await API.uploadDocument(this.selectedFile);
      this.hideUploadModal();
      this.loadSetupDocument(doc.id);
    } catch (e) {
      alert(`Upload failed: ${e.message}`);
    }
  }

  // Setup Document
  async loadSetupDocument(docId) {
    this.currentSetupDocId = docId;
    this.setupSignersCount = 0;
    document.getElementById('signers-list-container').innerHTML = '';
    
    try {
      const doc = await API.getDocument(docId);
      document.getElementById('setup-doc-title').textContent = doc.name;
      
      // Load PDF inside the viewer
      const fileUrl = API.getDocumentFileUrl(docId);
      await viewer.loadPDF(fileUrl, docId, 'setup');

      // Add default signer rows
      this.addSignerRow('David Miller', 'signer1@example.com');

      this.navigateTo('setup');
    } catch (e) {
      alert(`Failed to load setup document: ${e.message}`);
    }
  }

  addSignerRow(name = '', email = '') {
    this.setupSignersCount++;
    const container = document.getElementById('signers-list-container');
    const id = `signer-row-${this.setupSignersCount}`;
    
    const div = document.createElement('div');
    div.className = 'signer-row';
    div.id = id;
    
    div.innerHTML = `
      <div class="signer-row-header">
        <span>Recipient #${this.setupSignersCount}</span>
        ${this.setupSignersCount > 1 ? `<button class="btn-remove-signer" onclick="app.removeSignerRow('${id}')">&times; Remove</button>` : ''}
      </div>
      <div class="form-group">
        <label>Full Name</label>
        <input type="text" class="signer-name-input" value="${name}" placeholder="e.g. David Miller" oninput="app.updateSignerDropdowns()">
      </div>
      <div class="form-group">
        <label>Email Address</label>
        <input type="email" class="signer-email-input" value="${email}" placeholder="e.g. david@example.com" oninput="app.updateSignerDropdowns()">
      </div>
    `;

    container.appendChild(div);
    this.updateSignerDropdowns();
  }

  removeSignerRow(id) {
    const row = document.getElementById(id);
    if (row) {
      row.remove();
      this.updateSignerDropdowns();
    }
  }

  updateSignerDropdowns() {
    const select = document.getElementById('current-signer-select');
    const rows = document.querySelectorAll('.signer-row');
    const currentSelected = select.value;
    
    select.innerHTML = '';
    
    const signersList = [];
    rows.forEach(row => {
      const name = row.querySelector('.signer-name-input').value.trim();
      const email = row.querySelector('.signer-email-input').value.trim();
      if (email) {
        signersList.push({ name: name || email, email });
        const opt = document.createElement('option');
        opt.value = email;
        opt.textContent = `${name || 'No Name'} (${email})`;
        select.appendChild(opt);
      }
    });

    if (currentSelected && signersList.some(s => s.email === currentSelected)) {
      select.value = currentSelected;
    }

    this.onSelectedSignerChanged();
    
    // Bind change listener
    select.onchange = () => this.onSelectedSignerChanged();
  }

  onSelectedSignerChanged() {
    const select = document.getElementById('current-signer-select');
    const email = select.value;
    if (email) {
      viewer.currentSignerEmail = email;
      const rows = document.querySelectorAll('.signer-row');
      rows.forEach(row => {
        const sEmail = row.querySelector('.signer-email-input').value.trim();
        if (sEmail === email) {
          viewer.currentSignerName = row.querySelector('.signer-name-input').value.trim() || email;
        }
      });
    } else {
      viewer.currentSignerEmail = '';
      viewer.currentSignerName = '';
    }
  }

  async saveDocumentSetup() {
    const fields = viewer.getFields();
    if (fields.length === 0) {
      alert('Please place at least one signature block on the document.');
      return;
    }

    const rows = document.querySelectorAll('.signer-row');
    const signers = [];
    let valid = true;
    
    rows.forEach(row => {
      const name = row.querySelector('.signer-name-input').value.trim();
      const email = row.querySelector('.signer-email-input').value.trim();
      if (!name || !email) {
        valid = false;
        return;
      }
      
      // Filter fields assigned to this email
      const signerFields = fields.filter(f => f.signerEmail === email);
      signers.push({
        name,
        email,
        fields: signerFields.map(f => ({
          page: f.page,
          x: f.x,
          y: f.y,
          width: f.width,
          height: f.height,
          type: f.type
        }))
      });
    });

    if (!valid) {
      alert('Please fill in the Name and Email for all signers.');
      return;
    }

    // Verify all signers have at least one field
    const emptySigner = signers.find(s => s.fields.length === 0);
    if (emptySigner) {
      alert(`Please place at least one signature field for ${emptySigner.name} (${emptySigner.email}).`);
      return;
    }

    try {
      await API.setupDocument(this.currentSetupDocId, signers);
      alert('E-signature workflow setup successfully! Invitation links generated.');
      this.navigateTo('dashboard');
    } catch (e) {
      alert(`Setup configuration failed: ${e.message}`);
    }
  }

  // Sharing Modal alert
  async showShareInfo(docId) {
    try {
      const doc = await API.getDocument(docId);
      let shareMsg = `Signing Invitation Links for "${doc.name}":\n\n`;
      doc.signers.forEach(s => {
        const link = `${window.location.origin}${window.location.pathname}#/sign/${s.inviteId}`;
        shareMsg += `${s.name} (${s.email}):\n${link}\n\n`;
      });
      
      // Show visually in a nice alert or prompt prompt
      prompt("Copy signing invitations details below:", shareMsg);
    } catch (e) {
      alert(`Failed to fetch sharing info: ${e.message}`);
    }
  }

  // Public: Load signing invite session
  async loadSigningSession(inviteId) {
    this.currentInviteId = inviteId;
    this.currentSigningDoc = null;
    this.signingFieldToApply = null;

    try {
      const session = await API.getInvitation(inviteId);
      document.getElementById('signing-doc-title').textContent = session.documentName;
      document.getElementById('signing-signer-name').textContent = session.signer.name;
      document.getElementById('signing-signer-email').textContent = session.signer.email;

      // Update Header banner if already signed
      const headerTitle = document.getElementById('signing-header-title');
      const bannerPrompt = document.getElementById('signing-status-prompt');
      
      if (session.signer.status === 'signed') {
        headerTitle.textContent = "You have already completed signing";
        bannerPrompt.textContent = "Your e-signatures have been verified and processed.";
        document.getElementById('btn-submit-signatures').setAttribute('disabled', 'true');
      } else {
        headerTitle.textContent = "Please review and sign this document";
        bannerPrompt.textContent = "Click on the designated signature box to add your signature.";
        document.getElementById('btn-submit-signatures').setAttribute('disabled', 'true');
      }

      // Initialize PDF viewer in signing mode
      const fileUrl = API.getDocumentFileUrl(session.documentId, inviteId);
      await viewer.loadPDF(fileUrl, session.documentId, 'sign');
      
      // Load and map existing signature field coordinates on document
      const fields = session.signer.fields.map(f => ({
        ...f,
        id: 'field-' + Math.random().toString(36).substr(2, 9),
        signerEmail: session.signer.email,
        signerName: session.signer.name,
        signatureData: null
      }));
      
      viewer.setFields(fields);
      
      // Hook signature click triggers
      viewer.onFieldClicked = (field) => {
        this.signingFieldToApply = field;
        this.showSignaturePadModal();
      };

      this.navigateTo('signing');
    } catch (e) {
      alert(`Failed to load signing session: ${e.message}`);
      window.location.hash = '';
      this.navigateTo('login');
    }
  }

  // Signature Modal Triggers
  showSignaturePadModal() {
    document.getElementById('signature-pad-modal').classList.remove('hidden');
    sigPad.clearCanvas();
    document.getElementById('typed-sig-input').value = '';
    sigPad.updateTypedSignature();
    sigPad.setTab('draw');
  }

  hideSignaturePadModal() {
    document.getElementById('signature-pad-modal').classList.add('hidden');
    this.signingFieldToApply = null;
  }

  applySignature() {
    const dataUrl = sigPad.getSignatureDataUrl();
    if (!dataUrl) {
      alert('Please draw a signature or type your name first.');
      return;
    }

    if (this.signingFieldToApply) {
      // Find and stamp locally in viewer state
      const fields = viewer.getFields();
      const match = fields.find(f => f.id === this.signingFieldToApply.id);
      if (match) {
        match.signatureData = dataUrl;
        viewer.renderOverlayFields();
      }

      // Check if all slots have signatures placed
      const allSignedLocally = fields.every(f => f.signatureData !== null);
      if (allSignedLocally) {
        document.getElementById('btn-submit-signatures').removeAttribute('disabled');
        document.getElementById('signing-status-prompt').innerHTML = `<strong>Ready!</strong> All signature placements filled. Click Finalize below.`;
      }
    }

    this.hideSignaturePadModal();
  }

  async submitSignedDocument() {
    const fields = viewer.getFields();
    // Get the first signature placement image data
    const firstSignedField = fields.find(f => f.signatureData !== null);
    if (!firstSignedField) {
      alert('Please place your signature.');
      return;
    }

    try {
      await API.submitSignature(this.currentInviteId, firstSignedField.signatureData);
      alert('Document signed successfully! The audit trail certificate has been updated.');
      
      // Redirect back to dashboard
      window.location.hash = '';
      this.navigateTo('dashboard');
    } catch (e) {
      alert(`Signing completion failed: ${e.message}`);
    }
  }

  // Verification Audit trail modal
  async showAuditTrail(docId) {
    try {
      const doc = await API.getDocument(docId);
      document.getElementById('audit-doc-id').textContent = doc.id;
      
      const timeline = document.getElementById('audit-timeline');
      timeline.innerHTML = '';

      doc.auditTrail.forEach((log, index) => {
        const item = document.createElement('div');
        item.className = 'timeline-item';
        
        // Style specific events
        if (log.event === 'Signed') {
          item.classList.add('completed');
        } else if (log.event === 'Sent') {
          item.classList.add('primary');
        }

        const dateStr = new Date(log.timestamp).toLocaleString();

        item.innerHTML = `
          <div class="timeline-dot"></div>
          <div class="timeline-content">
            <span class="timeline-title">${log.event}</span>
            <span class="timeline-desc">${log.details}</span>
            <span class="timeline-meta">${dateStr} | IP: ${log.ip} | User-Agent: ${log.userAgent.substring(0, 75)}...</span>
          </div>
        `;
        timeline.appendChild(item);
      });

      document.getElementById('audit-modal').classList.remove('hidden');
    } catch (e) {
      alert(`Failed to load audit logs: ${e.message}`);
    }
  }

  hideAuditModal() {
    document.getElementById('audit-modal').classList.add('hidden');
  }
}

const app = new AppController();
window.addEventListener('DOMContentLoaded', () => {
  app.init();
});
