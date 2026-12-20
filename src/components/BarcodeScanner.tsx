import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { CameraOff } from 'lucide-react';

interface BarcodeScannerProps {
  onDetected: (code: string) => void;
}

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({ onDetected }) => {
  const regionId = 'caltrack-barcode-region';
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);
  const [camError, setCamError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const scanner = new Html5Qrcode(regionId);
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 140 } },
        (decodedText) => {
          if (!mounted || handledRef.current) return;
          handledRef.current = true;
          scanner.stop().catch(() => undefined);
          onDetected(decodedText);
        },
        () => undefined
      )
      .catch(() => {
        if (mounted) {
          setCamError(
            'Camera unavailable here (requires HTTPS on mobile or camera permission). You can type the barcode below or snap the nutrition label.'
          );
        }
      });

    return () => {
      mounted = false;
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => undefined);
      }
    };
  }, [onDetected]);

  if (camError) {
    return (
      <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 p-5 text-center text-xs text-slate-600 dark:text-slate-300 flex flex-col items-center gap-2">
        <CameraOff className="w-7 h-7 text-slate-400" />
        <p>{camError}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-black">
      <div id={regionId} className="w-full min-h-[220px]" />
    </div>
  );
};
