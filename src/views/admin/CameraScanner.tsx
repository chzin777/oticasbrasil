import React, { useEffect, useRef, useState } from 'react';

/* Leitura de etiqueta / código de barras pela câmera do celular (leitor nativo do navegador, BarcodeDetector).
   Cada código lido vai para onCode, igual ao leitor USB; o mesmo código só é aceito de novo depois de uma pausa. */

interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]> }
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const WANTED_FORMATS = ['code_128', 'code_39', 'code_93', 'codabar', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'qr_code', 'data_matrix'];
const REPEAT_PAUSE_MS = 1500;

const detectorClass = () => (typeof window !== 'undefined' ? (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector : undefined);

export const cameraScanSupported = () =>
  Boolean(detectorClass()) && typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

export const CameraScanner: React.FC<{ onCode: (code: string) => void; onClose: () => void }> = ({ onCode, onClose }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  const [error, setError] = useState('');
  const [lastRead, setLastRead] = useState('');

  useEffect(() => { onCodeRef.current = onCode; }, [onCode]);

  useEffect(() => {
    const Detector = detectorClass();
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador não lê códigos pela câmera. No celular, use o Chrome (Android).');
      return;
    }
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    let last = { code: '', at: 0 };

    const start = async () => {
      try {
        const supported = await (Detector as unknown as { getSupportedFormats?: () => Promise<string[]> }).getSupportedFormats?.().catch(() => []) ?? [];
        const formats = supported.length ? WANTED_FORMATS.filter((format) => supported.includes(format)) : WANTED_FORMATS;
        const detector = new Detector({ formats });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
        if (stopped) return;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        const tick = async () => {
          if (stopped) return;
          if (video.readyState >= 2) {
            try {
              const found = await detector.detect(video);
              const code = found.find((item) => item.rawValue?.trim())?.rawValue.trim();
              const now = Date.now();
              if (code && (code !== last.code || now - last.at > REPEAT_PAUSE_MS)) {
                last = { code, at: now };
                setLastRead(code);
                navigator.vibrate?.(80);
                onCodeRef.current(code);
              } else if (code) {
                last.at = now;
              }
            } catch {
              // quadro sem leitura: tenta no próximo
            }
          }
          if (!stopped) timer = window.setTimeout(() => void tick(), 200);
        };
        void tick();
      } catch (cause) {
        const name = (cause as { name?: string })?.name;
        setError(name === 'NotAllowedError'
          ? 'A câmera foi bloqueada. Libere o acesso à câmera para este site nas configurações do navegador.'
          : 'Não foi possível abrir a câmera deste aparelho.');
      }
    };
    void start();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border-2 border-[#4156b8] bg-[#0b1736]">
      {error ? (
        <p className="p-4 text-sm font-semibold text-white">{error}</p>
      ) : (
        <div className="relative">
          <video ref={videoRef} muted playsInline className="block max-h-[45vh] w-full object-cover" />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-[#dbee2c] shadow-[0_0_12px_#dbee2c]" aria-hidden="true" />
        </div>
      )}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-white/80">
        <span className="min-w-0 break-words">{lastRead ? <>Lido: <span className="font-mono font-bold text-white">{lastRead}</span></> : 'Aponte a câmera para o código de barras'}</span>
        <button type="button" onClick={onClose} className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 font-bold text-white hover:bg-white/25 cursor-pointer">Fechar câmera</button>
      </div>
    </div>
  );
};
