import type * as THREEType from 'three';
import {
  ANALYSIS_ROWS,
  BH,
  RECIPES,
  SHEET_URL,
  clamp,
  hexWithAlpha,
  mixHex,
} from './woofleData';

export interface PackState {
  x: number;
  y: number;
  h: number;
  rz: number;
  ry: number;
  rx: number;
  z: number;
  op: number;
  sx: number;
  sy: number;
  shadow: number;
}

interface RecipeTextures {
  front: THREEType.CanvasTexture;
  back: THREEType.CanvasTexture;
}

interface PackUnit {
  group: THREEType.Group;
  frontMesh: THREEType.Mesh;
  backMesh: THREEType.Mesh;
  frontMat: THREEType.MeshPhysicalMaterial;
  backMat: THREEType.MeshPhysicalMaterial;
  shadowMesh: THREEType.Mesh;
  shadowMat: THREEType.MeshBasicMaterial;
  recipeIdx: number;
  slotOffset: number;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createShadowCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 2, 0, 0);
  const g = ctx.createRadialGradient(64, 88, 4, 64, 88, 40);
  g.addColorStop(0, 'rgba(30, 18, 40, 0.55)');
  g.addColorStop(1, 'rgba(30, 18, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function buildPackGeometries(THREE: typeof THREEType) {
  const frontGeo = new THREE.PlaneGeometry(1, BH, 30, 64);
  const backGeo = new THREE.PlaneGeometry(1, BH, 30, 64);

  const fPos = frontGeo.attributes.position;
  const fUv = frontGeo.attributes.uv;
  const bPos = backGeo.attributes.position;
  const bUv = backGeo.attributes.uv;

  const crTop = 0.07;
  const crBot = 0;

  for (let i = 0; i < fPos.count; i++) {
    const u = fUv.getX(i);
    const v = fUv.getY(i);
    const ex = Math.abs(2 * u - 1);
    const top = 1 - v;
    const bottom = v;

    let z: number;
    if (top < crTop || bottom < crBot) {
      z = 0.006 + 0.006 * Math.abs(Math.sin(u * Math.PI * 34));
    } else {
      const ev = Math.min(top - crTop, bottom - crBot);
      const across = Math.pow(Math.max(0, 1 - Math.pow(ex, 2.6)), 0.62);
      const along = Math.pow(clamp(ev / 0.11, 0, 1), 0.7);
      z = 0.012 + 0.1 * across * along + 0.004 * Math.sin(23 * u + 31 * v) * across;
    }

    fPos.setZ(i, z);
    bPos.setZ(i, -z);
    bUv.setX(i, 1 - u);
  }

  fPos.needsUpdate = true;
  bPos.needsUpdate = true;
  bUv.needsUpdate = true;

  const bIdx = backGeo.index!;
  const arr = bIdx.array as Uint16Array | Uint32Array;
  for (let k = 0; k < arr.length; k += 3) {
    const tmp = arr[k + 1];
    arr[k + 1] = arr[k + 2];
    arr[k + 2] = tmp;
  }
  bIdx.needsUpdate = true;

  frontGeo.computeVertexNormals();
  backGeo.computeVertexNormals();

  return { frontGeo, backGeo };
}

function loadSheetImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

export class PackStage {
  private THREE!: typeof THREEType;
  private renderer!: THREEType.WebGLRenderer;
  private scene!: THREEType.Scene;
  private camera!: THREEType.PerspectiveCamera;
  private envRT: THREEType.WebGLRenderTarget | null = null;
  private frontGeo!: THREEType.BufferGeometry;
  private backGeo!: THREEType.BufferGeometry;
  private shadowGeo!: THREEType.BufferGeometry;
  private shadowTex!: THREEType.CanvasTexture;
  private recipeTextures: RecipeTextures[] = [];
  private pool: PackUnit[] = [];
  private traveller!: PackUnit;
  private raycaster!: THREEType.Raycaster;
  private pointerVec!: THREEType.Vector2;
  private vw = 1440;
  private vh = 900;
  private ready = false;
  private disposed = false;

  async init(canvas: HTMLCanvasElement): Promise<void> {
    const threeSpec = 'three';
    const roomEnvSpec = 'three/addons/environments/RoomEnvironment.js';
    const [THREE, roomEnvMod] = (await Promise.all([
      import(/* @vite-ignore */ threeSpec),
      import(/* @vite-ignore */ roomEnvSpec),
    ])) as [typeof THREEType, { RoomEnvironment: new () => THREEType.Scene }];

    if (this.disposed) return;

    this.THREE = THREE;
    const { RoomEnvironment } = roomEnvMod;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
    keyLight.position.set(-0.6, 0.9, 1.4);
    this.scene.add(keyLight);

    this.camera = new THREE.PerspectiveCamera(35, 1, 10, 8000);
    this.raycaster = new THREE.Raycaster();
    this.pointerVec = new THREE.Vector2();

    const { frontGeo, backGeo } = buildPackGeometries(THREE);
    this.frontGeo = frontGeo;
    this.backGeo = backGeo;
    this.shadowGeo = new THREE.PlaneGeometry(1.25, 1.04 * BH);

    this.shadowTex = new THREE.CanvasTexture(createShadowCanvas());
    this.shadowTex.colorSpace = THREE.SRGBColorSpace;

    // Wait for all four self-hosted font faces and sheet image before drawing pack backs
    const [, img] = await Promise.all([
      Promise.all([
        document.fonts.load('400 16px "Archivo Black"'),
        document.fonts.load('400 16px "DM Mono"'),
        document.fonts.load('500 16px "DM Mono"'),
        document.fonts.load('700 16px "Inter"'),
      ]).then(() => document.fonts.ready),
      loadSheetImage(SHEET_URL),
    ]);

    if (this.disposed) return;

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 8);
    const sc = img.naturalWidth / 2688;
    const W = Math.round((486 + 8) * 1.5 * 0.75);
    const H = Math.round(W * BH);

    for (const r of RECIPES) {
      const sx = (r.box[0] - 4) * sc;
      const sy = (r.box[1] - 4) * sc;
      const sw = (r.box[2] + 8) * sc;
      const sh = (r.box[3] + 8) * sc;

      // Front canvas
      const fc = document.createElement('canvas');
      fc.width = W;
      fc.height = H;
      const fctx = fc.getContext('2d')!;
      fctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
      const frontTex = new THREE.CanvasTexture(fc);
      frontTex.colorSpace = THREE.SRGBColorSpace;
      frontTex.anisotropy = maxAniso;

      // Back canvas
      const bc = document.createElement('canvas');
      bc.width = W;
      bc.height = H;
      const bctx = bc.getContext('2d')!;

      // 1. Mirrored crop for silhouette & shading
      bctx.save();
      bctx.translate(W, 0);
      bctx.scale(-1, 1);
      bctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
      bctx.restore();

      // 2. source-atop recipe color fill
      bctx.globalCompositeOperation = 'source-atop';
      const topH = H * 0.075;
      const botY = H * 0.925;
      bctx.fillStyle = hexWithAlpha(r.color, 0.35);
      bctx.fillRect(0, 0, W, topH);
      bctx.fillRect(0, botY, W, H - botY);
      bctx.fillStyle = hexWithAlpha(r.color, 0.9);
      bctx.fillRect(0, topH, W, botY - topH);

      // 3. Horizontal sheen gradient
      const sheen = bctx.createLinearGradient(0, 0, W, 0);
      sheen.addColorStop(0, 'rgba(0,0,0,0.10)');
      sheen.addColorStop(0.28, 'rgba(255,255,255,0.14)');
      sheen.addColorStop(0.5, 'rgba(0,0,0,0)');
      sheen.addColorStop(0.8, 'rgba(0,0,0,0.04)');
      sheen.addColorStop(1, 'rgba(0,0,0,0.14)');
      bctx.fillStyle = sheen;
      bctx.fillRect(0, 0, W, H);

      // 4. Text and panels
      bctx.globalCompositeOperation = 'source-over';
      const ink = mixHex(r.color, '#1d1a22', 0.78);

      bctx.fillStyle = ink;
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      bctx.font = `400 ${0.085 * W}px "Archivo Black", sans-serif`;
      bctx.fillText('WOOFLE', W * 0.5, H * 0.15);

      bctx.font = `500 ${0.042 * W}px "DM Mono", monospace`;
      bctx.fillText(`${r.name.toUpperCase()} · 150 G`, W * 0.5, H * 0.185);

      // Info panel
      const px = 0.15 * W;
      const py = 0.215 * H;
      const pw = 0.7 * W;
      const ph = 0.36 * H;
      bctx.save();
      bctx.fillStyle = 'rgba(255,255,255,0.92)';
      roundRectPath(bctx, px, py, pw, ph, 0.03 * W);
      bctx.fill();
      bctx.restore();

      const padX = 0.055 * W;
      bctx.fillStyle = '#1d1a22';
      bctx.textAlign = 'left';
      bctx.textBaseline = 'alphabetic';
      bctx.font = `400 ${0.058 * W}px "Archivo Black", sans-serif`;
      bctx.fillText('ANALYSIS', px + padX, py + 0.056 * H);

      bctx.font = `400 ${0.032 * W}px "DM Mono", monospace`;
      bctx.fillStyle = 'rgba(29,26,34,0.72)';
      bctx.fillText('Per 100 g of treats', px + padX, py + 0.085 * H);

      bctx.fillStyle = '#1d1a22';
      bctx.fillRect(px + padX, py + 0.098 * H, pw - padX * 2, 2);

      let rowY = py + 0.133 * H;
      const rowStep = 0.034 * H;
      for (const [label, value, bold] of ANALYSIS_ROWS) {
        bctx.fillStyle = '#1d1a22';
        bctx.font = `${bold ? 500 : 400} ${0.033 * W}px "DM Mono", monospace`;
        bctx.textAlign = 'left';
        bctx.fillText(label, px + padX, rowY);
        bctx.textAlign = 'right';
        bctx.fillText(value, px + pw - padX, rowY);
        bctx.fillStyle = 'rgba(29,26,34,0.16)';
        bctx.fillRect(px + padX, rowY + 0.009 * H, pw - padX * 2, 1);
        rowY += rowStep;
      }

      // Ingredients
      bctx.fillStyle = ink;
      bctx.textAlign = 'center';
      bctx.textBaseline = 'alphabetic';
      bctx.font = `500 ${0.036 * W}px "DM Mono", monospace`;
      bctx.fillText('INGREDIENTS', W * 0.5, H * 0.62);

      bctx.font = `400 ${0.034 * W}px "DM Mono", monospace`;
      const ingLines = wrapText(bctx, r.ingredients, W * 0.7);
      const lineGap = 0.034 * W + 0.022 * H;
      ingLines.forEach((ln, idx) => {
        bctx.fillText(ln, W * 0.5, H * 0.652 + idx * lineGap);
      });

      // Barcode card
      const bcW = 0.48 * W;
      const bcH = 0.095 * H;
      const bcX = (W - bcW) * 0.5;
      const bcY = H * 0.735;
      bctx.save();
      bctx.fillStyle = 'rgba(255,255,255,0.92)';
      roundRectPath(bctx, bcX, bcY, bcW, bcH, 0.02 * W);
      bctx.fill();
      bctx.restore();

      // Seeded random bars
      let seed = (r.index + 1) * 7919;
      const nextRand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      bctx.fillStyle = '#1d1a22';
      const barsLeft = bcX + 0.04 * W;
      const barsRight = bcX + bcW - 0.04 * W;
      const barsTop = bcY + 0.012 * H;
      const barsH = bcH * 0.58;
      let bx = barsLeft;
      while (bx < barsRight - 2) {
        const bw = Math.max(1.5, Math.floor(nextRand() * 4 + 1) * (W / 400));
        if (bx + bw <= barsRight) {
          bctx.fillRect(bx, barsTop, bw, barsH);
        }
        bx += bw + Math.max(1.5, Math.floor(nextRand() * 3 + 1) * (W / 400));
      }

      bctx.textAlign = 'center';
      bctx.font = `400 ${0.024 * W}px "DM Mono", monospace`;
      bctx.fillText(r.barcode, W * 0.5, bcY + bcH - 0.012 * H);

      // Footer
      bctx.fillStyle = ink;
      bctx.font = `500 ${0.036 * W}px "DM Mono", monospace`;
      bctx.fillText('BAKED SLOW', W * 0.5, H * 0.885);

      const backTex = new THREE.CanvasTexture(bc);
      backTex.colorSpace = THREE.SRGBColorSpace;
      backTex.anisotropy = maxAniso;

      this.recipeTextures.push({ front: frontTex, back: backTex });
    }

    for (let i = 0; i < 11; i++) {
      this.pool.push(this.createPackUnit(1));
    }
    this.traveller = this.createPackUnit(1);

    this.resize(window.innerWidth, window.innerHeight);
    this.ready = true;
    document.documentElement.classList.add('gl');
  }

  private createPackUnit(recipeIdx: number): PackUnit {
    const THREE = this.THREE;
    const tex = this.recipeTextures[recipeIdx];
    const frontMat = new THREE.MeshPhysicalMaterial({
      map: tex.front,
      transparent: true,
      alphaTest: 0.5,
      roughness: 0.45,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.42,
    });
    const backMat = new THREE.MeshPhysicalMaterial({
      map: tex.back,
      transparent: true,
      alphaTest: 0.5,
      roughness: 0.45,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.42,
    });
    const frontMesh = new THREE.Mesh(this.frontGeo, frontMat);
    const backMesh = new THREE.Mesh(this.backGeo, backMat);
    const group = new THREE.Group();
    group.rotation.order = 'ZYX';
    group.add(frontMesh, backMesh);
    group.visible = false;
    this.scene.add(group);

    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(this.shadowGeo, shadowMat);
    shadowMesh.renderOrder = -1;
    shadowMesh.visible = false;
    this.scene.add(shadowMesh);

    return {
      group,
      frontMesh,
      backMesh,
      frontMat,
      backMat,
      shadowMesh,
      shadowMat,
      recipeIdx,
      slotOffset: 0,
    };
  }

  private setUnitRecipe(unit: PackUnit, recipeIdx: number) {
    if (unit.recipeIdx === recipeIdx) return;
    unit.recipeIdx = recipeIdx;
    const tex = this.recipeTextures[recipeIdx];
    unit.frontMat.map = tex.front;
    unit.backMat.map = tex.back;
    unit.frontMat.needsUpdate = true;
    unit.backMat.needsUpdate = true;
  }

  private placeUnit(unit: PackUnit, s: PackState) {
    if (s.op <= 0.01) {
      unit.group.visible = false;
      unit.shadowMesh.visible = false;
      return;
    }

    unit.group.visible = true;
    const baseScale = s.h / BH;
    unit.group.position.set(s.x - this.vw / 2, this.vh / 2 - s.y, s.z);
    unit.group.scale.set(baseScale * s.sx, baseScale * s.sy, baseScale);

    const deg = Math.PI / 180;
    unit.group.rotation.set(s.rx * deg, s.ry * deg, -s.rz * deg);

    unit.frontMat.opacity = s.op;
    unit.backMat.opacity = s.op;

    const shOp = 0.5 * s.op * s.shadow;
    if (shOp <= 0.01) {
      unit.shadowMesh.visible = false;
    } else {
      unit.shadowMesh.visible = true;
      unit.shadowMesh.position.set(
        s.x - this.vw / 2,
        this.vh / 2 - s.y - 0.32 * s.h,
        s.z - 0.32 * s.h,
      );
      unit.shadowMesh.rotation.set(0, 0, -s.rz * deg);
      const ryWidth = Math.max(0.3, Math.abs(Math.cos(s.ry * deg)));
      unit.shadowMesh.scale.set(baseScale * ryWidth * s.sx, baseScale * s.sy, 1);
      unit.shadowMat.opacity = shOp;
    }
  }

  resize(vw: number, vh: number) {
    this.vw = vw;
    this.vh = vh;
    if (!this.renderer || !this.camera) return;

    const canvas = this.renderer.domElement;
    canvas.style.height = `${vh}px`;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, vw < 820 ? 1.75 : 2));
    this.renderer.setSize(vw, vh, false);

    const D = clamp(1500 * Math.min(vw / 1440, vh / 900), 1000, 2200);
    const fov = (2 * Math.atan(vh / 2 / D) * 180) / Math.PI;
    this.camera.fov = fov;
    this.camera.aspect = vw / Math.max(1, vh);
    this.camera.near = 10;
    this.camera.far = 4 * D;
    this.camera.position.set(0, 0, D);
    this.camera.updateProjectionMatrix();
  }

  isReady(): boolean {
    return this.ready;
  }

  updateAndRender(
    poolStates: Array<{
      poolIdx: number;
      recipeIdx: number;
      slotOffset: number;
      state: PackState;
    }>,
    travellerRecipeIdx: number,
    travellerSlotOffset: number,
    travellerState: PackState,
  ) {
    if (!this.ready) return;

    const used = new Set<number>();
    for (const item of poolStates) {
      used.add(item.poolIdx);
      const unit = this.pool[item.poolIdx];
      unit.slotOffset = item.slotOffset;
      this.setUnitRecipe(unit, item.recipeIdx);
      this.placeUnit(unit, item.state);
    }

    for (let i = 0; i < this.pool.length; i++) {
      if (!used.has(i)) {
        this.pool[i].group.visible = false;
        this.pool[i].shadowMesh.visible = false;
      }
    }

    this.traveller.slotOffset = travellerSlotOffset;
    this.setUnitRecipe(this.traveller, travellerRecipeIdx);
    this.placeUnit(this.traveller, travellerState);

    this.renderer.render(this.scene, this.camera);
  }

  hitTestArc(clientX: number, clientY: number): number | null {
    if (!this.ready) return null;
    this.pointerVec.x = (clientX / this.vw) * 2 - 1;
    this.pointerVec.y = -(clientY / this.vh) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerVec, this.camera);

    const targets: THREEType.Object3D[] = [];
    const ownerMap = new Map<THREEType.Object3D, PackUnit>();

    for (const unit of [...this.pool, this.traveller]) {
      if (unit.group.visible) {
        targets.push(unit.frontMesh, unit.backMesh);
        ownerMap.set(unit.frontMesh, unit);
        ownerMap.set(unit.backMesh, unit);
      }
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;
    const hitUnit = ownerMap.get(hits[0].object);
    return hitUnit ? hitUnit.slotOffset : null;
  }

  dispose() {
    this.disposed = true;
    document.documentElement.classList.remove('gl');
    if (!this.renderer) return;

    this.frontGeo?.dispose();
    this.backGeo?.dispose();
    this.shadowGeo?.dispose();
    this.shadowTex?.dispose();
    this.envRT?.dispose();

    for (const rt of this.recipeTextures) {
      rt.front.dispose();
      rt.back.dispose();
    }
    for (const u of [...this.pool, this.traveller]) {
      if (!u) continue;
      u.frontMat.dispose();
      u.backMat.dispose();
      u.shadowMat.dispose();
    }
    this.renderer.dispose();
  }
}
