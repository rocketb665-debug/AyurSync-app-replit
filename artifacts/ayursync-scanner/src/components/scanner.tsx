import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface ScannerProps {
  mode: "barcode" | "vision";
  onScanSuccess: (decodedText: string) => void;
  onCapture: (imageBase64: string, mimeType: string) => void;
}

export function Scanner({ mode, onScanSuccess, onCapture }: ScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    if (mode === "barcode") {
      const targetElement = document.getElementById("reader");
      if (!targetElement) return;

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
              // Ignore ongoing scan errors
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
        if (scannerRef.current) {
          scannerRef.current.clear();
        }
      };
    } else if (mode === "vision") {
      const startVisionCamera = async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
          if (isMounted && videoRef.current) {
            videoRef.current.srcObject = stream;
            streamRef.current = stream;
          }
        } catch (err) {
          if (isMounted) {
            console.error("Error starting vision camera:", err);
            setError("Could not access camera. Please ensure camera permissions are granted.");
          }
        }
      };

      startVisionCamera();

      return () => {
        isMounted = false;
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop());
        }
      };
    }

    return () => {
      isMounted = false;
    };
  }, [mode, onScanSuccess]);

  const handleCaptureClick = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const base64 = dataUrl.split(",")[1];
    onCapture(base64, "image/jpeg");
  };

  if (error) {
    return (
      <div className="p-4 h-full flex flex-col items-center justify-center bg-background text-center relative z-20">
        <Alert variant="destructive" className="bg-red-500/10 border-red-500/20 text-red-400">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Camera Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
        <p className="mt-4 text-muted-foreground text-sm">You can still enter a barcode manually below.</p>
      </div>
    );
  }

  if (mode === "vision") {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-black overflow-hidden relative">
        <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
        <div className="absolute top-20 text-white/80 text-sm font-medium tracking-wide bg-black/40 px-4 py-1.5 rounded-full backdrop-blur">
          Position food in frame
        </div>
        <div className="absolute bottom-12 left-0 right-0 px-6 flex justify-center z-20">
          <Button 
            size="lg"
            className="w-full max-w-xs py-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white shadow-xl text-lg"
            onClick={handleCaptureClick}
            data-testid="button-capture-image"
          >
            Capture Image
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-black overflow-hidden relative">
      <div id="reader" className="w-full h-full object-cover" />
      <div className="absolute inset-0 border-[100px] border-black/60 pointer-events-none" />
    </div>
  );
}
