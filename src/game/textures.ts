import * as THREE from 'three';

export interface ProceduralTextures {
  terrainBump: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  steelBump: THREE.CanvasTexture;
  steelRoughness: THREE.CanvasTexture;
  timberColor: THREE.CanvasTexture;
  timberBump: THREE.CanvasTexture;
  concreteColor: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  deckColor: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  snowSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. Terrain micro-relief bump + roughness
  const [tbCanvas, tbCtx] = makeCanvas(256, 256);
  const [trCanvas, trCtx] = makeCanvas(256, 256);
  const rngT = seededRand(4041);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 256, 256);
  trCtx.fillStyle = '#d4d4d4';
  trCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = rngT() * 256;
    const y = rngT() * 256;
    const r = 1 + rngT() * 5.5;
    const v = Math.floor(85 + rngT() * 105);
    tbCtx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    tbCtx.beginPath();
    tbCtx.arc(x, y, r, 0, Math.PI * 2);
    tbCtx.fill();

    const rv = Math.floor(180 + rngT() * 65);
    trCtx.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
    trCtx.fillRect(x, y, r * 1.4, r * 1.4);
  }
  const terrainBump = configureTex(tbCanvas, false, 36, 36, maxAnisotropy);
  const terrainRoughness = configureTex(trCanvas, false, 36, 36, maxAnisotropy);

  // 2. Brushed steel micro-scratches
  const [sbCanvas, sbCtx] = makeCanvas(256, 256);
  const [srCanvas, srCtx] = makeCanvas(256, 256);
  const rngS = seededRand(9012);
  sbCtx.fillStyle = '#808080';
  sbCtx.fillRect(0, 0, 256, 256);
  srCtx.fillStyle = '#484848';
  srCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const y = rngS() * 256;
    const len = 40 + rngS() * 180;
    const x = rngS() * 256;
    const v = Math.floor(100 + rngS() * 60);
    sbCtx.strokeStyle = `rgba(${v},${v},${v},0.25)`;
    sbCtx.lineWidth = 1;
    sbCtx.beginPath();
    sbCtx.moveTo(x, y);
    sbCtx.lineTo(x + len, y);
    sbCtx.stroke();

    const rv = Math.floor(45 + rngS() * 65);
    srCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.3)`;
    srCtx.beginPath();
    srCtx.moveTo(x, y);
    srCtx.lineTo(x + len, y);
    srCtx.stroke();
  }
  const steelBump = configureTex(sbCanvas, false, 4, 24, maxAnisotropy);
  const steelRoughness = configureTex(srCanvas, false, 4, 24, maxAnisotropy);

  // 3. Alpine cedar timber planks
  const [wcCanvas, wcCtx] = makeCanvas(256, 256);
  const [wbCanvas, wbCtx] = makeCanvas(256, 256);
  const rngW = seededRand(7721);
  wcCtx.fillStyle = '#734a2d';
  wcCtx.fillRect(0, 0, 256, 256);
  wbCtx.fillStyle = '#888888';
  wbCtx.fillRect(0, 0, 256, 256);
  const plankH = 32;
  for (let p = 0; p < 8; p++) {
    const py = p * plankH;
    const toneShift = Math.floor((rngW() - 0.5) * 28);
    wcCtx.fillStyle = `rgb(${112 + toneShift},${72 + Math.floor(toneShift * 0.65)},${44 + Math.floor(toneShift * 0.4)})`;
    wcCtx.fillRect(0, py + 1, 256, plankH - 2);
    // Grain streaks
    for (let g = 0; g < 18; g++) {
      const gy = py + 2 + rngW() * (plankH - 4);
      wcCtx.strokeStyle = `rgba(38, 22, 12, ${0.12 + rngW() * 0.14})`;
      wcCtx.lineWidth = 1;
      wcCtx.beginPath();
      wcCtx.moveTo(0, gy);
      wcCtx.bezierCurveTo(85, gy + (rngW() - 0.5) * 3, 170, gy + (rngW() - 0.5) * 3, 256, gy);
      wcCtx.stroke();

      wbCtx.strokeStyle = `rgba(110,110,110,0.3)`;
      wbCtx.beginPath();
      wbCtx.moveTo(0, gy);
      wbCtx.lineTo(256, gy);
      wbCtx.stroke();
    }
    // Plank seam
    wcCtx.fillStyle = '#2d1a0d';
    wcCtx.fillRect(0, py, 256, 2);
    wbCtx.fillStyle = '#262626';
    wbCtx.fillRect(0, py, 256, 2);
  }
  const timberColor = configureTex(wcCanvas, true, 3, 3, maxAnisotropy);
  const timberBump = configureTex(wbCanvas, false, 3, 3, maxAnisotropy);

  // 4. Weathered poured concrete
  const [ccCanvas, ccCtx] = makeCanvas(256, 256);
  const [cbCanvas, cbCtx] = makeCanvas(256, 256);
  const rngC = seededRand(5150);
  ccCtx.fillStyle = '#9b9fa4';
  ccCtx.fillRect(0, 0, 256, 256);
  cbCtx.fillStyle = '#808080';
  cbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = rngC() * 256;
    const y = rngC() * 256;
    const s = 1 + rngC() * 4;
    const v = Math.floor(130 + rngC() * 55);
    ccCtx.fillStyle = `rgba(${v},${v},${v - 2},0.16)`;
    ccCtx.fillRect(x, y, s, s);
    const bv = Math.floor(95 + rngC() * 80);
    cbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.24)`;
    cbCtx.fillRect(x, y, s, s);
  }
  ccCtx.strokeStyle = 'rgba(70,74,78,0.28)';
  ccCtx.lineWidth = 2;
  ccCtx.strokeRect(2, 2, 252, 252);
  const concreteColor = configureTex(ccCanvas, true, 2, 2, maxAnisotropy);
  const concreteBump = configureTex(cbCanvas, false, 2, 2, maxAnisotropy);

  // 5. Station safety platform deck
  const [dkCanvas, dkCtx] = makeCanvas(256, 256);
  dkCtx.fillStyle = '#535860';
  dkCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      dkCtx.fillStyle = (x + y) % 64 === 0 ? '#5c626b' : '#4e545c';
      dkCtx.fillRect(x + 1, y + 1, 30, 30);
    }
  }
  // Subtle amber edge safety stripe
  dkCtx.fillStyle = '#e5a01d';
  dkCtx.fillRect(0, 0, 256, 14);
  dkCtx.fillStyle = '#1f252d';
  for (let x = -20; x < 280; x += 32) {
    dkCtx.beginPath();
    dkCtx.moveTo(x, 0);
    dkCtx.lineTo(x + 14, 0);
    dkCtx.lineTo(x + 4, 14);
    dkCtx.lineTo(x - 10, 14);
    dkCtx.closePath();
    dkCtx.fill();
  }
  const deckColor = configureTex(dkCanvas, true, 4, 1, maxAnisotropy);

  // 6. Soft radial glow sprite
  const [gsCanvas, gsCtx] = makeCanvas(128, 128);
  const gGrad = gsCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gGrad.addColorStop(0, 'rgba(255,250,235,1)');
  gGrad.addColorStop(0.22, 'rgba(255,220,140,0.75)');
  gGrad.addColorStop(0.55, 'rgba(255,168,68,0.18)');
  gGrad.addColorStop(1, 'rgba(255,140,40,0)');
  gsCtx.fillStyle = gGrad;
  gsCtx.fillRect(0, 0, 128, 128);
  const glowSprite = new THREE.CanvasTexture(gsCanvas);
  glowSprite.colorSpace = THREE.SRGBColorSpace;

  // 6b. Crisp pure-white radial snowflake sprite
  const [snCanvas, snCtx] = makeCanvas(64, 64);
  const sGrad = snCtx.createRadialGradient(32, 32, 0, 32, 32, 30);
  sGrad.addColorStop(0, 'rgba(255,255,255,1)');
  sGrad.addColorStop(0.35, 'rgba(240,248,255,0.92)');
  sGrad.addColorStop(0.7, 'rgba(220,235,255,0.28)');
  sGrad.addColorStop(1, 'rgba(220,235,255,0)');
  snCtx.fillStyle = sGrad;
  snCtx.fillRect(0, 0, 64, 64);
  const snowSprite = new THREE.CanvasTexture(snCanvas);
  snowSprite.colorSpace = THREE.SRGBColorSpace;

  // 7. Contact shadow disc
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const cGrad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  cGrad.addColorStop(0, 'rgba(10,14,18,0.58)');
  cGrad.addColorStop(0.55, 'rgba(10,14,18,0.22)');
  cGrad.addColorStop(1, 'rgba(10,14,18,0)');
  csCtx.fillStyle = cGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  return {
    terrainBump,
    terrainRoughness,
    steelBump,
    steelRoughness,
    timberColor,
    timberBump,
    concreteColor,
    concreteBump,
    deckColor,
    glowSprite,
    snowSprite,
    contactShadow,
    dispose: () => {
      terrainBump.dispose();
      terrainRoughness.dispose();
      steelBump.dispose();
      steelRoughness.dispose();
      timberColor.dispose();
      timberBump.dispose();
      concreteColor.dispose();
      concreteBump.dispose();
      deckColor.dispose();
      glowSprite.dispose();
      snowSprite.dispose();
      contactShadow.dispose();
    },
  };
}
