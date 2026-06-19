// SignFlow Signature Drawing Canvas and Text Generator
class SignaturePadController {
  constructor() {
    this.activeTab = 'draw'; // 'draw' or 'type'
    this.canvas = null;
    this.ctx = null;
    this.isDrawing = false;
    this.lastX = 0;
    this.lastY = 0;
    this.typedSignatureStyle = 1; // style number selected
  }

  init() {
    this.canvas = document.getElementById('signature-canvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    
    // Draw canvas setup
    this.ctx.strokeStyle = '#020617'; // dark blue/black ink
    this.ctx.lineWidth = 3;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';

    // Touch and mouse listeners
    this.canvas.addEventListener('mousedown', (e) => this.startDrawing(e));
    this.canvas.addEventListener('mousemove', (e) => this.draw(e));
    this.canvas.addEventListener('mouseup', () => this.stopDrawing());
    this.canvas.addEventListener('mouseout', () => this.stopDrawing());

    this.canvas.addEventListener('touchstart', (e) => {
      const touch = e.touches[0];
      const mouseEvent = new MouseEvent('mousedown', {
        clientX: touch.clientX,
        clientY: touch.clientY
      });
      this.canvas.dispatchEvent(mouseEvent);
    }, { passive: true });

    this.canvas.addEventListener('touchmove', (e) => {
      const touch = e.touches[0];
      const mouseEvent = new MouseEvent('mousemove', {
        clientX: touch.clientX,
        clientY: touch.clientY
      });
      this.canvas.dispatchEvent(mouseEvent);
    }, { passive: true });

    this.canvas.addEventListener('touchend', () => {
      const mouseEvent = new MouseEvent('mouseup', {});
      this.canvas.dispatchEvent(mouseEvent);
    }, { passive: true });

    // Setup preview selectors for Typed signature tab
    for (let i = 1; i <= 3; i++) {
      const preview = document.getElementById(`typed-preview-${i}`);
      if (preview) {
        preview.addEventListener('click', () => this.selectTypedStyle(i));
      }
    }
  }

  setTab(tab) {
    this.activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.textContent.toLowerCase().includes(tab));
    });

    document.getElementById('tab-draw').classList.toggle('hidden', tab !== 'draw');
    document.getElementById('tab-type').classList.toggle('hidden', tab !== 'type');
  }

  // Draw Functions
  startDrawing(e) {
    this.isDrawing = true;
    const rect = this.canvas.getBoundingClientRect();
    this.lastX = e.clientX - rect.left;
    this.lastY = e.clientY - rect.top;
  }

  draw(e) {
    if (!this.isDrawing) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    this.ctx.beginPath();
    this.ctx.moveTo(this.lastX, this.lastY);
    this.ctx.lineTo(x, y);
    this.ctx.stroke();

    this.lastX = x;
    this.lastY = y;
  }

  stopDrawing() {
    this.isDrawing = false;
  }

  clearCanvas() {
    if (!this.ctx || !this.canvas) return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  // Type Functions
  updateTypedSignature() {
    const text = document.getElementById('typed-sig-input').value.trim() || 'Your Name';
    for (let i = 1; i <= 3; i++) {
      const preview = document.getElementById(`typed-preview-${i}`);
      if (preview) {
        preview.textContent = text;
      }
    }
  }

  selectTypedStyle(styleNum) {
    this.typedSignatureStyle = styleNum;
    for (let i = 1; i <= 3; i++) {
      const preview = document.getElementById(`typed-preview-${i}`);
      if (preview) {
        preview.classList.toggle('selected', i === styleNum);
      }
    }
  }

  // Get Signature Base64 Image
  getSignatureDataUrl() {
    if (this.activeTab === 'draw') {
      // Check if canvas is empty
      const buffer = new Uint32Array(this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data.buffer);
      const isEmpty = !buffer.some(color => color !== 0);
      if (isEmpty) return null;
      return this.canvas.toDataURL('image/png');
    } else {
      const textInput = document.getElementById('typed-sig-input').value.trim();
      if (!textInput) return null;

      // Draw text signature on temporary canvas to generate high-quality PNG
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = 500;
      tempCanvas.height = 200;
      const tempCtx = tempCanvas.getContext('2d');

      tempCtx.fillStyle = 'rgba(255,255,255,0)'; // transparent bg
      tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
      
      // Select font based on selection
      let fontName = 'Great Vibes';
      if (this.typedSignatureStyle === 2) fontName = 'Playball';
      if (this.typedSignatureStyle === 3) fontName = 'Sacramento';

      tempCtx.font = `italic 54px "${fontName}", cursive`;
      tempCtx.fillStyle = '#020617'; // ink color
      tempCtx.textAlign = 'center';
      tempCtx.textBaseline = 'middle';
      tempCtx.fillText(textInput, tempCanvas.width / 2, tempCanvas.height / 2);

      return tempCanvas.toDataURL('image/png');
    }
  }
}

const sigPad = new SignaturePadController();
window.addEventListener('DOMContentLoaded', () => sigPad.init());
