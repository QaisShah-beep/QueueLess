import { useEffect, useState, useRef } from 'react';
import QRCode from 'qrcode';
import Button from './Button.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { IconCheck, IconCopy, IconDownload, IconPrinter, IconQrCode, IconX } from './Icons.jsx';

export default function QRCodeModal({ queue, businessName, isOpen, onClose }) {
  const toast = useToast();
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const printRef = useRef(null);

  const joinUrl = queue ? `${window.location.origin}/queue/${queue.id}` : '';

  useEffect(() => {
    if (!queue || !isOpen) return;

    QRCode.toDataURL(joinUrl, {
      width: 480,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then(setQrUrl)
      .catch((err) => console.error('QR code generation failed:', err));
  }, [queue, isOpen, joinUrl]);

  if (!isOpen || !queue) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      toast.success('Queue URL copied', 'Share or paste this link anywhere.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  }

  function handleDownload() {
    if (!qrUrl) return;
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `queueless-${queue.name.toLowerCase().replace(/\s+/g, '-')}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success('QR code downloaded', 'Ready for print or counter display.');
  }

  function handlePrint() {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Queue QR Code - ${queue.name}</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@500;700;800&display=swap');
            body {
              font-family: 'Inter', -apple-system, sans-serif;
              display: flex;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              margin: 0;
              background-color: #f8fafc;
              color: #0f172a;
            }
            .poster {
              background: #ffffff;
              width: 450px;
              padding: 40px 32px;
              border-radius: 24px;
              box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1);
              text-align: center;
              border: 1px solid #e2e8f0;
            }
            .brand {
              color: #4f46e5;
              font-weight: 800;
              font-size: 14px;
              letter-spacing: 0.08em;
              text-transform: uppercase;
              margin-bottom: 8px;
            }
            .business {
              font-size: 26px;
              font-weight: 800;
              color: #0f172a;
              margin: 0 0 8px 0;
            }
            .queue-name {
              display: inline-block;
              background: #eef2ff;
              color: #4338ca;
              font-weight: 700;
              font-size: 15px;
              padding: 6px 16px;
              border-radius: 9999px;
              margin-bottom: 24px;
            }
            .qr-wrapper {
              background: #ffffff;
              padding: 16px;
              border-radius: 16px;
              display: inline-block;
              border: 2px dashed #cbd5e1;
              margin-bottom: 20px;
            }
            .qr-wrapper img {
              width: 280px;
              height: 280px;
              display: block;
            }
            .instructions {
              font-size: 18px;
              font-weight: 700;
              color: #0f172a;
              margin-bottom: 6px;
            }
            .subtext {
              font-size: 14px;
              color: #64748b;
              margin: 0 0 18px 0;
            }
            .url {
              font-size: 12px;
              color: #94a3b8;
              word-break: break-all;
            }
            @media print {
              body { background: #ffffff; }
              .poster { box-shadow: none; border: none; width: 100%; max-width: 500px; padding: 20px; }
            }
          </style>
        </head>
        <body>
          <div class="poster">
            <div class="brand">QueueLess</div>
            <h1 class="business">${businessName || 'Welcome'}</h1>
            <div class="queue-name">${queue.name} (Prefix: ${queue.prefix})</div>
            <div class="qr-wrapper">
              <img src="${qrUrl}" alt="Scan to join queue" />
            </div>
            <div class="instructions">Scan with your phone camera</div>
            <p class="subtext">Get your live digital token and track your turn without standing in line.</p>
            <div class="url">${joinUrl}</div>
          </div>
          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-modal animate-modal sm:p-7">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close modal"
        >
          <IconX className="h-4 w-4" />
        </button>

        <div className="text-center" ref={printRef}>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
            <IconQrCode className="h-3.5 w-3.5" />
            <span>Queue Check-In QR</span>
          </div>
          <h2 className="mt-2.5 text-xl font-extrabold text-slate-900">{queue.name}</h2>
          <p className="mt-1 text-xs text-slate-500">
            Prefix: <span className="font-mono font-bold text-indigo-600">{queue.prefix}</span> · Est.{' '}
            {queue.avgServiceTime} mins/person
          </p>

          <div className="my-5 flex justify-center">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 shadow-xs">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`QR code for ${queue.name}`}
                  className="h-52 w-52 rounded-xl bg-white object-contain p-1.5"
                />
              ) : (
                <div className="grid h-52 w-52 place-items-center text-xs text-slate-400">
                  Generating QR…
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-600">
            Customers scan this code with their phone camera to join immediately—no app needed.
          </p>

          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 text-left">
            <span className="truncate font-mono text-xs text-slate-600 select-all">
              {joinUrl}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-600 shadow-xs transition hover:bg-indigo-50"
            >
              {copied ? <IconCheck className="h-3 w-3" /> : <IconCopy className="h-3 w-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button variant="secondary" size="sm" onClick={handleDownload} className="w-full">
              <IconDownload className="h-3.5 w-3.5" />
              <span>Download PNG</span>
            </Button>
            <Button variant="primary" size="sm" onClick={handlePrint} className="w-full">
              <IconPrinter className="h-3.5 w-3.5" />
              <span>Print Standee</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
