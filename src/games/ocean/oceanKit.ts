// Small three.js building blocks shared by the moving things and the straws.

import * as THREE from "three";

export const UP = new THREE.Vector3(0, 1, 0);

type Vec3 = readonly [number, number, number];

/** Keeps track of every geometry and material so dispose() can free them all. */
export function createKit() {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const geometry = <T extends THREE.BufferGeometry>(made: T): T => {
    geometries.add(made);
    return made;
  };
  const material = <T extends THREE.Material>(made: T): T => {
    materials.add(made);
    return made;
  };
  const sphere = geometry(new THREE.SphereGeometry(1, 14, 10));
  const box = geometry(new THREE.BoxGeometry(1, 1, 1));
  const cylinder = geometry(new THREE.CylinderGeometry(1, 1, 1, 14));
  return {
    geometry,
    material,
    sphere,
    box,
    cylinder,
    /** A chunky cartoon surface. A little self-light keeps colours bright in shade. */
    paint(color: number, glow = 0.12): THREE.MeshLambertMaterial {
      return material(
        new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow, flatShading: true }),
      );
    },
    /** An unlit, see-through surface for foam, light and sparkles. */
    light(color: number, opacity = 1, additive = false): THREE.MeshBasicMaterial {
      return material(
        new THREE.MeshBasicMaterial({
          color,
          opacity,
          transparent: opacity < 1 || additive,
          depthWrite: opacity >= 1 && !additive,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
          side: THREE.DoubleSide,
        }),
      );
    },
    dispose(): void {
      for (const made of geometries) made.dispose();
      for (const made of materials) made.dispose();
      geometries.clear();
      materials.clear();
    },
  };
}

export type Kit = ReturnType<typeof createKit>;

export function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Vec3 = [0, 0, 0],
  scale: Vec3 = [1, 1, 1],
  rotation: Vec3 = [0, 0, 0],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.rotation.set(...rotation);
  parent.add(mesh);
  return mesh;
}

export function named(name: string, parent?: THREE.Object3D): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  parent?.add(group);
  return group;
}

/** Stretches a mesh of height 1 along y so it runs from one point to another. */
export function spanBetween(object: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
  const along = to.clone().sub(from);
  const length = Math.max(along.length(), 1e-4);
  object.position.copy(from).addScaledVector(along, 0.5);
  object.quaternion.setFromUnitVectors(UP, along.normalize());
  object.scale.set(radius, length, radius);
}
