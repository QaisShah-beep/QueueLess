import { useEffect, useState, useRef } from 'react';
import QRCode from 'qrcode';
import Button from './Button.jsx';

export default function QRCodeModal({ queue, businessName, isOpen, onClose }) {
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
        dark: '#1e1b4b',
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
            @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@500;700;800&display=swap');
            body {
              font-family: 'Manrope', -apple-system, sans-serif;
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
              font-size: 16px;
              letter-spacing: 0.05em;
              text-transform: uppercase;
              margin-bottom: 8px;
            }
            .business {
              font-size: 26px;
              font-weight: 800;
              color: #0f172a;
              margin: 0 0 6px 0;
            }
            .queue-name {
              display: inline-block;
              background: #eef2ff;
              color: #4338ca;
              font-weight: 700;
              font-size: 16px;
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
              color: #1e1b4b;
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-slate-100 bg-white p-6 shadow-2xl sm:p-8">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close modal"
        >
          <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
              clipRule="evenodd"
            />
          </svg>
        </button>

        <div className="text-center" ref={printRef}>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
            <span>Queue QR Code</span>
          </div>
          <h2 className="mt-2 text-xl font-extrabold text-slate-900">{queue.name}</h2>
          <p className="mt-1 text-xs text-slate-500">
            Token prefix: <span className="font-bold text-indigo-600">{queue.prefix}</span> · Est. {queue.avgServiceTime} mins/person
          </p>

          <div className="my-6 flex justify-center">
            <div className="rounded-2xl border-2 border-slate-100 bg-white p-3 shadow-inner">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`QR code for ${queue.name}`}
                  className="h-56 w-56 rounded-xl object-contain"
                />
              ) : (
                <div className="grid h-56 w-56 place-items-center text-xs text-slate-400">
                  Generating QR…
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-600">
            Customers can scan this code with their smartphone camera to join without registering.
          </p>

          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 text-left">
            <span className="truncate text-xs text-slate-600 font-mono select-all">
              {joinUrl}
            </span>
            <button
              onClick={handleCopy}
              className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-indigo-600 border border-slate-200 shadow-sm hover:bg-indigo-50 transition"
            >
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={handleDownload} className="w-full text-xs">
              <svg className="h-4 w-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download PNG
            </Button>
            <Button variant="primary" onClick={handlePrint} className="w-full text-xs">
              <svg className="h-4 w-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              Print Standee
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
