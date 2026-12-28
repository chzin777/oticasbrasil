/* Copia para public/tryon/wasm o motor de detecção de rosto do provador virtual (vem do pacote @mediapipe/tasks-vision).
   Roda antes de `npm run dev` e `npm run build`; o modelo do rosto (face_landmarker.task) já fica no repositório.
   A versão do pacote é fixa de propósito: a partir da 1.x ele envia métricas de uso ao Google. */
import { cpSync, mkdirSync } from 'node:fs';

const FROM = 'node_modules/@mediapipe/tasks-vision/wasm';
const TO = 'public/tryon/wasm';

mkdirSync(TO, { recursive: true });
for (const name of ['vision_wasm_internal', 'vision_wasm_nosimd_internal']) {
  for (const extension of ['js', 'wasm']) cpSync(`${FROM}/${name}.${extension}`, `${TO}/${name}.${extension}`);
}
