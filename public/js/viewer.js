// SignFlow PDF Viewer and Coordinate Manager
class PDFViewerController {
  constructor() {
    this.pdf = null;
    this.pageNum = 1;
    this.pdfDocId = null;
    this.canvas = null;
    this.ctx = null;
    this.scale = 1.25;
    this.placedFields = []; // Array of { page, x, y, width, height, signerEmail, signerName, signatureData (if signed) }
    this.mode = 'setup'; // 'setup' or 'sign'
    this.currentSignerEmail = ''; // for assigning new fields in setup
    this.currentSignerName = '';
    
    // Callback when fields change (optional)
    this.onFieldsChanged = null;
    this.onFieldClicked = null; // when signing
  }

  async loadPDF(url, docId, mode = 'setup') {
    this.pdfDocId = docId;
    this.mode = mode;
    this.pageNum = 1;
    
    this.canvas = mode === 'setup' ? document.getElementById('pdf-render-canvas') : document.getElementById('signing-pdf-canvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');

    try {
      // Fetch and load the PDF document using PDF.js
      const loadingTask = pdfjsLib.getDocument(url);
      this.pdf = await loadingTask.promise;
      
      // Render the first page
      await this.renderPage(this.pageNum);
    } catch (error) {
      console.error('Error loading PDF:', error);
      alert('Failed to load PDF preview.');
    }
  }

  async renderPage(num) {
    if (!this.pdf) return;
    this.pageNum = num;

    // Update page displays
    const pageNumStr = `Page ${this.pageNum} of ${this.pdf.numPages}`;
    if (this.mode === 'setup') {
      document.getElementById('page-num-display').textContent = pageNumStr;
    } else {
      document.getElementById('signing-page-num-display').textContent = pageNumStr;
    }

    // Get the page
    const page = await this.pdf.getPage(num);
    const viewport = page.getViewport({ scale: this.scale });

    // Set canvas dimensions
    this.canvas.width = viewport.width;
    this.canvas.height = viewport.height;

    // Set container wrapper dimensions to match
    const wrapper = this.mode === 'setup' ? document.getElementById('pdf-wrapper') : document.getElementById('signing-pdf-wrapper');
    wrapper.style.width = `${viewport.width}px`;
    wrapper.style.height = `${viewport.height}px`;

    // Render PDF page into canvas context
    const renderContext = {
      canvasContext: this.ctx,
      viewport: viewport
    };
    await page.render(renderContext).promise;

    // Re-draw overlay fields for this page
    this.renderOverlayFields();
  }

  prevPage() {
    if (this.pageNum <= 1) return;
    this.renderPage(this.pageNum - 1);
  }

  nextPage() {
    if (!this.pdf || this.pageNum >= this.pdf.numPages) return;
    this.renderPage(this.pageNum + 1);
  }

  // Setup click listeners for placing signature zones (Setup mode only)
  initSetupListeners() {
    const overlay = document.getElementById('fields-overlay');
    if (!overlay) return;

    overlay.onclick = (e) => {
      // Make sure we didn't click a child element (like close button)
      if (e.target !== overlay) return;
      if (!this.currentSignerEmail) {
        alert('Please add and select a signer in the sidebar first.');
        return;
      }

      const rect = overlay.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;

      // Convert coordinate to percentage (ensures responsiveness and easy PDF coordinate translation on server)
      const pctX = (clickX / rect.width) * 100;
      const pctY = (clickY / rect.height) * 100;

      // Default signature block dimensions
      const fieldWidthPct = 25; // 25% of document width
      const fieldHeightPct = 8;  // 8% of document height

      // Create new signature placeholder field
      const newField = {
        id: 'field-' + Math.random().toString(36).substr(2, 9),
        page: this.pageNum,
        x: Math.max(0, Math.min(100 - fieldWidthPct, pctX - (fieldWidthPct / 2))),
        y: Math.max(0, Math.min(100 - fieldHeightPct, pctY - (fieldHeightPct / 2))),
        width: fieldWidthPct,
        height: fieldHeightPct,
        type: 'signature',
        signerEmail: this.currentSignerEmail,
        signerName: this.currentSignerName
      };

      this.placedFields.push(newField);
      this.renderOverlayFields();

      if (this.onFieldsChanged) this.onFieldsChanged(this.placedFields);
    };
  }

  setFields(fields) {
    this.placedFields = [...fields];
    if (this.pdf) {
      this.renderOverlayFields();
    }
  }

  getFields() {
    return this.placedFields;
  }

  renderOverlayFields() {
    const container = this.mode === 'setup' ? document.getElementById('fields-overlay') : document.getElementById('signing-fields-overlay');
    if (!container) return;

    // Clear existing overlay HTML elements
    container.innerHTML = '';

    // Filter fields belonging to this page
    const pageFields = this.placedFields.filter(f => f.page === this.pageNum);

    pageFields.forEach(field => {
      const fieldEl = document.createElement('div');
      fieldEl.className = 'sig-field-placeholder';
      fieldEl.style.left = `${field.x}%`;
      fieldEl.style.top = `${field.y}%`;
      fieldEl.style.width = `${field.width}%`;
      fieldEl.style.height = `${field.height}%`;

      if (field.signatureData) {
        fieldEl.classList.add('signed');
        fieldEl.innerHTML = `<img src="${field.signatureData}" alt="Signature">`;
      } else {
        const textSpan = document.createElement('span');
        textSpan.className = 'sig-text';
        textSpan.textContent = `Sign Here:\n${field.signerName}`;
        fieldEl.appendChild(textSpan);
      }

      // Add Setup mode delete button
      if (this.mode === 'setup') {
        const delBtn = document.createElement('button');
        delBtn.className = 'btn-delete-field';
        delBtn.innerHTML = '&times;';
        delBtn.onclick = (e) => {
          e.stopPropagation(); // don't trigger parent click
          this.placedFields = this.placedFields.filter(f => f.id !== field.id);
          this.renderOverlayFields();
          if (this.onFieldsChanged) this.onFieldsChanged(this.placedFields);
        };
        fieldEl.appendChild(delBtn);
      } else if (this.mode === 'sign' && !field.signatureData) {
        // Clicks in sign mode open signature pad modal
        fieldEl.onclick = () => {
          if (this.onFieldClicked) this.onFieldClicked(field);
        };
      }

      container.appendChild(fieldEl);
    });
  }
}

const viewer = new PDFViewerController();
// Initialize events
window.addEventListener('DOMContentLoaded', () => {
  viewer.initSetupListeners();
});
