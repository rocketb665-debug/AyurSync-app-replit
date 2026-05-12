import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

interface ScannerProps {
  onScanSuccess: (decodedText: string) => void;
}

export function Scanner({ onScanSuccess }: ScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Wait for element to be in DOM
    const targetElement = document.getElementById("reader");
    if (!targetElement) return;

    let isMounted = true;
    
    // Initialize scanner
    const html5QrcodeScanner = new Html5Qrcode("reader");
    scannerRef.current = html5QrcodeScanner;

    const startScanner = async () => {
      try {
        await html5QrcodeScanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 250, height: 150 } },
          (decodedText) => {
            if (isMounted) {
              html5QrcodeScanner.stop().catch(console.error);
              onScanSuccess(decodedText);
            }
          },
          (_errorMessage) => {
            // Ignore ongoing scan errors (normal when no QR found)
          }
        );
      } catch (err) {
        if (isMounted) {
          console.error("Error starting scanner:", err);
          setError("Could not access camera. Please ensure camera permissions are granted.");
        }
      }
    };

    startScanner();

    return () => {
      isMounted = false;
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(console.error);
      }
      // Also clear the element
      if (scannerRef.current) {
        scannerRef.current.clear();
      }
    };
  }, [onScanSuccess]);

  if (error) {
    return (
      <div className="p-4 h-full flex items-center justify-center bg-background">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Camera Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-black overflow-hidden relative">
      <div id="reader" className="w-full h-full object-cover" />
      <div className="absolute inset-0 border-[100px] border-black/50 pointer-events-none" />
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-[250px] h-[150px] border-2 border-primary rounded-xl relative">
          <div className="absolute -left-1 -top-1 w-4 h-4 border-t-4 border-l-4 border-primary" />
          <div className="absolute -right-1 -top-1 w-4 h-4 border-t-4 border-r-4 border-primary" />
          <div className="absolute -left-1 -bottom-1 w-4 h-4 border-b-4 border-l-4 border-primary" />
          <div className="absolute -right-1 -bottom-1 w-4 h-4 border-b-4 border-r-4 border-primary" />
        </div>
      </div>
    </div>
  );
}
