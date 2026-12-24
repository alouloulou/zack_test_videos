import { BoxGeometry, Group, Mesh, MeshPhysicalMaterial, PlaneGeometry } from 'three';

export interface FacadeOptions { width: number; height: number; floors: number; bays: number; wallColor?: string; frameColor?: string; glassColor?: string; }

/** Modular modern facade with recessed windows, mullions, floor slabs and a plinth. */
export function createModernFacade(options: FacadeOptions): Group {
  const { width, height, floors, bays } = options;
  if (floors < 1 || bays < 1) throw new Error('Facade requires at least one floor and bay.');
  const root = new Group(); root.name = 'ProceduralModernFacade';
  const wall = new MeshPhysicalMaterial({ color: options.wallColor ?? '#b7b7b0', roughness: 0.88 });
  const frame = new MeshPhysicalMaterial({ color: options.frameColor ?? '#343c42', metalness: 0.62, roughness: 0.32 });
  const glass = new MeshPhysicalMaterial({ color: options.glassColor ?? '#7896a4', roughness: 0.12, metalness: 0.18, transmission: 0.18, transparent: true, opacity: 0.92 });
  const slab = new Mesh(new BoxGeometry(width, height, 0.28), wall); slab.position.set(0, height / 2, -0.14); slab.castShadow = true; slab.receiveShadow = true; root.add(slab);
  const bayW = width / bays, floorH = height / floors;
  for (let row = 0; row < floors; row++) for (let col = 0; col < bays; col++) {
    const winW = bayW * 0.72, winH = floorH * 0.62;
    const x = -width / 2 + bayW * (col + 0.5), y = floorH * (row + 0.5);
    const pane = new Mesh(new PlaneGeometry(winW, winH), glass); pane.position.set(x, y, 0.018); root.add(pane);
    const mullionV = new Mesh(new BoxGeometry(0.018, winH + 0.035, 0.045), frame); mullionV.position.set(x, y, 0.03); root.add(mullionV);
    const mullionH = new Mesh(new BoxGeometry(winW + 0.035, 0.018, 0.045), frame); mullionH.position.set(x, y, 0.03); root.add(mullionH);
    const sill = new Mesh(new BoxGeometry(winW + 0.12, 0.035, 0.11), frame); sill.position.set(x, y - winH / 2 - 0.045, 0.04); root.add(sill);
  }
  for (let row = 0; row <= floors; row++) {
    const band = new Mesh(new BoxGeometry(width + 0.1, 0.08, 0.38), frame);
    band.position.set(0, row * floorH, 0.015); band.receiveShadow = true; root.add(band);
  }
  const base = new Mesh(new BoxGeometry(width + 0.24, 0.3, 0.55), frame); base.position.set(0, 0.15, 0.08); root.add(base);
  return root;
}
