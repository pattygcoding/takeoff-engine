import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Edges, Line, OrbitControls } from '@react-three/drei';
import type { ComponentRef } from 'react';
import {
  DEFAULT_CAMERA_POSITION,
  DEFAULT_CAMERA_TARGET,
  type TrenchCutawayLayout,
} from './trenchVisualizerGeometry';

interface TrenchSceneProps {
  layout: TrenchCutawayLayout;
  exploded: boolean;
  reducedMotion: boolean;
  resetToken: number;
}

const LEADER_OFFSET = 0.42;
const TICK_HALF = 0.1;

/**
 * Memoized CAD dimension leader lines rendered in world space along three distinct
 * cutaway edges (width across the top front, depth down the right front face, and
 * run length along the bottom right). Numeric labels live in the pinned CAD HUD
 * so they never pile on top of each other when orbiting or on narrow viewports.
 */
function CadDimensionLeaders({ layout }: Readonly<{ layout: TrenchCutawayLayout }>) {
  const { anchors } = layout;
  const frontZ = anchors.sliceHalfLength;
  const backZ = -anchors.sliceHalfLength;
  const depthX = anchors.earthHalfWidth + LEADER_OFFSET;
  const widthY = anchors.topY + LEADER_OFFSET;
  const runY = anchors.earthBottomY - 0.14;
  const runX = anchors.earthHalfWidth + 0.34;

  const segments = useMemo(() => {
    const widthLine: [number, number, number][] = [
      [-anchors.cavityHalfWidth, widthY, frontZ],
      [anchors.cavityHalfWidth, widthY, frontZ],
    ];
    const widthLeftExt: [number, number, number][] = [
      [-anchors.cavityHalfWidth, anchors.topY + 0.06, frontZ],
      [-anchors.cavityHalfWidth, widthY + TICK_HALF, frontZ],
    ];
    const widthRightExt: [number, number, number][] = [
      [anchors.cavityHalfWidth, anchors.topY + 0.06, frontZ],
      [anchors.cavityHalfWidth, widthY + TICK_HALF, frontZ],
    ];

    const depthLine: [number, number, number][] = [
      [depthX, anchors.trenchFloorY, frontZ],
      [depthX, anchors.topY, frontZ],
    ];
    const depthTopExt: [number, number, number][] = [
      [anchors.earthHalfWidth + 0.06, anchors.topY, frontZ],
      [depthX + TICK_HALF, anchors.topY, frontZ],
    ];
    const depthBottomExt: [number, number, number][] = [
      [anchors.earthHalfWidth + 0.06, anchors.trenchFloorY, frontZ],
      [depthX + TICK_HALF, anchors.trenchFloorY, frontZ],
    ];

    const runLine: [number, number, number][] = [
      [runX, runY, backZ],
      [runX, runY, frontZ],
    ];
    const runFrontExt: [number, number, number][] = [
      [anchors.earthHalfWidth + 0.06, runY, frontZ],
      [runX + TICK_HALF, runY, frontZ],
    ];
    const runBackExt: [number, number, number][] = [
      [anchors.earthHalfWidth + 0.06, runY, backZ],
      [runX + TICK_HALF, runY, backZ],
    ];

    return {
      widthLine,
      widthLeftExt,
      widthRightExt,
      depthLine,
      depthTopExt,
      depthBottomExt,
      runLine,
      runFrontExt,
      runBackExt,
    };
  }, [
    anchors.cavityHalfWidth,
    anchors.earthHalfWidth,
    anchors.topY,
    anchors.trenchFloorY,
    backZ,
    depthX,
    frontZ,
    runX,
    runY,
    widthY,
  ]);

  return (
    <group>
      <Line points={segments.widthLine} color="#60A5FA" lineWidth={1.25} />
      <Line points={segments.widthLeftExt} color="#3B82F6" lineWidth={1} />
      <Line points={segments.widthRightExt} color="#3B82F6" lineWidth={1} />

      <Line points={segments.depthLine} color="#60A5FA" lineWidth={1.25} />
      <Line points={segments.depthTopExt} color="#3B82F6" lineWidth={1} />
      <Line points={segments.depthBottomExt} color="#3B82F6" lineWidth={1} />

      <Line points={segments.runLine} color="#94A3B8" lineWidth={1.1} />
      <Line points={segments.runFrontExt} color="#64748B" lineWidth={1} />
      <Line points={segments.runBackExt} color="#64748B" lineWidth={1} />
    </group>
  );
}

function useTrenchSceneAssets() {
  const geometries = useMemo(() => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitPipe = new THREE.CylinderGeometry(1, 1, 1, 32, 1, false);
    unitPipe.rotateX(Math.PI / 2);
    const unitPipeBore = new THREE.CylinderGeometry(0.84, 0.84, 1.004, 28, 1, false);
    unitPipeBore.rotateX(Math.PI / 2);
    return { unitBox, unitPipe, unitPipeBore };
  }, []);

  const materials = useMemo(() => {
    const earth = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.94,
      metalness: 0.04,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const bedding = new THREE.MeshStandardMaterial({
      color: '#8D7B61',
      roughness: 0.95,
      metalness: 0.02,
    });
    const pipe = new THREE.MeshStandardMaterial({
      color: '#DCE4EE',
      roughness: 0.62,
      metalness: 0.08,
    });
    const pipeBore = new THREE.MeshStandardMaterial({
      color: '#0D1320',
      roughness: 0.92,
      metalness: 0.02,
    });
    const backfill = new THREE.MeshStandardMaterial({
      color: '#4B5B72',
      roughness: 0.92,
      metalness: 0.03,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    return { earth, bedding, pipe, pipeBore, backfill };
  }, []);

  useEffect(() => {
    return () => {
      geometries.unitBox.dispose();
      geometries.unitPipe.dispose();
      geometries.unitPipeBore.dispose();
      materials.earth.dispose();
      materials.bedding.dispose();
      materials.pipe.dispose();
      materials.pipeBore.dispose();
      materials.backfill.dispose();
    };
  }, [geometries, materials]);

  return { geometries, materials };
}

/**
 * Core 3D CAD cutaway scene.
 * Unit geometries & matte materials are allocated once per mount and disposed on unmount;
 * typing in calculator inputs only mutates mesh positions/scales at 60fps with zero GC churn.
 */
export default function TrenchVisualizerScene({
  layout,
  exploded,
  reducedMotion,
  resetToken,
}: Readonly<TrenchSceneProps>) {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const beddingGroupRef = useRef<THREE.Group>(null);
  const pipeGroupRef = useRef<THREE.Group>(null);
  const backfillGroupRef = useRef<THREE.Group>(null);

  const explodeProgressRef = useRef(exploded ? 1 : 0);
  const lastResetTokenRef = useRef(resetToken);
  const { geometries, materials } = useTrenchSceneAssets();

  useEffect(() => {
    if (resetToken === lastResetTokenRef.current) return;
    lastResetTokenRef.current = resetToken;
    camera.position.set(...DEFAULT_CAMERA_POSITION);
    const controls = controlsRef.current;
    if (controls) {
      controls.target.set(...DEFAULT_CAMERA_TARGET);
      controls.update();
    } else {
      camera.lookAt(...DEFAULT_CAMERA_TARGET);
    }
  }, [camera, resetToken]);

  useFrame((_, delta) => {
    const target = exploded ? 1 : 0;
    if (reducedMotion) {
      explodeProgressRef.current = target;
    } else {
      const diff = target - explodeProgressRef.current;
      if (Math.abs(diff) < 0.001) {
        explodeProgressRef.current = target;
      } else {
        const step = 1 - Math.exp(-9 * Math.min(delta, 0.05));
        explodeProgressRef.current += diff * step;
      }
    }

    const p = explodeProgressRef.current;
    const eased = p * (2 - p);

    if (beddingGroupRef.current) {
      beddingGroupRef.current.position.set(
        layout.bedding.position[0],
        layout.bedding.position[1] + layout.explodeOffsets.beddingY * eased,
        layout.bedding.position[2],
      );
    }
    if (pipeGroupRef.current) {
      pipeGroupRef.current.position.set(
        layout.pipe.position[0],
        layout.pipe.position[1] + layout.explodeOffsets.pipeY * eased,
        layout.pipe.position[2],
      );
    }
    if (backfillGroupRef.current) {
      backfillGroupRef.current.position.set(
        layout.backfill.position[0],
        layout.backfill.position[1] + layout.explodeOffsets.backfillY * eased,
        layout.backfill.position[2],
      );
    }
  });

  const gridY = layout.anchors.earthBottomY - 0.02;

  return (
    <>
      <color attach="background" args={['#0B0F19']} />
      <ambientLight intensity={0.65} color="#DBE4F0" />
      <directionalLight position={[8, 12, 7]} intensity={1.15} color="#F8FAFC" />
      <directionalLight position={[-7, 5, -6]} intensity={0.42} color="#93C5FD" />
      <gridHelper args={[14, 28, '#2563EB', '#1B2538']} position={[0, gridY, 0]} />

      <group name="earth-cutaway">
        <mesh
          geometry={geometries.unitBox}
          material={materials.earth}
          position={layout.earthFloor.position}
          scale={layout.earthFloor.scale}
          renderOrder={1}
        >
          <Edges threshold={15} color="#2563EB" />
        </mesh>
        <mesh
          geometry={geometries.unitBox}
          material={materials.earth}
          position={layout.earthLeftWall.position}
          scale={layout.earthLeftWall.scale}
          renderOrder={1}
        >
          <Edges threshold={15} color="#2563EB" />
        </mesh>
        <mesh
          geometry={geometries.unitBox}
          material={materials.earth}
          position={layout.earthRightWall.position}
          scale={layout.earthRightWall.scale}
          renderOrder={1}
        >
          <Edges threshold={15} color="#2563EB" />
        </mesh>
      </group>

      <group
        ref={beddingGroupRef}
        name="pipe-bedding"
        position={layout.bedding.position}
        visible={layout.bedding.visible}
      >
        <mesh
          geometry={geometries.unitBox}
          material={materials.bedding}
          scale={layout.bedding.scale}
          renderOrder={2}
        >
          <Edges threshold={15} color="#C7B89E" />
        </mesh>
      </group>

      <group
        ref={pipeGroupRef}
        name="pvc-pipe"
        position={layout.pipe.position}
        visible={layout.pipe.visible}
      >
        <mesh
          geometry={geometries.unitPipe}
          material={materials.pipe}
          scale={[layout.pipe.radius, layout.pipe.radius, layout.pipe.length]}
          renderOrder={3}
        >
          <Edges threshold={25} color="#2563EB" />
        </mesh>
        <mesh
          geometry={geometries.unitPipeBore}
          material={materials.pipeBore}
          scale={[layout.pipe.radius, layout.pipe.radius, layout.pipe.length]}
          renderOrder={4}
        />
      </group>

      <group
        ref={backfillGroupRef}
        name="net-backfill"
        position={layout.backfill.position}
        visible={layout.backfill.visible}
      >
        <mesh
          geometry={geometries.unitBox}
          material={materials.backfill}
          scale={layout.backfill.scale}
          renderOrder={5}
        >
          <Edges threshold={15} color="#94A3B8" />
        </mesh>
      </group>

      <CadDimensionLeaders layout={layout} />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={DEFAULT_CAMERA_TARGET}
        enablePan={false}
        enableDamping={!reducedMotion}
        dampingFactor={0.08}
        minDistance={5.8}
        maxDistance={18}
        minPolarAngle={0.28}
        maxPolarAngle={Math.PI / 2 - 0.08}
      />
    </>
  );
}
