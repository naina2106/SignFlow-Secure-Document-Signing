const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');
const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Ensure directories exist
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_FILE = path.join(__dirname, 'database.json');

// Initialize database
let db = {
  documents: [],
  invitations: []
};

function readDb() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      db = JSON.parse(data);
    } else {
      writeDb();
    }
  } catch (e) {
    console.error('Error reading DB:', e);
  }
}

function writeDb() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (e) {
    console.error('Error writing DB:', e);
  }
}

readDb();

// Multer storage setup
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage: storage });

// Helper to update audit trail
function addAudit(doc, event, details, req) {
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
  const userAgent = req.headers['user-agent'] || 'Unknown';
  doc.auditTrail.push({
    id: uuidv4(),
    event,
    timestamp: new Date().toISOString(),
    ip,
    userAgent,
    details
  });
}

// Routes

// Get all documents for a user
app.get('/api/documents', (req, res) => {
  const email = req.headers['x-user-email'];
  if (!email) {
    return res.status(401).json({ error: 'User email header required' });
  }

  // Returns documents owned by user or where they are a signer
  const filtered = db.documents.filter(doc => 
    doc.owner === email || doc.signers.some(s => s.email === email)
  );
  res.json(filtered);
});

// Upload document
app.post('/api/documents/upload', upload.single('document'), (req, res) => {
  const email = req.headers['x-user-email'];
  if (!email) {
    return res.status(401).json({ error: 'User email header required' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const docId = uuidv4();
  const document = {
    id: docId,
    name: req.file.originalname,
    filename: req.file.filename,
    status: 'draft', // draft, pending, signed
    owner: email,
    signers: [],
    auditTrail: [],
    createdAt: new Date().toISOString(),
  };

  addAudit(document, 'Created', `Document uploaded by ${email}`, req);
  db.documents.push(document);
  writeDb();

  res.status(201).json(document);
});

// Get document details
app.get('/api/documents/:id', (req, res) => {
  const email = req.headers['x-user-email'];
  if (!email) {
    return res.status(401).json({ error: 'User email header required' });
  }

  const doc = db.documents.find(d => d.id === req.params.id);
  if (!doc) {
    return res.status(404).json({ error: 'Document not found' });
  }

  if (doc.owner !== email && !doc.signers.some(s => s.email === email)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  res.json(doc);
});

// Serve the document file
app.get('/api/documents/:id/file', (req, res) => {
  const doc = db.documents.find(d => d.id === req.params.id);
  if (!doc) {
    return res.status(404).json({ error: 'Document not found' });
  }

  // Allow download if owner or signer, or if request includes validation query for public signature
  const email = req.headers['x-user-email'];
  const inviteId = req.query.inviteId;

  let authorized = false;
  if (email && (doc.owner === email || doc.signers.some(s => s.email === email))) {
    authorized = true;
  } else if (inviteId) {
    const invite = db.invitations.find(inv => inv.id === inviteId && inv.documentId === doc.id);
    if (invite) authorized = true;
  }

  if (!authorized) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const file = doc.status === 'signed' ? doc.signedFilename : doc.filename;
  const filePath = path.join(UPLOADS_DIR, file);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found on disk' });
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.sendFile(filePath);
});

// Setup signers and fields
app.post('/api/documents/:id/setup', (req, res) => {
  const email = req.headers['x-user-email'];
  if (!email) {
    return res.status(401).json({ error: 'User email header required' });
  }

  const doc = db.documents.find(d => d.id === req.params.id);
  if (!doc) {
    return res.status(404).json({ error: 'Document not found' });
  }

  if (doc.owner !== email) {
    return res.status(403).json({ error: 'Only the document owner can configure signatures' });
  }

  const { signers } = req.body; // Array of { email, name, fields: [{ page, x, y, width, height, type }] }
  if (!signers || !Array.isArray(signers) || signers.length === 0) {
    return res.status(400).json({ error: 'At least one signer is required' });
  }

  // Clear previous invitations for this document
  db.invitations = db.invitations.filter(inv => inv.documentId !== doc.id);

  // Set up signers with invite IDs
  doc.signers = signers.map(s => {
    const inviteId = uuidv4();
    
    db.invitations.push({
      id: inviteId,
      documentId: doc.id,
      signerEmail: s.email,
      signerName: s.name
    });

    return {
      name: s.name,
      email: s.email,
      inviteId: inviteId,
      status: 'pending',
      fields: s.fields || [],
      signedAt: null
    };
  });

  doc.status = 'pending';
  addAudit(doc, 'Sent', `Document configuration sent to signers: ${signers.map(s => s.email).join(', ')}`, req);
  
  writeDb();
  res.json(doc);
});

// Public: Get signature invitation details
app.get('/api/invitations/:inviteId', (req, res) => {
  const invite = db.invitations.find(inv => inv.id === req.params.inviteId);
  if (!invite) {
    return res.status(404).json({ error: 'Invitation not found or expired' });
  }

  const doc = db.documents.find(d => d.id === invite.documentId);
  if (!doc) {
    return res.status(404).json({ error: 'Associated document not found' });
  }

  const signerInfo = doc.signers.find(s => s.email === invite.signerEmail);

  res.json({
    inviteId: invite.id,
    documentId: doc.id,
    documentName: doc.name,
    status: doc.status,
    signer: {
      name: signerInfo.name,
      email: signerInfo.email,
      status: signerInfo.status,
      fields: signerInfo.fields
    }
  });
});

// Public: Submit signature and stamp PDF
app.post('/api/invitations/:inviteId/sign', async (req, res) => {
  const invite = db.invitations.find(inv => inv.id === req.params.inviteId);
  if (!invite) {
    return res.status(404).json({ error: 'Invitation not found' });
  }

  const doc = db.documents.find(d => d.id === invite.documentId);
  if (!doc) {
    return res.status(404).json({ error: 'Document not found' });
  }

  const signer = doc.signers.find(s => s.email === invite.signerEmail);
  if (!signer || signer.status === 'signed') {
    return res.status(400).json({ error: 'Signer has already signed or is invalid' });
  }

  const { signatureData } = req.body; // Base64 data URL of signature image
  if (!signatureData) {
    return res.status(400).json({ error: 'Signature image is required' });
  }

  try {
    signer.status = 'signed';
    signer.signedAt = new Date().toISOString();
    
    addAudit(doc, 'Signed', `Digitally signed by ${signer.name} (${signer.email})`, req);

    // Check if all signers have signed
    const allSigned = doc.signers.every(s => s.status === 'signed');
    if (allSigned) {
      doc.status = 'signed';
    }

    // PDF modification process using pdf-lib
    const sourceFilePath = path.join(UPLOADS_DIR, doc.filename);
    const existingPdfBytes = fs.readFileSync(sourceFilePath);
    
    const pdfDoc = await PDFDocument.load(existingPdfBytes);
    
    // Stamp signature onto the page(s)
    // base64 image decoding
    const base64Data = signatureData.replace(/^data:image\/png;base64,/, "");
    const signatureImageBytes = Buffer.from(base64Data, 'base64');
    const signatureImage = await pdfDoc.embedPng(signatureImageBytes);

    const pages = pdfDoc.getPages();

    // Place the signature in each configured field
    signer.fields.forEach(field => {
      const pageIndex = field.page - 1;
      if (pageIndex >= 0 && pageIndex < pages.length) {
        const page = pages[pageIndex];
        const { width: pageW, height: pageH } = page.getSize();
        
        // Coordinates in PDF (measured from bottom-left corner)
        // field.x, field.y, field.width, field.height are percentages of page size
        const stampW = (field.width / 100) * pageW;
        const stampH = (field.height / 100) * pageH;
        const stampX = (field.x / 100) * pageW;
        // Inverting Y because web uses top-left, PDF uses bottom-left
        const stampY = pageH - ((field.y / 100) * pageH) - stampH;

        page.drawImage(signatureImage, {
          x: stampX,
          y: stampY,
          width: stampW,
          height: stampH
        });
      }
    });

    // If all signers completed signing, append Audit Certificate page
    if (allSigned) {
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      
      const certificatePage = pdfDoc.addPage();
      const { width: pageW, height: pageH } = certificatePage.getSize();

      // Certificate layout
      // Draw border
      certificatePage.drawRectangle({
        x: 20,
        y: 20,
        width: pageW - 40,
        height: pageH - 40,
        borderColor: rgb(0.12, 0.16, 0.27),
        borderWidth: 2,
        opacity: 0.8
      });

      // Title
      certificatePage.drawText('CERTIFICATE OF COMPLETION & AUDIT TRAIL', {
        x: 40,
        y: pageH - 70,
        size: 18,
        font: fontBold,
        color: rgb(0.09, 0.38, 0.86)
      });

      // Document details
      certificatePage.drawText(`Document Name: ${doc.name}`, { x: 40, y: pageH - 110, size: 11, font });
      certificatePage.drawText(`Document ID: ${doc.id}`, { x: 40, y: pageH - 128, size: 11, font });
      certificatePage.drawText(`Created Date: ${new Date(doc.createdAt).toUTCString()}`, { x: 40, y: pageH - 146, size: 11, font });
      certificatePage.drawText(`Completed Date: ${new Date().toUTCString()}`, { x: 40, y: pageH - 164, size: 11, font });

      certificatePage.drawLine({
        start: { x: 40, y: pageH - 185 },
        end: { x: pageW - 40, y: pageH - 185 },
        thickness: 1,
        color: rgb(0.8, 0.8, 0.8)
      });

      // Signer details header
      certificatePage.drawText('SIGNER SUMMARY', {
        x: 40,
        y: pageH - 215,
        size: 13,
        font: fontBold,
        color: rgb(0.12, 0.16, 0.27)
      });

      let yPos = pageH - 240;
      doc.signers.forEach((s, idx) => {
        certificatePage.drawText(`${idx + 1}. Signer Name: ${s.name} (${s.email})`, { x: 40, y: yPos, size: 11, font: fontBold });
        certificatePage.drawText(`   Status: SIGNED   |   Signed At: ${new Date(s.signedAt).toUTCString()}`, { x: 40, y: yPos - 18, size: 10, font });
        yPos -= 40;
      });

      certificatePage.drawLine({
        start: { x: 40, y: yPos },
        end: { x: pageW - 40, y: yPos },
        thickness: 1,
        color: rgb(0.8, 0.8, 0.8)
      });

      // Audit logs header
      yPos -= 30;
      certificatePage.drawText('SECURITY AUDIT LOGS', {
        x: 40,
        y: yPos,
        size: 13,
        font: fontBold,
        color: rgb(0.12, 0.16, 0.27)
      });

      yPos -= 20;
      doc.auditTrail.forEach(log => {
        if (yPos > 60) {
          const logText = `${new Date(log.timestamp).toUTCString()} - IP: ${log.ip} - ${log.event}: ${log.details}`;
          certificatePage.drawText(logText.substring(0, 95), { x: 40, y: yPos, size: 8, font });
          yPos -= 14;
        }
      });

      // Footer
      certificatePage.drawText('This document has been electronically signed and verified. Integrity of records maintained.', {
        x: 40,
        y: 40,
        size: 9,
        font: font,
        color: rgb(0.5, 0.5, 0.5)
      });
    }

    const modifiedPdfBytes = await pdfDoc.save();
    
    // Save as signed file
    const signedFilename = `signed-${doc.filename}`;
    const signedFilePath = path.join(UPLOADS_DIR, signedFilename);
    fs.writeFileSync(signedFilePath, modifiedPdfBytes);
    
    doc.signedFilename = signedFilename;

    writeDb();
    res.json({ message: 'Document successfully signed', document: doc });
  } catch (error) {
    console.error('Signing error:', error);
    res.status(500).json({ error: 'Failed to process signature on the PDF' });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Document Signature App server running at http://localhost:${PORT}`);
});
