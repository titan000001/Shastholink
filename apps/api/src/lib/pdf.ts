import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface SlipData {
  bookingRef: string;
  qrToken: string;
  patientName: string;
  patientCode: string;
  doctorName: string;
  bmdcRegNo: string;
  doctorVerified: boolean;
  specialty: string;
  chamberName: string;
  address: string;
  appointmentDate: string;
  slotTime: string;
  slotNumber: number;
  consultationFee: number;
  paymentMethod: string;
  paymentStatus: string;
  bookingStatus: string;
  isDemo?: boolean;
}

export async function generateBookingSlipPdf(data: SlipData): Promise<Buffer> {
  // QR code strictly contains secure reference token only — never raw PII
  const qrPayload = `SHL:BOOKING:${data.bookingRef}:${data.qrToken}`;
  const qrDataUrl = await QRCode.toDataURL(qrPayload, { margin: 1, width: 180 });
  const qrBuffer = Buffer.from(qrDataUrl.split(',')[1], 'base64');

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header Bar
    doc.rect(0, 0, doc.page.width, 95).fill('#0369a1');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(22).text('ShasthoLink', 45, 28);
    doc.font('Helvetica').fontSize(11).text('Your Health, Connected. | Digital Healthcare Ecosystem of Bangladesh', 45, 56);
    doc.font('Helvetica-Bold').fontSize(12).text('APPOINTMENT BOOKING SLIP', 380, 38, { align: 'right', width: 170 });

    if (data.isDemo) {
      doc.fillColor('#fde047').font('Helvetica-Bold').fontSize(9).text('DEMO DATA — NOT A REAL MEDICAL BOOKING', 45, 74);
    }

    doc.fillColor('#0f172a');
    let y = 120;

    // Booking Meta Box
    doc.roundedRect(45, y, 360, 72, 6).fillAndStroke('#f0f9ff', '#bae6fd');
    doc.fillColor('#0369a1').font('Helvetica-Bold').fontSize(10).text('BOOKING REFERENCE', 60, y + 14);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(18).text(data.bookingRef, 60, y + 29);
    doc.font('Helvetica').fontSize(10).fillColor('#475569').text(`Status: ${data.bookingStatus}   |   Payment: ${data.paymentStatus} (${data.paymentMethod})`, 60, y + 52);

    // QR Code on right
    doc.image(qrBuffer, 430, y - 5, { width: 110 });
    doc.font('Helvetica').fontSize(8).fillColor('#64748b').text('Scan to verify reference token', 420, y + 105, { width: 130, align: 'center' });

    y += 105;

    const section = (title: string, rows: [string, string][]) => {
      doc.font('Helvetica-Bold').fontSize(12).fillColor('#0369a1').text(title, 45, y);
      y += 18;
      doc.moveTo(45, y).lineTo(550, y).strokeColor('#cbd5e1').lineWidth(1).stroke();
      y += 10;
      for (const [label, value] of rows) {
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#334155').text(label, 45, y, { width: 165 });
        doc.font('Helvetica').fontSize(10).fillColor('#0f172a').text(value || '-', 215, y, { width: 335 });
        y += 20;
      }
      y += 12;
    };

    section('Patient Details', [
      ['Patient Name:', data.patientName],
      ['Patient ID:', data.patientCode],
    ]);

    section('Doctor & Chamber Details', [
      ['Doctor:', `${data.doctorName} (${data.doctorVerified ? 'Verified' : 'Unverified / Pending'})`],
      ['BMDC Reg No.:', data.bmdcRegNo],
      ['Specialty:', data.specialty],
      ['Hospital / Chamber:', data.chamberName],
      ['Address:', data.address],
    ]);

    section('Appointment Schedule & Fee', [
      ['Date:', data.appointmentDate],
      ['Time Slot:', data.slotTime],
      ['Serial Number:', `#${data.slotNumber}`],
      ['Consultation Fee:', `BDT ${data.consultationFee.toLocaleString('en-US')}`],
    ]);

    doc.roundedRect(45, y, 505, 62, 6).fillAndStroke('#f8fafc', '#e2e8f0');
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('Important Notes:', 58, y + 10);
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(
      '• Please arrive 15 minutes before your scheduled slot.\n' +
      '• QR code encodes only an opaque verification token — no personal medical details are stored in the QR.\n' +
      '• Support Helpline (Demo): support@shastholink.local | ShasthoLink Platform',
      58, y + 24, { width: 480 }
    );

    doc.end();
  });
}

export interface PrescriptionPdfData {
  rxRef: string;
  date: string;
  doctorName: string;
  bmdcRegNo: string;
  qualifications: string;
  specialty: string;
  patientName: string;
  patientCode: string;
  diagnosis: string;
  medicines: { name: string; dosage: string; frequency: string; duration: string; notes?: string }[];
  advice?: string;
  followupDate?: string;
}

export async function generatePrescriptionPdf(data: PrescriptionPdfData): Promise<Buffer> {
  const qrPayload = `SHL:RX:${data.rxRef}`;
  const qrDataUrl = await QRCode.toDataURL(qrPayload, { margin: 1, width: 150 });
  const qrBuffer = Buffer.from(qrDataUrl.split(',')[1], 'base64');

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, 90).fill('#0f766e');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('ShasthoLink Digital Prescription', 45, 26);
    doc.font('Helvetica').fontSize(10).text(`${data.doctorName} | ${data.qualifications} | ${data.specialty}`, 45, 52);
    doc.font('Helvetica').fontSize(9).text(`BMDC Reg: ${data.bmdcRegNo}   |   RX Ref: ${data.rxRef}`, 45, 68);

    doc.image(qrBuffer, 470, 12, { width: 68 });

    let y = 115;
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text(`Patient: ${data.patientName} (${data.patientCode})`, 45, y);
    doc.font('Helvetica').fontSize(10).text(`Date: ${data.date}`, 400, y, { align: 'right', width: 150 });
    y += 22;
    doc.moveTo(45, y).lineTo(550, y).strokeColor('#cbd5e1').stroke();
    y += 16;

    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f766e').text('Clinical Diagnosis / Notes', 45, y);
    y += 16;
    doc.font('Helvetica').fontSize(10).fillColor('#0f172a').text(data.diagnosis, 45, y, { width: 505 });
    y += 38;

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#0f766e').text('Rx', 45, y);
    y += 24;

    data.medicines.forEach((m, idx) => {
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(`${idx + 1}. ${m.name} (${m.dosage})`, 55, y);
      y += 15;
      doc.font('Helvetica').fontSize(9.5).fillColor('#475569').text(`   Frequency: ${m.frequency}   |   Duration: ${m.duration}${m.notes ? `   |   ${m.notes}` : ''}`, 55, y);
      y += 22;
    });

    if (data.advice) {
      y += 12;
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f766e').text('Advice / Instructions', 45, y);
      y += 16;
      doc.font('Helvetica').fontSize(10).fillColor('#0f172a').text(data.advice, 45, y, { width: 505 });
      y += 36;
    }

    if (data.followupDate) {
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0369a1').text(`Suggested Follow-up Date: ${data.followupDate}`, 45, y);
      y += 24;
    }

    doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text(
      'Generated via ShasthoLink (Demo Environment). Prescriptions must be validated by a licensed registered physician and dispensed in compliance with Bangladesh DGDA regulations.',
      45, 760, { width: 505, align: 'center' }
    );

    doc.end();
  });
}

export interface InvoicePdfData {
  orderRef: string;
  date: string;
  customerName: string;
  shippingAddress: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  subOrders: {
    subOrderRef: string;
    vendorType: string;
    vendorName: string;
    status: string;
    items: { productName: string; quantity: number; unitPrice: number; lineTotal: number }[];
  }[];
}

export async function generateInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, 82).fill('#0369a1');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('ShasthoLink Order Invoice', 45, 24);
    doc.font('Helvetica').fontSize(10).text(`Order Ref: ${data.orderRef}  |  Date: ${data.date}`, 45, 52);

    let y = 108;
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text(`Customer: ${data.customerName}`, 45, y);
    doc.font('Helvetica').fontSize(9.5).text(`Address: ${data.shippingAddress}`, 45, y + 15);
    doc.text(`Payment: ${data.paymentMethod} (${data.paymentStatus})`, 45, y + 30);
    y += 58;

    for (const sub of data.subOrders) {
      doc.roundedRect(45, y, 505, 24, 4).fill('#f1f5f9');
      doc.fillColor('#0369a1').font('Helvetica-Bold').fontSize(9.5).text(`${sub.vendorType}: ${sub.vendorName} (${sub.subOrderRef}) — ${sub.status}`, 54, y + 7);
      y += 30;
      for (const item of sub.items) {
        doc.fillColor('#0f172a').font('Helvetica').fontSize(9.5).text(item.productName, 54, y, { width: 280 });
        doc.text(`${item.quantity} x BDT ${item.unitPrice}`, 340, y, { width: 100 });
        doc.text(`BDT ${item.lineTotal}`, 445, y, { width: 95, align: 'right' });
        y += 18;
      }
      y += 12;
    }

    doc.moveTo(45, y).lineTo(550, y).strokeColor('#cbd5e1').stroke();
    y += 12;
    doc.font('Helvetica').fontSize(10).text(`Subtotal: BDT ${data.subtotal}`, 350, y, { align: 'right', width: 195 });
    y += 16;
    doc.text(`Shipping: BDT ${data.shippingFee}`, 350, y, { align: 'right', width: 195 });
    y += 18;
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0369a1').text(`Total: BDT ${data.totalAmount}`, 350, y, { align: 'right', width: 195 });

    doc.font('Helvetica').fontSize(8).fillColor('#64748b').text('ShasthoLink Demo Invoice — Sandbox/COD workflow.', 45, 770, { align: 'center', width: 505 });
    doc.end();
  });
}
