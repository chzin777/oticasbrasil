import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { FrameCutout } from '../lib/tryOn';

/* Provador virtual: a câmera frontal com os óculos do produto acompanhando o rosto.
   A detecção roda no aparelho do cliente; nenhuma imagem é gravada nem enviada. */

interface TryOnModalProps {
  cutout: FrameCutout;
  productName: string;
  onClose: () => void;
}

// Pontos do rosto usados (numeração do MediaPipe). A tela é um espelho: o lado esquerdo do cliente aparece à esquerda.
const NOSE_BRIDGE = 168;
const LEFT_TEMPLE = 356;
const RIGHT_TEMPLE = 127;
const LEFT_EAR = 454;
const RIGHT_EAR = 234;
const FOREHEAD = 10;
const CHIN = 152;

/** Largura da armação em relação à distância entre as têmporas */
const FRAME_WIDTH = 1.02;
/** Altura da foto dos óculos que fica na linha dos olhos, no alto do nariz */
const BRIDGE_HEIGHT = 0.34;

const createLandmarker = async (): Promise<FaceLandmarker> => {
  const { FaceLandmarker: Landmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
  const files = await FilesetResolver.forVisionTasks('/tryon/wasm');
  const create = (delegate: 'GPU' | 'CPU') => Landmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: '/tryon/face_landmarker.task', delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
  });
  return create('GPU').catch(() => create('CPU'));
};

/* Posição dos óculos: centro da ponte, eixos (com a inclinação e o giro do rosto) e pontos das orelhas */
const poseOf = (landmarks: NormalizedLandmark[], width: number, height: number) => {
  const point = (index: number) => {
    const { x, y, z } = landmarks[index];
    return [(1 - x) * width, y * height, z * width];
  };
  const subtract = (a: number[], b: number[]) => a.map((value, i) => value - b[i]);
  const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i], 0);
  const across = subtract(point(RIGHT_TEMPLE), point(LEFT_TEMPLE));
  const faceWidth = Math.hypot(...across);
  const right = across.map((value) => value / faceWidth);
  const vertical = subtract(point(CHIN), point(FOREHEAD));
  const lean = dot(vertical, right);
  const straight = vertical.map((value, i) => value - right[i] * lean);
  const down = straight.map((value) => value / Math.hypot(...straight));
  const middle = (a: number, b: number) => point(a).map((value, i) => (value + point(b)[i]) / 2);
  const bridge = point(NOSE_BRIDGE);
  const leftEar = middle(LEFT_TEMPLE, LEFT_EAR);
  const rightEar = middle(RIGHT_TEMPLE, RIGHT_EAR);
  return [bridge[0], bridge[1], right[0], right[1], down[0], down[1], faceWidth * FRAME_WIDTH, leftEar[0], leftEar[1], rightEar[0], rightEar[1]];
};

const drawFrame = (context: CanvasRenderingContext2D, pose: number[], { canvas: glasses, templeColor }: FrameCutout) => {
  const [x, y, rightX, rightY, downX, downY, frameWidth, leftEarX, leftEarY, rightEarX, rightEarY] = pose;
  const scale = frameWidth / glasses.width;
  const frameHeight = glasses.height * scale;

  // Haste do lado que o rosto virado deixa à mostra
  const hingeDrop = (0.22 - BRIDGE_HEIGHT) * frameHeight;
  [{ side: -1, earX: leftEarX, earY: leftEarY }, { side: 1, earX: rightEarX, earY: rightEarY }].forEach(({ side, earX, earY }) => {
    const hingeX = x + rightX * side * frameWidth * 0.485 + downX * hingeDrop;
    const hingeY = y + rightY * side * frameWidth * 0.485 + downY * hingeDrop;
    const visible = ((earX - hingeX) * rightX + (earY - hingeY) * rightY) * side;
    if (visible < frameWidth * 0.03) return;
    context.strokeStyle = templeColor;
    context.lineWidth = Math.max(2, frameHeight * 0.075);
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(hingeX, hingeY);
    context.lineTo(earX, earY);
    context.stroke();
  });

  context.save();
  context.transform(rightX * scale, rightY * scale, downX * scale, downY * scale, x, y);
  context.drawImage(glasses, -glasses.width / 2, -glasses.height * BRIDGE_HEIGHT);
  context.restore();
};

const cameraError = (cause: unknown) => {
  const name = (cause as { name?: string })?.name;
  if (name === 'NotAllowedError') return 'A câmera está bloqueada. Libere o acesso à câmera para este site nas configurações do navegador e tente de novo.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Não encontramos uma câmera neste aparelho.';
  if (name === 'NotReadableError') return 'A câmera está sendo usada por outro aplicativo. Feche-o e tente de novo.';
  return 'Não foi possível abrir o provador. Verifique sua conexão e tente de novo.';
};

export const TryOnModal: React.FC<TryOnModalProps> = ({ cutout, productName, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'searching' | 'ready'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let stopped = false;
    let request = 0;
    let stream: MediaStream | null = null;
    let landmarker: FaceLandmarker | null = null;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;

    const release = () => {
      stopped = true;
      cancelAnimationFrame(request);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      landmarker?.close();
      landmarker = null;
    };

    const start = async () => {
      setError('');
      setStatus('loading');
      const detector = createLandmarker();
      detector.catch(() => undefined);
      try {
        const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (stopped) return opened.getTracks().forEach((track) => track.stop());
        stream = opened;
        video.srcObject = stream;
        await video.play();
        const ready = await detector;
        if (stopped) return ready.close();
        landmarker = ready;
      } catch (cause) {
        void detector.then((created) => { if (created !== landmarker) created.close(); }, () => undefined);
        if (stopped) return;
        release();
        setError(cameraError(cause));
        return;
      }

      setStatus('searching');
      let pose: number[] | null = null;
      let lastTime = -1;
      let lastSeen = 0;
      const tick = () => {
        if (stopped || !landmarker) return;
        request = requestAnimationFrame(tick);
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context || video.readyState < 2 || video.currentTime === lastTime) return;
        lastTime = video.currentTime;
        const { videoWidth: width, videoHeight: height } = video;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const now = performance.now();
        const [landmarks] = landmarker.detectForVideo(video, now).faceLandmarks;
        context.save();
        context.setTransform(-1, 0, 0, 1, width, 0);
        context.drawImage(video, 0, 0, width, height);
        context.restore();
        if (landmarks) {
          const target = poseOf(landmarks, width, height);
          // Parado: suaviza o tremor. Em movimento: acompanha na hora.
          const moved = pose ? Math.hypot(target[0] - pose[0], target[1] - pose[1]) / target[6] : 1;
          const follow = Math.min(1, 0.35 + moved * 12);
          pose = pose ? pose.map((value, i) => value + (target[i] - value) * follow) : target;
          drawFrame(context, pose, cutout);
          lastSeen = now;
          setStatus('ready');
        } else {
          pose = null;
          if (now - lastSeen > 800) setStatus('searching');
        }
      };
      tick();
    };
    void start();
    return release;
  }, [cutout, attempt]);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Experimentar ${productName} com a câmera`}
        onClick={(event) => event.stopPropagation()}
        className="relative flex h-full w-full flex-col overflow-hidden bg-[#0b1736] sm:h-auto sm:max-w-4xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
          <p className="min-w-0 truncate text-sm font-bold">{productName}</p>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Fechar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 cursor-pointer">
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
        <div className="relative min-h-0 flex-1 bg-black sm:aspect-video sm:max-h-[70vh] sm:flex-none">
          <canvas ref={canvasRef} className={`h-full w-full object-cover ${error ? 'invisible' : ''}`} />
          {error ? (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <p className="max-w-sm text-sm font-semibold text-white">{error}</p>
              <button type="button" onClick={() => setAttempt((value) => value + 1)} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#061748] cursor-pointer">Tentar de novo</button>
            </div>
          ) : status !== 'ready' && (
            <p role="status" className="absolute inset-x-0 bottom-5 mx-auto w-fit max-w-[90%] rounded-full bg-black/65 px-4 py-2 text-center text-xs font-bold text-white">
              {status === 'loading' ? 'Abrindo a câmera...' : 'Olhe de frente para a câmera'}
            </p>
          )}
        </div>
        <p className="px-4 py-3 text-center text-[11px] leading-snug text-white/75">
          Simulação com tamanho aproximado. Sua imagem fica só no seu aparelho: nada é gravado nem enviado.
        </p>
      </div>
    </div>,
    document.body,
  );
};
