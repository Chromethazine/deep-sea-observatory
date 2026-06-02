import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SpeciesId, CameraMode, SimulationParams } from '../types';

interface AquariumCanvasProps {
  counts: Record<SpeciesId, number>;
  cameraMode: CameraMode;
  params: SimulationParams;
  selectedSpecies: SpeciesId;
  selectionTrigger: number;
  onSelectSpecies: (id: SpeciesId) => void;
  onCameraModeChange?: (mode: CameraMode) => void;
}

// 3D Ocean Bounds
const BOUNDS = {
  width: 100,
  height: 50,
  depth: 100,
};

// Interface for simulated entities
interface SimEntity {
  group: THREE.Group;
  type: SpeciesId;
  velocity: THREE.Vector3;
  targetY: number;
  swimSpeed: number;
  swimCycle: number;
  // Parts for sub-animation
  bodySegments: THREE.Mesh[];
  leftWing?: THREE.Group;
  rightWing?: THREE.Group;
  flippers?: THREE.Mesh[];
  tentacles?: THREE.Group[];
  bell?: THREE.Mesh;
  id: string;
}

interface FoodParticle {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  targetY: number;
  id: string;
}

export default function AquariumCanvas({
  counts,
  cameraMode,
  params,
  selectedSpecies,
  selectionTrigger,
  onSelectSpecies,
  onCameraModeChange,
}: AquariumCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Keep live references to parameters for the animation thread
  const paramsRef = useRef(params);
  const countsRef = useRef(counts);
  const cameraModeRef = useRef(cameraMode);
  const selectedSpeciesRef = useRef(selectedSpecies);
  const onCameraModeChangeRef = useRef(onCameraModeChange);
  const trackedEntityIdRef = useRef<string | null>(null);

  useEffect(() => { paramsRef.current = params; }, [params]);
  useEffect(() => { countsRef.current = counts; }, [counts]);
  useEffect(() => { cameraModeRef.current = cameraMode; }, [cameraMode]);
  useEffect(() => { selectedSpeciesRef.current = selectedSpecies; }, [selectedSpecies]);
  useEffect(() => { onCameraModeChangeRef.current = onCameraModeChange; }, [onCameraModeChange]);

  useEffect(() => {
    trackedEntityIdRef.current = null;
  }, [selectionTrigger, cameraMode]);

  // Click handler to drop food (now fully integrated inside the canvas pointer handlers)
  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {};

  useEffect(() => {
    if (!mountRef.current || !canvasRef.current) return;

    const container = mountRef.current;
    const canvas = canvasRef.current;

    // --- SETUP THREE.JS ---
    const scene = new THREE.Scene();
    
    // Gradient fog simulating deep ocean
    const initialFogColor = getFogColor(paramsRef.current.lightingTime);
    scene.background = new THREE.Color(initialFogColor);
    scene.fog = new THREE.FogExp2(initialFogColor, 0.015);

    // Camera
    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / container.clientHeight,
      0.1,
      1000
    );
    camera.position.set(0, 15, 60);

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
    });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.02; // Don't go below sand bed
    controls.minDistance = 5;
    controls.maxDistance = 150;

    // --- LIGHTS ---
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xd9f2ff, 1.2);
    sunLight.position.set(20, 100, 20);
    scene.add(sunLight);

    // Spotlights to simulate gorgeous bioluminescent light cones / caustics
    const causticSpot = new THREE.SpotLight(0x00ffff, 4, 150, Math.PI / 4, 0.5, 1);
    causticSpot.position.set(0, 60, 0);
    causticSpot.target.position.set(0, 0, 0);
    scene.add(causticSpot);
    scene.add(causticSpot.target);

    // --- DECORATIVE ELEMENTS: OCEAN BED ---
    const sandGeometry = new THREE.PlaneGeometry(250, 250, 80, 80);
    
    // Add wave displacements to the sand bed and set up vertex color attribute
    const pos = sandGeometry.attributes.position;
    const colorsArr = [];
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      // Small procedural dunes + fine sandy ripple marks for enhanced organic realism
      const zShift = Math.sin(vx * 0.04) * Math.cos(vy * 0.04) * 2.5 + 
                     Math.sin((vx + vy) * 0.1) * 0.5 + 
                     Math.sin(vx * 1.5) * Math.cos(vy * 1.5) * 0.08;
      pos.setZ(i, zShift);
      
      // Base sand colors
      colorsArr.push(0.11, 0.22, 0.30); // deep slate/navy base sand
    }
    sandGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colorsArr, 3));
    sandGeometry.computeVertexNormals();

    const sandMaterial = new THREE.MeshPhongMaterial({
      color: 0x224a5f, // slightly richer sand blue
      shininess: 12,
      flatShading: true,
      vertexColors: true, // enable caustics baking directly on vertices!
    });
    const sandBed = new THREE.Mesh(sandGeometry, sandMaterial);
    sandBed.rotation.x = -Math.PI / 2;
    sandBed.position.y = -BOUNDS.height / 2;
    scene.add(sandBed);

    // --- DECORATIVE COVER: SEAWEED OR CORALS WITH BIOLUMINESCENT GROWING TIPS ---
    const coralsGroup = new THREE.Group();
    scene.add(coralsGroup);

    const spawnCoralsSwayInfo: Array<{ group: THREE.Group; phase: number; speed: number }> = [];

    // Spawn 16 decorative coral bushes
    for (let c = 0; c < 16; c++) {
      const coralGroup = new THREE.Group();
      // Random coordinates in the sand bed
      const rx = (Math.random() - 0.5) * 160;
      const rz = (Math.random() - 0.5) * 160;
      coralGroup.position.set(rx, -BOUNDS.height / 2, rz);

      const colorList = [0x10b981, 0x14b8a6, 0xec4899, 0xf43f5e, 0x8b5cf6, 0x0ea5e9];
      const stalkColor = colorList[Math.floor(Math.random() * colorList.length)];
      const stalkMat = new THREE.MeshPhongMaterial({ color: stalkColor, flatShading: true });

      const stalksCount = 5 + Math.floor(Math.random() * 6);
      const bulbGeom = new THREE.SphereGeometry(0.25, 4, 4);
      const bulbMat = new THREE.MeshBasicMaterial({ color: stalkColor });

      for (let s = 0; s < stalksCount; s++) {
        const stalkHeight = 3 + Math.random() * 9;
        const stalkGeom = new THREE.CylinderGeometry(0.08, 0.35, stalkHeight, 5);
        const stalkMesh = new THREE.Mesh(stalkGeom, stalkMat);
        stalkMesh.position.y = stalkHeight / 2;
        // Shift a bit from center
        stalkMesh.position.x = (Math.random() - 0.5) * 2;
        stalkMesh.position.z = (Math.random() - 0.5) * 2;

        // Angle outward
        stalkMesh.rotation.z = (Math.random() - 0.5) * 0.3;
        stalkMesh.rotation.x = (Math.random() - 0.5) * 0.3;

        coralGroup.add(stalkMesh);

        // Add glowing bioluminescent polyps on tips!
        const bulb = new THREE.Mesh(bulbGeom, bulbMat);
        // Calculate offsets on stalk top
        bulb.position.set(
          stalkMesh.position.x + Math.sin(stalkMesh.rotation.z) * (stalkHeight / 2),
          stalkMesh.position.y + Math.cos(stalkMesh.rotation.z) * (stalkHeight / 2),
          stalkMesh.position.z - Math.sin(stalkMesh.rotation.x) * (stalkHeight / 2)
        );
        coralGroup.add(bulb);
      }

      coralsGroup.add(coralGroup);
      spawnCoralsSwayInfo.push({
        group: coralGroup,
        phase: Math.random() * Math.PI * 2,
        speed: 1 + Math.random() * 1.5,
      });
    }

    // --- DECORATIVE COVER: STARFISH SPOKE EMBELLISHMENTS ON SAND DUNES ---
    const starfishMat = new THREE.MeshPhongMaterial({ color: 0xf97316, flatShading: true }); // Bright orange starfish
    for (let s = 0; s < 10; s++) {
      const starGeo = new THREE.ConeGeometry(0.8, 0.4, 5); // 5-pointed star outline
      const starfish = new THREE.Mesh(starGeo, starfishMat);
      const sx = (Math.random() - 0.5) * 140;
      const sz = (Math.random() - 0.5) * 140;
      const sy = Math.sin(sx * 0.04) * Math.cos(sz * 0.04) * 2.5 + Math.sin((sx + sz) * 0.1) * 0.5 - BOUNDS.height / 2 + 0.1;
      starfish.position.set(sx, sy, sz);
      starfish.rotation.x = Math.PI / 2 + (Math.random() - 0.5) * 0.15;
      starfish.rotation.y = Math.random() * Math.PI * 2;
      scene.add(starfish);
    }

    // --- SCHOOL OF AMBIENT MINNOWS (Realism schools of silver/blue minnows) ---
    const minnowCount = 45;
    const minnowsGroup = new THREE.Group();
    scene.add(minnowsGroup);

    const minnowMat = new THREE.MeshPhongMaterial({ 
      color: 0xbae6fd, // brilliant light blue/silver 
      emissive: 0x0369a1, // deep sapphire glow
      shininess: 90, 
      flatShading: true 
    });
    const minnowGeo = new THREE.CylinderGeometry(0.02, 0.08, 0.5, 4);
    minnowGeo.rotateX(Math.PI / 2); // face forward along depth

    const minnowsData: Array<{ mesh: THREE.Mesh; phase: number; radiusOffset: number; speedOffset: number; heightOffset: number }> = [];

    for (let m = 0; m < minnowCount; m++) {
      const minnow = new THREE.Mesh(minnowGeo, minnowMat);
      
      const angleOffset = Math.random() * Math.PI * 2;
      const distOffset = Math.random() * 4.0;
      
      minnow.scale.set(0.6 + Math.random() * 0.5, 0.6 + Math.random() * 0.5, 1.0 + Math.random() * 0.5);
      minnowsGroup.add(minnow);

      minnowsData.push({
        mesh: minnow,
        phase: Math.random() * Math.PI * 2,
        radiusOffset: Math.random() * 2.5,
        speedOffset: 0.8 + Math.random() * 0.4,
        heightOffset: (Math.random() - 0.5) * 5.0
      });
    }

    // --- DECORATIVE COVER: SUNKEN RUINS ---
    const ruinsGroup = new THREE.Group();
    scene.add(ruinsGroup);
    
    const stoneMat = new THREE.MeshPhongMaterial({ 
      color: 0x475569, // Slate gray 
      shininess: 25, 
      flatShading: true 
    });
    const mossMat = new THREE.MeshPhongMaterial({ 
      color: 0x15803d, // Deep green moss
      emissive: 0x14532d, // Glowing moss outline
      flatShading: true 
    });

    const pillarPositions = [
      { x: -35, z: 25, h: 18, broken: false },
      { x: 40, z: -45, h: 22, broken: false },
      { x: -10, z: -40, h: 12, broken: true }
    ];

    pillarPositions.forEach((posInfo) => {
      const pGrp = new THREE.Group();
      const px = posInfo.x;
      const pz = posInfo.z;
      const py = Math.sin(px * 0.04) * Math.cos(pz * 0.04) * 2.5 + Math.sin((px + pz) * 0.1) * 0.5 - BOUNDS.height / 2;
      pGrp.position.set(px, py, pz);

      if (!posInfo.broken) {
        // Base block
        const baseBlock = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.2, 4.0), stoneMat);
        baseBlock.position.y = 0.6;
        pGrp.add(baseBlock);

        // Fluted column shafts
        const shaftHeight = posInfo.h - 2;
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, shaftHeight, 8), stoneMat);
        shaft.position.y = 0.6 + shaftHeight / 2;
        pGrp.add(shaft);

        // Capital top block
        const cap = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.5, 3.6), stoneMat);
        cap.position.y = 0.6 + shaftHeight + 0.75;
        pGrp.add(cap);

        // Add some moss patches
        const moss1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.0, 0.4), mossMat);
        moss1.position.set(0, 0.6 + shaftHeight / 2, 1.45);
        pGrp.add(moss1);
        
        const moss2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.0, 1.3), mossMat);
        moss2.position.set(-1.45, 0.6 + shaftHeight / 3, 0);
        pGrp.add(moss2);
      } else {
        // Broken columns
        const baseBlock = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.2, 4.0), stoneMat);
        baseBlock.position.y = 0.6;
        pGrp.add(baseBlock);

        const stump = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 4.0, 8), stoneMat);
        stump.position.y = 0.6 + 2.0;
        pGrp.add(stump);

        const fallenShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 10.0, 8), stoneMat);
        fallenShaft.position.set(4, 1.2, 2);
        fallenShaft.rotation.set(0.2, 0.3, Math.PI / 2 - 0.2); // leaning and lying down
        pGrp.add(fallenShaft);

        const fallenCap = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.5, 3.6), stoneMat);
        fallenCap.position.set(9.5, 0.75, 4.5);
        fallenCap.rotation.set(0.5, 0.1, 0.4);
        pGrp.add(fallenCap);
      }

      ruinsGroup.add(pGrp);
    });

    // --- DECORATIVE COVER: SUNKEN SHIPWRECK ANCHOR ---
    const anchorGroup = new THREE.Group();
    const ax = 15;
    const az = 35;
    const ay = Math.sin(ax * 0.04) * Math.cos(az * 0.04) * 2.5 + Math.sin((ax + az) * 0.1) * 0.5 - BOUNDS.height / 2;
    anchorGroup.position.set(ax, ay + 0.5, az);
    anchorGroup.rotation.set(0.5, 0.4, -0.6); // resting tilted on floor
    scene.add(anchorGroup);

    const metalMat = new THREE.MeshPhongMaterial({ 
      color: 0x7c2d12, // Oxidation-rich rust brown
      shininess: 30, 
      flatShading: true 
    });

    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 12.0, 6), metalMat);
    shank.position.y = 6.0;
    anchorGroup.add(shank);

    const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 7.0, 6), metalMat);
    stock.position.set(0, 10.5, 0);
    stock.rotation.z = Math.PI / 2;
    anchorGroup.add(stock);

    const stockBall1 = new THREE.Mesh(new THREE.SphereGeometry(0.7, 5, 5), metalMat);
    stockBall1.position.set(-3.5, 10.5, 0);
    anchorGroup.add(stockBall1);
    const stockBall2 = stockBall1.clone();
    stockBall2.position.set(3.5, 10.5, 0);
    anchorGroup.add(stockBall2);

    const ringGeo = new THREE.TorusGeometry(1.1, 0.3, 5, 12);
    const ring = new THREE.Mesh(ringGeo, metalMat);
    ring.position.set(0, 11.8, 0);
    anchorGroup.add(ring);

    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0, 0);
    anchorGroup.add(crownGroup);

    for (let side = -1; side <= 1; side += 2) {
      if (side === 0) continue;
      let prevParent: THREE.Group | THREE.Object3D = crownGroup;
      for (let s = 1; s <= 5; s++) {
        const seg = new THREE.Group();
        seg.position.x = s === 1 ? (side * 0.4) : (side * 0.7);
        seg.position.y = s === 1 ? -0.2 : 0.4;
        seg.rotation.z = side * 0.25; // bend outwards and upwards
        
        const thick = 0.8 - (s * 0.08);
        const len = 1.6;
        const armGeo = new THREE.BoxGeometry(len, thick, thick);
        const armMesh = new THREE.Mesh(armGeo, metalMat);
        armMesh.position.x = side * (len / 2);
        seg.add(armMesh);

        if (s === 5) {
          const flukeGeo = new THREE.ConeGeometry(1.2, 2.0, 4);
          flukeGeo.rotateZ(side * -Math.PI / 4);
          const flukeMesh = new THREE.Mesh(flukeGeo, metalMat);
          flukeMesh.position.set(side * 1.3, 0.4, 0);
          seg.add(flukeMesh);
        }

        prevParent.add(seg);
        prevParent = seg;
      }
    }

    // --- DECORATIVE COVER: PULSATING BIOLUMINESCENT ANEMONES ---
    const anemoneGroup = new THREE.Group();
    scene.add(anemoneGroup);
    const spawnAnemonesSwayInfo: Array<{ group: THREE.Group; phase: number; speed: number; baseScale: number }> = [];

    const anemoneColors = [
      { base: 0xec4899, glow: 0xdb2777 }, // Radiant Pink-Magenta
      { base: 0x8b5cf6, glow: 0x7c3aed }, // Electric Violet
      { base: 0xf59e0b, glow: 0xd97706 }, // Deep Ember orange
      { base: 0x06b6d4, glow: 0x0891b2 }  // Deep Cyan
    ];

    for (let a = 0; a < 10; a++) {
      const aGrp = new THREE.Group();
      const ax = (Math.random() - 0.5) * 110;
      const az = (Math.random() - 0.5) * 110;
      const ay = Math.sin(ax * 0.04) * Math.cos(az * 0.04) * 2.5 + Math.sin((ax + az) * 0.1) * 0.5 - BOUNDS.height / 2;
      aGrp.position.set(ax, ay, az);

      const colorSet = anemoneColors[a % anemoneColors.length];
      const stalkMat = new THREE.MeshPhongMaterial({ 
        color: colorSet.base, 
        emissive: colorSet.glow, 
        flatShading: true,
        transparent: true,
        opacity: 0.95
      });

      const stemGeo = new THREE.CylinderGeometry(1.0, 1.4, 1.4, 6);
      stemGeo.translate(0, 0.7, 0); // pivot at bottom
      const stemMesh = new THREE.Mesh(stemGeo, stalkMat);
      aGrp.add(stemMesh);

      const tentacleCount = 12 + Math.floor(Math.random() * 8);
      const tentacleGeo = new THREE.CylinderGeometry(0.04, 0.18, 2.0, 4);
      tentacleGeo.translate(0, 1.0, 0); // pivot at bottom

      for (let t = 0; t < tentacleCount; t++) {
        const tentacle = new THREE.Mesh(tentacleGeo, stalkMat);
        tentacle.position.y = 1.3;
        
        const angle = (t / tentacleCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
        const spread = 0.5 + Math.random() * 0.6;
        tentacle.rotation.z = Math.sin(angle) * spread;
        tentacle.rotation.x = Math.cos(angle) * spread;
        
        aGrp.add(tentacle);
      }

      anemoneGroup.add(aGrp);
      const baseScale = 0.8 + Math.random() * 0.6;
      aGrp.scale.set(baseScale, baseScale, baseScale);

      spawnAnemonesSwayInfo.push({
        group: aGrp,
        phase: Math.random() * Math.PI * 2,
        speed: 1.2 + Math.random() * 1.2,
        baseScale: baseScale
      });
    }

    // --- DECORATIVE COVER: TALL JOINTED KELP FORESTS ---
    const kelpGroup = new THREE.Group();
    scene.add(kelpGroup);
    const spawnKelpSwayInfo: Array<{ joints: THREE.Group[]; phase: number; speed: number }> = [];

    const kelpGreenMat = new THREE.MeshPhongMaterial({ 
      color: 0x14532d, // Deep forest green
      shininess: 18, 
      flatShading: true,
      side: THREE.DoubleSide 
    });
    const kelpLeafMat = new THREE.MeshPhongMaterial({ 
      color: 0x166534, // Lighter leaf green
      shininess: 15, 
      flatShading: true,
      side: THREE.DoubleSide 
    });

    for (let k = 0; k < 15; k++) {
      const parentJoint = new THREE.Group();

      // Random seabed coordinates
      const kx = (Math.random() - 0.5) * 140;
      const kz = (Math.random() - 0.5) * 140;
      // Get exact y position on sand bed to avoid floating
      const ky = Math.sin(kx * 0.04) * Math.cos(kz * 0.04) * 2.5 + Math.sin((kx + kz) * 0.1) * 0.5 - BOUNDS.height / 2;
      parentJoint.position.set(kx, ky, kz);

      const jointsChain: THREE.Group[] = [];
      let currentParent: THREE.Group = parentJoint;

      // 4 hierarchical segments per kelp stalk (creating natural water bend)
      for (let s = 0; s < 4; s++) {
        const segGroup = new THREE.Group();
        segGroup.position.y = s === 0 ? 0 : 3.8; // elevation of each segment
        currentParent.add(segGroup);
        jointsChain.push(segGroup);
        currentParent = segGroup;

        // Stem cylinder
        const stemGeom = new THREE.CylinderGeometry(0.08, 0.12, 4.0, 5);
        stemGeom.translate(0, 2.0, 0); // shift pivot to bottom of cylinder
        const stem = new THREE.Mesh(stemGeom, kelpGreenMat);
        segGroup.add(stem);

        // Broad low-poly leaves protruding randomly
        const leafCount = 2 + Math.floor(Math.random() * 3);
        for (let l = 0; l < leafCount; l++) {
          const leafGeom = new THREE.BufferGeometry();
          // A slender diamond-shaped leaf pointing out and up
          const lAngle = (l * (Math.PI * 2) / leafCount) + (Math.random() - 0.5) * 0.5;
          const leafX = Math.cos(lAngle) * 1.5;
          const leafZ = Math.sin(lAngle) * 1.5;
          // Vertices for 3D leaf diamond
          const lVerts = new Float32Array([
            0, 1.5, 0,                      // base
            leafX, 2.2, leafZ,              // tip
            Math.cos(lAngle + 0.3) * 0.5, 1.8, Math.sin(lAngle + 0.3) * 0.5, // side 1
            Math.cos(lAngle - 0.3) * 0.5, 1.8, Math.sin(lAngle - 0.3) * 0.5, // side 2
          ]);
          leafGeom.setAttribute('position', new THREE.BufferAttribute(lVerts, 3));
          leafGeom.computeVertexNormals();

          const leafMesh = new THREE.Mesh(leafGeom, kelpLeafMat);
          segGroup.add(leafMesh);
        }
      }

      kelpGroup.add(parentJoint);
      spawnKelpSwayInfo.push({
        joints: jointsChain,
        phase: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random() * 0.5,
      });
    }

    // --- DECORATIVE ELEMENTS: SUNSHAFTS ---
    const sunShaftGroup = new THREE.Group();
    scene.add(sunShaftGroup);

    const shaftsCount = 8; // enhanced beam density
    const shafts: THREE.Mesh[] = [];
    const shaftMaterial = new THREE.MeshBasicMaterial({
      color: 0x93e1ff,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    for (let i = 0; i < shaftsCount; i++) {
      const h = 80 + Math.random() * 40;
      // Double layer shafts for volume realism: an inner hot spot cone and an outer halo cone
      const outerShaftGeom = new THREE.ConeGeometry(9 + Math.random() * 7, h, 4, 1, true);
      const outerShaft = new THREE.Mesh(outerShaftGeom, shaftMaterial);
      outerShaft.position.set((Math.random() - 0.5) * 80, 20, (Math.random() - 0.5) * 80);
      outerShaft.rotation.z = (Math.random() - 0.5) * 0.25;
      outerShaft.rotation.x = (Math.random() - 0.5) * 0.25;
      sunShaftGroup.add(outerShaft);
      shafts.push(outerShaft);

      const innerShaftGeom = new THREE.ConeGeometry(3 + Math.random() * 3, h - 10, 4, 1, true);
      const innerShaftMat = shaftMaterial.clone();
      innerShaftMat.opacity = 0.24; // brighter core
      const innerShaft = new THREE.Mesh(innerShaftGeom, innerShaftMat);
      innerShaft.position.copy(outerShaft.position);
      innerShaft.rotation.copy(outerShaft.rotation);
      sunShaftGroup.add(innerShaft);
      shafts.push(innerShaft);
    }

    // --- DECORATIVE ELEMENTS: BUBBLES ---
    const bubbleCount = 400;
    const bubbleGeo = new THREE.BufferGeometry();
    const bubblePositions = new Float32Array(bubbleCount * 3);
    const bubbleSpeeds: number[] = [];

    for (let b = 0; b < bubbleCount; b++) {
      bubblePositions[b * 3] = (Math.random() - 0.5) * BOUNDS.width * 2;
      bubblePositions[b * 3 + 1] = (Math.random() - 0.5) * BOUNDS.height - BOUNDS.height/2;
      bubblePositions[b * 3 + 2] = (Math.random() - 0.5) * BOUNDS.depth * 2;
      bubbleSpeeds.push(1 + Math.random() * 2);
    }

    bubbleGeo.setAttribute('position', new THREE.BufferAttribute(bubblePositions, 3));
    const bubbleMat = new THREE.PointsMaterial({
      color: 0xe0f2fe,
      size: 0.35,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
    });
    const bubbleParticles = new THREE.Points(bubbleGeo, bubbleMat);
    scene.add(bubbleParticles);

    // --- DECORATIVE ELEMENTS: MARINE SNOW / GLITTERING PLANKTON COLLOID ---
    const planktonCount = 350;
    const planktonGeo = new THREE.BufferGeometry();
    const planktonPositions = new Float32Array(planktonCount * 3);
    const planktonSpeeds: number[] = [];

    for (let p = 0; p < planktonCount; p++) {
      planktonPositions[p * 3] = (Math.random() - 0.5) * BOUNDS.width * 2;
      planktonPositions[p * 3 + 1] = (Math.random() - 0.5) * BOUNDS.height;
      planktonPositions[p * 3 + 2] = (Math.random() - 0.5) * BOUNDS.depth * 2;
      planktonSpeeds.push(0.3 + Math.random() * 0.6); // drift speed
    }

    planktonGeo.setAttribute('position', new THREE.BufferAttribute(planktonPositions, 3));
    const planktonMat = new THREE.PointsMaterial({
      color: 0x38bdf8, // Sky cyan bioluminescence
      size: 0.22,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
    });
    const planktonParticles = new THREE.Points(planktonGeo, planktonMat);
    scene.add(planktonParticles);

    // --- FOOD PARTICLE STACK ---
    const foodParticles: FoodParticle[] = [];
    const foodGeometry = new THREE.DodecahedronGeometry(0.25);
    const foodMaterial = new THREE.MeshPhongMaterial({
      color: 0xeab308,
      emissive: 0x854d0e,
      shininess: 30,
      flatShading: true,
    });

    // --- DECORATIVE ELEMENTS: WAVING OVERHEAD OCEAN SURFACE ---
    const waterGeometry = new THREE.PlaneGeometry(250, 250, 24, 24);
    const waterMaterial = new THREE.MeshPhongMaterial({
      color: 0x06b6d4, // Glowing Cyan
      emissive: 0x072c40, // Deep glowing ocean under-layers
      transparent: true,
      opacity: 0.24,
      shininess: 95,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    const waterSurface = new THREE.Mesh(waterGeometry, waterMaterial);
    waterSurface.rotation.x = -Math.PI / 2;
    waterSurface.position.y = BOUNDS.height / 2 - 0.2; // Placed at top of tank
    scene.add(waterSurface);

    // --- BIOME ENTITY ARRAY ---
    let entities: SimEntity[] = [];

    // Create the marine objects helper models
    // High-performance procedural procedural structures
    
    // SHARK OBJECT BUILDER (Upgraded with 2-pivot body undulation & beautiful anatomical details)
    function buildShark(): THREE.Group {
      const group = new THREE.Group();
      
      const headMat = new THREE.MeshPhongMaterial({ color: 0x1e293b, flatShading: true }); // Dark Blue-Slate
      const bellyMat = new THREE.MeshPhongMaterial({ color: 0xf1f5f9, flatShading: true }); // Crisp off-white belly
      const darkAccentMat = new THREE.MeshPhongMaterial({ color: 0x0f172a, flatShading: true }); // Eyes & Black-tips
      const gillMat = new THREE.MeshPhongMaterial({ color: 0x020617, flatShading: true }); // Dark slits
      const teethMat = new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true }); // White jaw points

      // Main Torso (Head / front body)
      const torsoGroup = new THREE.Group();
      group.add(torsoGroup);

      const bodyXGeom = new THREE.BoxGeometry(1.6, 1.4, 3.2);
      const bodyMesh = new THREE.Mesh(bodyXGeom, headMat);
      bodyMesh.scale.set(1, 0.9, 1);
      torsoGroup.add(bodyMesh);

      // Light-colored bottom belly panel
      const bellyXGeom = new THREE.BoxGeometry(1.5, 0.55, 3.0);
      const bellyMesh = new THREE.Mesh(bellyXGeom, bellyMat);
      bellyMesh.position.y = -0.55;
      bellyMesh.position.z = 0.1;
      torsoGroup.add(bellyMesh);

      // Sleek snout (Cone pointing forward)
      const snoutGeo = new THREE.ConeGeometry(0.8, 1.5, 4);
      snoutGeo.rotateX(-Math.PI / 2); // point forward
      snoutGeo.scale(1.0, 0.7, 1.0);
      const snoutMesh = new THREE.Mesh(snoutGeo, headMat);
      snoutMesh.position.set(0, -0.05, -2.15);
      torsoGroup.add(snoutMesh);

      // Light-colored jaw under snout
      const jawGeo = new THREE.BoxGeometry(0.9, 0.35, 1.2);
      const jawMesh = new THREE.Mesh(jawGeo, bellyMat);
      jawMesh.position.set(0, -0.45, -1.8);
      torsoGroup.add(jawMesh);

      // Teeth points lining the mouth crevices
      const teethGeom = new THREE.ConeGeometry(0.06, 0.15, 3);
      teethGeom.rotateX(Math.PI);
      for (let t = -0.3; t <= 0.3; t += 0.2) {
        const tooth = new THREE.Mesh(teethGeom, teethMat);
        tooth.position.set(t, -0.35, -2.1);
        torsoGroup.add(tooth);
      }

      // Eyes
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.16, 4, 4), darkAccentMat);
      eyeR.position.set(0.72, 0.22, -1.6);
      const eyeL = eyeR.clone();
      eyeL.position.x = -0.72;
      torsoGroup.add(eyeR);
      torsoGroup.add(eyeL);

      // Gill Slits (3 vertical dark plates on each side)
      const gillGeo = new THREE.BoxGeometry(0.04, 0.6, 0.08);
      for (let i = 0; i < 3; i++) {
        const rGill = new THREE.Mesh(gillGeo, gillMat);
        rGill.position.set(0.81, -0.1, -0.6 - i * 0.25);
        torsoGroup.add(rGill);

        const lGill = new THREE.Mesh(gillGeo, gillMat);
        lGill.position.set(-0.81, -0.1, -0.6 - i * 0.25);
        torsoGroup.add(lGill);
      }

      // Primary Dorsal Fin with black tip
      const dorsalBase = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4, 4), headMat);
      dorsalBase.rotateX(Math.PI / 5);
      dorsalBase.position.set(0, 1.1, 0.2);
      torsoGroup.add(dorsalBase);

      const dorsalTip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 4), darkAccentMat);
      dorsalTip.rotateX(Math.PI / 5);
      dorsalTip.position.set(0, 1.7, 0.4);
      torsoGroup.add(dorsalTip);

      // Side Pectoral Fins (extended outward)
      const finRGeo = new THREE.ConeGeometry(0.38, 2.4, 3);
      finRGeo.rotateZ(Math.PI / 2.8);
      finRGeo.rotateY(-Math.PI / 6);
      const finR = new THREE.Mesh(finRGeo, headMat);
      finR.position.set(1.5, -0.3, -0.3);
      torsoGroup.add(finR);

      // Pectoral fin black tip
      const finRTip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 3), darkAccentMat);
      finRTip.rotateZ(Math.PI / 2.8);
      finRTip.rotateY(-Math.PI / 6);
      finRTip.position.set(2.4, -0.6, -0.5);
      torsoGroup.add(finRTip);

      const finLGeo = new THREE.ConeGeometry(0.38, 2.4, 3);
      finLGeo.rotateZ(-Math.PI / 2.8);
      finLGeo.rotateY(Math.PI / 6);
      const finL = new THREE.Mesh(finLGeo, headMat);
      finL.position.set(-1.5, -0.3, -0.3);
      torsoGroup.add(finL);

      const finLTip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 3), darkAccentMat);
      finLTip.rotateZ(-Math.PI / 2.8);
      finLTip.rotateY(Math.PI / 6);
      finLTip.position.set(-2.4, -0.6, -0.5);
      torsoGroup.add(finLTip);

      // SECONDARY JOINT SYSTEM: Middle Body segment connects behind torso
      const midPivotGroup = new THREE.Group();
      midPivotGroup.position.set(0, 0, 1.6); // pivot interface
      torsoGroup.add(midPivotGroup);

      const midBodyGeo = new THREE.CylinderGeometry(0.7, 0.45, 1.6, 5);
      midBodyGeo.rotateX(Math.PI / 2);
      midBodyGeo.translate(0, -0.05, 0.8);
      const midBodyMesh = new THREE.Mesh(midBodyGeo, headMat);
      midPivotGroup.add(midBodyMesh);

      // Mid-body belly panel
      const midBellyGeo = new THREE.BoxGeometry(0.8, 0.35, 1.4);
      const midBellyMesh = new THREE.Mesh(midBellyGeo, bellyMat);
      midBellyMesh.position.set(0, -0.4, 0.8);
      midPivotGroup.add(midBellyMesh);

      // Minor secondary dorsal and anal fins
      const minorFinGeo = new THREE.ConeGeometry(0.15, 0.6, 3);
      minorFinGeo.rotateX(Math.PI / 4);
      const minorFin = new THREE.Mesh(minorFinGeo, headMat);
      minorFin.position.set(0, 0.6, 1.2);
      midPivotGroup.add(minorFin);

      // THIRD JOINT SYSTEM: Tail Segment attaches behind mid segment
      const tailSegmentGroup = new THREE.Group();
      tailSegmentGroup.position.set(0, 0, 1.6); // relative to mid-body
      midPivotGroup.add(tailSegmentGroup);

      // Tail tube bridging to fin
      const rearTubeGeo = new THREE.CylinderGeometry(0.4, 0.18, 1.8, 4);
      rearTubeGeo.rotateX(Math.PI / 2);
      rearTubeGeo.translate(0, -0.05, 0.9);
      const rearTubeMesh = new THREE.Mesh(rearTubeGeo, headMat);
      tailSegmentGroup.add(rearTubeMesh);

      // Tail fin geometry with signature black tips on upper and lower lobes
      const topTailLobe = new THREE.Mesh(new THREE.ConeGeometry(0.24, 2.0, 3), headMat);
      topTailLobe.rotateX(Math.PI / 6);
      topTailLobe.position.set(0, 0.9, 2.1);
      tailSegmentGroup.add(topTailLobe);

      const topTailTip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 3), darkAccentMat);
      topTailTip.rotateX(Math.PI / 6);
      topTailTip.position.set(0, 1.7, 2.5);
      tailSegmentGroup.add(topTailTip);

      const botTailLobe = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.0, 3), headMat);
      botTailLobe.rotateX(-Math.PI / 4);
      botTailLobe.position.set(0, -0.4, 1.8);
      tailSegmentGroup.add(botTailLobe);

      // Store references in userData for double-articulated swim cycle
      group.userData = { 
        midPivot: midPivotGroup, 
        tailPivot: tailSegmentGroup, 
        scaleFactor: 2.2 
      };
      group.scale.set(1.5, 1.5, 1.5);
      return group;
    }

    // BLUE TANG BIOLOGY BUILDER (Sleeker diamond high-contrast palette)
    function buildBlueTang(): THREE.Group {
      const group = new THREE.Group();
      
      const sapphireMat = new THREE.MeshPhongMaterial({ color: 0x1d4ed8, flatShading: true }); // Deep Royal Tang Blue
      const yellowMat = new THREE.MeshPhongMaterial({ color: 0xfacc15, flatShading: true }); // Vivid Caudal Yellow
      const stripeMat = new THREE.MeshPhongMaterial({ color: 0x090d16, flatShading: true }); // Velvet Black Pattern
      const neonTrimMat = new THREE.MeshPhongMaterial({ color: 0x38bdf8, emissive: 0x0284c7, flatShading: true }); // Radiant Cyan Edge
      
      // High squashed core torso
      const bodyGeo = new THREE.BoxGeometry(0.38, 1.6, 1.8);
      const bodyMesh = new THREE.Mesh(bodyGeo, sapphireMat);
      group.add(bodyMesh);

      // Velvet Black palette-shape swirl on each flank
      const stripeRGeom = new THREE.BoxGeometry(0.06, 0.7, 1.3);
      const stripeR = new THREE.Mesh(stripeRGeom, stripeMat);
      stripeR.position.set(0.2, 0.15, -0.05);
      stripeR.rotation.y = 0.05;
      group.add(stripeR);

      const stripeL = stripeR.clone();
      stripeL.position.x = -0.2;
      stripeL.rotation.y = -0.05;
      group.add(stripeL);

      // Sapphire eye structures with dark pupils
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.14, 5, 5), stripeMat);
      eyeR.position.set(0.16, 0.28, -0.65);
      group.add(eyeR);

      const eyeL = eyeR.clone();
      eyeL.position.x = -0.16;
      group.add(eyeL);

      // Stunning top and bottom flowing neon-trimmed fins
      const dorsalFin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 1.6), sapphireMat);
      dorsalFin.position.set(0, 0.95, -0.1);
      dorsalFin.rotation.x = -Math.PI / 12;
      group.add(dorsalFin);

      const dorsalNeon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 1.6), neonTrimMat);
      dorsalNeon.position.set(0, 1.2, -0.05);
      dorsalNeon.rotation.x = -Math.PI / 12;
      group.add(dorsalNeon);

      const analFin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 1.2), sapphireMat);
      analFin.position.set(0, -0.9, 0.1);
      analFin.rotation.x = Math.PI / 10;
      group.add(analFin);

      const analNeon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 1.2), neonTrimMat);
      analNeon.position.set(0, -1.13, 0.15);
      analNeon.rotation.x = Math.PI / 10;
      group.add(analNeon);

      // Yellow tail root tailPivot group for fast wiggles
      const tailGroup = new THREE.Group();
      tailGroup.position.set(0, 0, 0.95);
      group.add(tailGroup);

      // Flowing Yellow Caudal Fin Wedge
      const wedgeGeo = new THREE.ConeGeometry(0.18, 0.9, 3);
      wedgeGeo.rotateX(Math.PI / 2);
      wedgeGeo.translate(0, 0, 0.4);
      const wedgeMesh = new THREE.Mesh(wedgeGeo, yellowMat);
      wedgeMesh.scale.set(0.15, 1.3, 1.2);
      tailGroup.add(wedgeMesh);

      // Yellow highlights extending into body
      const sideYellowR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.5), yellowMat);
      sideYellowR.position.set(0.18, -0.1, 0.55);
      group.add(sideYellowR);

      const sideYellowL = sideYellowR.clone();
      sideYellowL.position.x = -0.18;
      group.add(sideYellowL);

      group.userData = { tailPivot: tailGroup, scaleFactor: 0.9 };
      group.scale.set(0.9, 0.9, 0.9);
      return group;
    }

    // MANTA RAY BUILDER (Three-segment bones propagating a true sinusoidal flap-wave)
    function buildMantaRay(): THREE.Group {
      const group = new THREE.Group();
      const slateMat = new THREE.MeshPhongMaterial({ 
        color: 0x1e293b, 
        emissive: 0x08254c, // Beautiful, bright deep blue bioluminescent glow on the back
        shininess: 75,
        flatShading: true, 
        side: THREE.DoubleSide 
      }); // Slate Charcoal Back with blue glow
      const underbellMat = new THREE.MeshPhongMaterial({ 
        color: 0xf8fafc, 
        emissive: 0x162c3d, // Beautiful silvery-blue glow underbelly
        shininess: 50,
        flatShading: true, 
        side: THREE.DoubleSide 
      }); // Radiant Alabaster Belly with silver glow
      const darkAccentMat = new THREE.MeshPhongMaterial({ color: 0x020617, flatShading: true }); // Details & Horn linings

      // Core Diamond Torso
      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.35, 2.3), slateMat);
      group.add(torso);

      const belly = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 2.1), underbellMat);
      belly.position.y = -0.2;
      group.add(belly);

      // Cephalic Horns - curled front paddles routing food
      const hornGeo = new THREE.BoxGeometry(0.24, 0.18, 0.7);
      const hornR = new THREE.Mesh(hornGeo, slateMat);
      hornR.position.set(0.45, -0.05, -1.25);
      hornR.rotation.y = -0.25;
      hornR.rotation.z = -0.1;
      const hornL = hornR.clone();
      hornL.position.x = -0.45;
      hornL.rotation.y = 0.25;
      hornL.rotation.z = 0.1;
      group.add(hornR);
      group.add(hornL);

      // Add glowing neon elements to the Manta Ray body for breathtaking bioluminescent beauty and high visibility!
      const neonAquaMat = new THREE.MeshPhongMaterial({ color: 0x38bdf8, emissive: 0x0891b2, flatShading: true });
      
      // 1. Dual glowing spots on spinal ridge (Bioluminescent back pattern)
      for (let i = 0; i < 6; i++) {
        const dot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), neonAquaMat);
        dot.position.set(0, 0.19, -0.8 + i * 0.35);
        group.add(dot);
      }

      // 2. Headlight horn linings
      const hornGlowR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.5), neonAquaMat);
      hornGlowR.position.set(0, 0.05, 0.15);
      hornR.add(hornGlowR);
      
      const hornGlowL = hornGlowR.clone();
      hornL.add(hornGlowL);

      // Tail whip extending backwards
      const tailGeo = new THREE.CylinderGeometry(0.06, 0.02, 3.8, 4);
      tailGeo.rotateX(Math.PI / 2);
      tailGeo.translate(0, -0.08, 1.9);
      const tail = new THREE.Mesh(tailGeo, slateMat);
      group.add(tail);

      // --- WING JOINT HIERARCHY FOR PERFECT UNDULATING LOCOMOTION ---
      
      // LEFT WING CHAIN
      const lWing1 = new THREE.Group();
      lWing1.position.set(-0.8, 0, 0); // Inner boundary hinge
      group.add(lWing1);

      // Inner wing skin
      const lWing1Geom = new THREE.BufferGeometry();
      const lW1Verts = new Float32Array([
        0, 0, -1.0,         // front
        -1.5, -0.06, 0.1,    // mid-tip
        0, 0, 1.0,          // back
      ]);
      lWing1Geom.setAttribute('position', new THREE.BufferAttribute(lW1Verts, 3));
      lWing1Geom.computeVertexNormals();
      const mLWing1 = new THREE.Mesh(lWing1Geom, slateMat);
      const mLWing1Belly = new THREE.Mesh(lWing1Geom, underbellMat);
      mLWing1Belly.position.y = -0.03;
      lWing1.add(mLWing1);
      lWing1.add(mLWing1Belly);

      const lWing2 = new THREE.Group();
      lWing2.position.set(-1.5, -0.06, 0.1); // connected at end of wing 1
      lWing1.add(lWing2);

      const lWing2Geom = new THREE.BufferGeometry();
      const lW2Verts = new Float32Array([
        0, 0, -1.0,
        -1.5, -0.06, 0.1,
        0, 0, 1.0,
      ]);
      lWing2Geom.setAttribute('position', new THREE.BufferAttribute(lW2Verts, 3));
      lWing2Geom.computeVertexNormals();
      const mLWing2 = new THREE.Mesh(lWing2Geom, slateMat);
      const mLWing2Belly = new THREE.Mesh(lWing2Geom, underbellMat);
      mLWing2Belly.position.y = -0.03;
      lWing2.add(mLWing2);
      lWing2.add(mLWing2Belly);

      const lWing3 = new THREE.Group();
      lWing3.position.set(-1.5, -0.06, 0.1); // Outer wingtip segment
      lWing2.add(lWing3);

      const lWing3Geom = new THREE.BufferGeometry();
      const lW3Verts = new Float32Array([
        0, 0, -0.9,
        -1.2, -0.04, 0.1,
        0, 0, 0.9,
      ]);
      lWing3Geom.setAttribute('position', new THREE.BufferAttribute(lW3Verts, 3));
      lWing3Geom.computeVertexNormals();
      const mLWing3 = new THREE.Mesh(lWing3Geom, slateMat);
      const mLWing3Belly = new THREE.Mesh(lWing3Geom, underbellMat);
      mLWing3Belly.position.y = -0.03;
      lWing3.add(mLWing3);
      lWing3.add(mLWing3Belly);


      // RIGHT WING CHAIN
      const rWing1 = new THREE.Group();
      rWing1.position.set(0.8, 0, 0); // Inner hinge
      group.add(rWing1);

      const rWing1Geom = new THREE.BufferGeometry();
      const rW1Verts = new Float32Array([
        0, 0, -1.0,
        1.5, -0.06, 0.1,
        0, 0, 1.0,
      ]);
      rWing1Geom.setAttribute('position', new THREE.BufferAttribute(rW1Verts, 3));
      rWing1Geom.computeVertexNormals();
      const mRWing1 = new THREE.Mesh(rWing1Geom, slateMat);
      const mRWing1Belly = new THREE.Mesh(rWing1Geom, underbellMat);
      mRWing1Belly.position.y = -0.03;
      rWing1.add(mRWing1);
      rWing1.add(mRWing1Belly);

      const rWing2 = new THREE.Group();
      rWing2.position.set(1.5, -0.06, 0.1);
      rWing1.add(rWing2);

      const rWing2Geom = new THREE.BufferGeometry();
      const rW2Verts = new Float32Array([
        0, 0, -1.0,
        1.5, -0.06, 0.1,
        0, 0, 1.0,
      ]);
      rWing2Geom.setAttribute('position', new THREE.BufferAttribute(rW2Verts, 3));
      rWing2Geom.computeVertexNormals();
      const mRWing2 = new THREE.Mesh(rWing2Geom, slateMat);
      const mRWing2Belly = new THREE.Mesh(rWing2Geom, underbellMat);
      mRWing2Belly.position.y = -0.03;
      rWing2.add(mRWing2);
      rWing2.add(mRWing2Belly);

      const rWing3 = new THREE.Group();
      rWing3.position.set(1.5, -0.06, 0.1);
      rWing2.add(rWing3);

      const rWing3Geom = new THREE.BufferGeometry();
      const rW3Verts = new Float32Array([
        0, 0, -0.9,
        1.2, -0.04, 0.1,
        0, 0, 0.9,
      ]);
      rWing3Geom.setAttribute('position', new THREE.BufferAttribute(rW3Verts, 3));
      rWing3Geom.computeVertexNormals();
      const mRWing3 = new THREE.Mesh(rWing3Geom, slateMat);
      const mRWing3Belly = new THREE.Mesh(rWing3Geom, underbellMat);
      mRWing3Belly.position.y = -0.03;
      rWing3.add(mRWing3);
      rWing3.add(mRWing3Belly);

      // 3. Glowing wingtip indicators to easily track the Manta Ray anywhere in the deep aquarium
      const lanternGeo = new THREE.SphereGeometry(0.18, 4, 4);
      const lanternMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      
      const lLantern = new THREE.Mesh(lanternGeo, lanternMat);
      lLantern.position.set(-1.20, -0.04, 0.1);
      lWing3.add(lLantern);

      const rLantern = lLantern.clone();
      rLantern.position.set(1.20, -0.04, 0.1);
      rWing3.add(rLantern);


      // Store bones in group's userData for the ripple-propagated motion cycle
      group.userData = { 
        lWing1, lWing2, lWing3, 
        rWing1, rWing2, rWing3, 
        scaleFactor: 1.6 
      };
      group.scale.set(1.5, 1.5, 1.5);
      return group;
    }

    // MOON JELLYFISH BUILDER (Translucent bell, glowing clover stomach organs, dual tentacles)
    function buildJellyfish(): THREE.Group {
      const group = new THREE.Group();
      
      const pinkSpMat = new THREE.MeshPhongMaterial({
        color: 0xf472b6, // Moon Pink
        emissive: 0x9d174d, // Crimson Core
        shininess: 90,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        flatShading: true,
      });

      const organMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8, // Sky Neon Turquoise
        transparent: true,
        opacity: 0.85,
      });

      const edgeTentMat = new THREE.MeshBasicMaterial({
        color: 0xf472b6,
        transparent: true,
        opacity: 0.45,
      });

      const oralArmMat = new THREE.MeshPhongMaterial({
        color: 0xffa5ec,
        emissive: 0xdb2777,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        flatShading: true,
      });

      // Flattish Jelly bell
      const bellGeo = new THREE.SphereGeometry(1.3, 8, 8, 0, Math.PI * 2, 0, Math.PI / 1.8);
      const bell = new THREE.Mesh(bellGeo, pinkSpMat);
      bell.scale.set(1, 0.8, 1);
      group.add(bell);

      // THE MOON SIGNATURE: Glowing Four-Leaf Clover Organ inside (gonad rosette)
      const cloverGroup = new THREE.Group();
      cloverGroup.position.set(0, 0.25, 0);
      group.add(cloverGroup);

      const cloverSegmentGeo = new THREE.TorusGeometry(0.24, 0.08, 4, 8);
      for (let i = 0; i < 4; i++) {
        const leaf = new THREE.Mesh(cloverSegmentGeo, organMat);
        const leafAngle = (i / 4) * Math.PI * 2;
        leaf.position.set(Math.cos(leafAngle) * 0.25, 0, Math.sin(leafAngle) * 0.25);
        leaf.rotation.x = Math.PI / 2;
        cloverGroup.add(leaf);
      }

      // Elegant Central Oral Arms (four flowing, thick ruffled panels in the center)
      const oralArms: THREE.Group[] = [];
      for (let a = 0; a < 4; a++) {
        const armGroup = new THREE.Group();
        const angle = (a / 4) * Math.PI * 2;
        armGroup.position.set(Math.cos(angle) * 0.3, -0.15, Math.sin(angle) * 0.3);
        group.add(armGroup);
        oralArms.push(armGroup);

        // Cylinder chain with visual fluttering
        let curParent: THREE.Object3D = armGroup;
        for (let seg = 0; seg < 4; seg++) {
          const segGeo = new THREE.CylinderGeometry(0.12 - seg * 0.02, 0.08 - seg * 0.02, 0.9, 4);
          const segMesh = new THREE.Mesh(segGeo, oralArmMat);
          segMesh.position.y = -0.45;
          curParent.add(segMesh);

          const nextPivot = new THREE.Group();
          nextPivot.position.y = -0.45;
          segMesh.add(nextPivot);
          curParent = nextPivot;
        }
      }

      // 8 Outer Margin thin tentacles
      const tentacles: THREE.Group[] = [];
      const outerCount = 8;
      for (let t = 0; t < outerCount; t++) {
        const tentGroup = new THREE.Group();
        const angle = (t / outerCount) * Math.PI * 2;
        const radius = 1.15;
        tentGroup.position.set(Math.cos(angle) * radius, -0.25, Math.sin(angle) * radius);
        group.add(tentGroup);
        tentacles.push(tentGroup);

        let curParent: THREE.Object3D = tentGroup;
        for (let seg = 0; seg < 5; seg++) {
          const segGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 3);
          const segMesh = new THREE.Mesh(segGeo, edgeTentMat);
          segMesh.position.y = -0.45;
          curParent.add(segMesh);

          const nextPivot = new THREE.Group();
          nextPivot.position.y = -0.45;
          segMesh.add(nextPivot);
          curParent = nextPivot;
        }
      }

      group.userData = { 
        bell, 
        tentacles, 
        oralArms, 
        scaleFactor: 1.25 
      };
      group.scale.set(1.1, 1.1, 1.1);
      return group;
    }

    // GREEN SEA TURTLE BIOLOGY BUILDER (hexagonal carapace plates, dual flipper rows)
    function buildTurtle(): THREE.Group {
      const group = new THREE.Group();
      
      const darkShellMat = new THREE.MeshPhongMaterial({ color: 0x052e16, flatShading: true }); // Darkest Forest carapace
      const lightShellMat = new THREE.MeshPhongMaterial({ color: 0x15803d, flatShading: true }); // Medium Moss green
      const scaleMat = new THREE.MeshPhongMaterial({ color: 0xeab308, flatShading: true }); // Golden Scute center highlights
      const skinMat = new THREE.MeshPhongMaterial({ color: 0x4d7c0f, flatShading: true }); // Warm reptile skin olive
      const eyeMat = new THREE.MeshPhongMaterial({ color: 0x090d16, flatShading: true });

      // Head Group for breathing bob animations
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.15, -2.1);
      group.add(headGroup);

      // Neck and head
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.0, 5), skinMat);
      neck.rotation.x = Math.PI / 3;
      neck.position.set(0, -0.2, 0.4);
      headGroup.add(neck);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.95), skinMat);
      head.position.set(0, 0.1, -0.25);
      headGroup.add(head);

      // Reptile eyes
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 4, 4), eyeMat);
      eyeR.position.set(0.39, 0.22, -0.48);
      const eyeL = eyeR.clone();
      eyeL.position.x = -0.39;
      headGroup.add(eyeR);
      headGroup.add(eyeL);

      // Carapace
      const carapaceGroup = new THREE.Group();
      group.add(carapaceGroup);

      const shellBase = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 3.1), darkShellMat);
      shellBase.position.y = 0.2;
      carapaceGroup.add(shellBase);

      // Mosaic Segmented Hexagonal Scutes
      const mosaicCoors = [
        { x: 0, z: -1.0, w: 0.9, l: 0.8, h: 0.72, c: scaleMat },
        { x: 0, z: 0, w: 1.1, l: 1.0, h: 0.75, c: lightShellMat },
        { x: 0, z: 1.0, w: 0.9, l: 0.8, h: 0.72, c: scaleMat },
        { x: -0.8, z: -0.4, w: 0.6, l: 0.8, h: 0.7, c: lightShellMat },
        { x: 0.8, z: -0.4, w: 0.6, l: 0.8, h: 0.7, c: lightShellMat },
        { x: -0.8, z: 0.6, w: 0.6, l: 0.8, h: 0.7, c: lightShellMat },
        { x: 0.8, z: 0.6, w: 0.6, l: 0.8, h: 0.7, c: lightShellMat },
      ];

      mosaicCoors.forEach(cfg => {
        const tile = new THREE.Mesh(new THREE.BoxGeometry(cfg.w, 0.1, cfg.l), cfg.c);
        tile.position.set(cfg.x, cfg.h, cfg.z);
        carapaceGroup.add(tile);
      });

      // Plastron underbelly
      const plastron = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 2.7), new THREE.MeshPhongMaterial({ color: 0xfef08a, flatShading: true }));
      plastron.position.y = -0.22;
      carapaceGroup.add(plastron);

      // --- ROWING FRONT FLIPPERS PIVOT GROUPS ---
      const frontFlipperGeo = new THREE.BoxGeometry(1.8, 0.08, 0.72);
      frontFlipperGeo.rotateY(Math.PI / 4.5);
      frontFlipperGeo.translate(1.0, 0, 0);

      const flipperRGroup = new THREE.Group();
      flipperRGroup.position.set(1.0, 0.05, -0.9);
      const flipperR = new THREE.Mesh(frontFlipperGeo, skinMat);
      flipperRGroup.add(flipperR);
      group.add(flipperRGroup);

      const flipperLGroup = new THREE.Group();
      flipperLGroup.position.set(-1.0, 0.05, -0.9);
      const frontFlipperLGeo = frontFlipperGeo.clone();
      frontFlipperLGeo.scale(-1, 1, 1);
      const flipperL = new THREE.Mesh(frontFlipperLGeo, skinMat);
      flipperLGroup.add(flipperL);
      group.add(flipperLGroup);

      // Rear flippers/paddles
      const backFlipperRGeo = new THREE.BoxGeometry(0.7, 0.06, 1.0);
      backFlipperRGeo.rotateY(Math.PI / 6);
      backFlipperRGeo.translate(0.5, -0.05, 0.3);

      const backFlipperRGroup = new THREE.Group();
      backFlipperRGroup.position.set(0.9, -0.05, 1.2);
      const backFlipperR = new THREE.Mesh(backFlipperRGeo, skinMat);
      backFlipperRGroup.add(backFlipperR);
      group.add(backFlipperRGroup);

      const backFlipperLGroup = new THREE.Group();
      backFlipperLGroup.position.set(-0.9, -0.05, 1.2);
      const backFlipperLGeo = backFlipperRGeo.clone();
      backFlipperLGeo.scale(-1, 1, 1);
      const backFlipperL = new THREE.Mesh(backFlipperLGeo, skinMat);
      backFlipperLGroup.add(backFlipperL);
      group.add(backFlipperLGroup);

      // Tail
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.7, 4), skinMat);
      tail.rotation.x = -Math.PI / 2.2;
      tail.position.set(0, -0.1, 1.7);
      group.add(tail);

      group.userData = { 
        head: headGroup, 
        flipperR: flipperRGroup, 
        flipperL: flipperLGroup, 
        backFlipperR: backFlipperRGroup,
        backFlipperL: backFlipperLGroup,
        scaleFactor: 1.45 
      };
      group.scale.set(1.4, 1.4, 1.4);
      return group;
    }

    // --- MANAGE SPECIES QUANTITIES DYNAMICALLY ---
    function syncBiomeEntities() {
      const activeCounts = countsRef.current;
      const currentTypes: SpeciesId[] = ['shark', 'tang', 'manta', 'jellyfish', 'turtle'];

      currentTypes.forEach((type) => {
        const targetCount = activeCounts[type];
        const spawnedOfType = entities.filter(e => e.type === type);
        const diff = targetCount - spawnedOfType.length;

        if (diff > 0) {
          // Spawn missing items
          for (let i = 0; i < diff; i++) {
            let creature3D: THREE.Group;
            let swimSpeed = 1.0;

            switch (type) {
              case 'shark':
                creature3D = buildShark();
                swimSpeed = 0.4 + Math.random() * 0.2;
                break;
              case 'tang':
                creature3D = buildBlueTang();
                swimSpeed = 1.5 + Math.random() * 1.1;
                break;
              case 'manta':
                creature3D = buildMantaRay();
                swimSpeed = 0.35 + Math.random() * 0.15;
                break;
              case 'jellyfish':
                creature3D = buildJellyfish();
                swimSpeed = 0.15 + Math.random() * 0.1;
                break;
              case 'turtle':
                creature3D = buildTurtle();
                swimSpeed = 0.3 + Math.random() * 0.1;
                break;
            }

            // Scatter placement safely inside bounded core
            const rx = (Math.random() - 0.5) * (BOUNDS.width - 20);
            const ry = (Math.random() - 0.5) * (BOUNDS.height - 15);
            const rz = (Math.random() - 0.5) * (BOUNDS.depth - 20);
            creature3D.position.set(rx, ry, rz);

            // Random heading vector
            const vAngle = Math.random() * Math.PI * 2;
            const velocity = new THREE.Vector3(
              Math.cos(vAngle) * swimSpeed,
              (Math.random() - 0.5) * 0.15,
              Math.sin(vAngle) * swimSpeed
            );

            scene.add(creature3D);

            entities.push({
              group: creature3D,
              type,
              velocity,
              targetY: ry,
              swimSpeed,
              swimCycle: Math.random() * Math.PI * 2,
              bodySegments: [], // can populate if multi-segmented
              id: `${type}_${Math.random().toString(36).substr(2, 9)}`
            });
          }
        } else if (diff < 0) {
          // Despawn excess
          const removeCount = Math.abs(diff);
          for (let i = 0; i < removeCount; i++) {
            const index = entities.findIndex(e => e.type === type);
            if (index !== -1) {
              const item = entities[index];
              scene.remove(item.group);
              // Dispose child meshes
              item.group.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                  child.geometry.dispose();
                  if (Array.isArray(child.material)) {
                    child.material.forEach(m => m.dispose());
                  } else {
                    child.material.dispose();
                  }
                }
              });
              entities.splice(index, 1);
            }
          }
        }
      });
    }

    // Trigger initial population setup
    syncBiomeEntities();


    // --- MOUSE RAYCASTING FOR SPAWNING FOOD & CAMERA INTERACTIONS ---
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let isMouseDown = false;
    const startPoint = new THREE.Vector2();
    const currentTrackingTargetPos = new THREE.Vector3(0, 5, 0);

    const onPointerDown = (event: MouseEvent) => {
      isMouseDown = true;
      startPoint.set(event.clientX, event.clientY);
    };

    const onPointerMove = (event: MouseEvent) => {
      if (!isMouseDown) return;
      const dx = event.clientX - startPoint.x;
      const dy = event.clientY - startPoint.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      // Only switch to orbit mode permanently if they drag enough to explore on their own
      if (distance > 6 && cameraModeRef.current !== 'orbit') {
        const isTrackingSpecies = ['shark', 'tang', 'manta', 'jellyfish', 'turtle'].includes(cameraModeRef.current);
        if (!isTrackingSpecies) {
          // Perfect positioning takeover for other general modes
          controls.target.copy(currentTrackingTargetPos);
          controls.enabled = true;
          controls.update(); // Sync angles relative to target immediately
          
          if (onCameraModeChangeRef.current) {
            onCameraModeChangeRef.current('orbit');
          }
        }
      }
    };

    const onPointerUp = (event: MouseEvent) => {
      if (!isMouseDown) return;
      isMouseDown = false;

      // Calculate distance moved to verify if it was a drag
      const dx = event.clientX - startPoint.x;
      const dy = event.clientY - startPoint.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      // If the mouse moved more than 6 pixels, treat as a drag.
      if (distance > 6) return;

      const currentMode = cameraModeRef.current;
      const isTrackingSpecies = ['shark', 'tang', 'manta', 'jellyfish', 'turtle'].includes(currentMode);
      if (currentMode !== 'orbit' && !isTrackingSpecies) {
        controls.enabled = false;
      }

      // Find relative coordinates inside container bounds
      const rect = renderer.domElement.getBoundingClientRect();
      const clickX = event.clientX - rect.left;
      const clickY = event.clientY - rect.top;

      mouse.x = (clickX / rect.width) * 2 - 1;
      mouse.y = -(clickY / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);

      // Raycast against ocean environment sand bed to target food placement
      const intersects = raycaster.intersectObject(sandBed);
      
      if (intersects.length > 0) {
        const point = intersects[0].point;
        
        // Spawn 3 delicious food flakes descending upon sand
        for (let step = 0; step < 3; step++) {
          const flake = new THREE.Mesh(foodGeometry, foodMaterial);
          const flakeX = point.x + (Math.random() - 0.5) * 6;
          const flakeZ = point.z + (Math.random() - 0.5) * 6;
          
          flake.position.set(flakeX, BOUNDS.height / 2 - 2, flakeZ);
          scene.add(flake);

          foodParticles.push({
            mesh: flake,
            position: flake.position,
            targetY: point.y + 0.5,
            id: `food_${Math.random().toString(36).substr(2, 9)}`
          });
        }
      } else {
        // Did user click on an animal instead?
        const animalMeshes = entities.map(e => e.group);
        const hits = raycaster.intersectObjects(animalMeshes, true);
        if (hits.length > 0) {
          // Identify the base group
          let hitObj: THREE.Object3D | null = hits[0].object;
          while (hitObj && hitObj.parent !== scene) {
            hitObj = hitObj.parent;
          }
          if (hitObj) {
            const foundEnt = entities.find(e => e.group === hitObj);
            if (foundEnt) {
              onSelectSpecies(foundEnt.type);
            }
          }
        }
      }
    };

    const onWheel = () => {
      const currentMode = cameraModeRef.current;
      const isTrackingSpecies = ['shark', 'tang', 'manta', 'jellyfish', 'turtle'].includes(currentMode);
      if (currentMode !== 'orbit' && !isTrackingSpecies) {
        controls.target.copy(currentTrackingTargetPos);
        controls.enabled = true; // Instantly enable controls!
        controls.update(); // Sync positioning first
        if (onCameraModeChangeRef.current) {
          onCameraModeChangeRef.current('orbit');
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    // --- RESIZE OBSERVER ---
    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const entry = entries[0];
      const width = entry.contentRect.width;
      const height = entry.contentRect.height;

      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    // --- ANIMATION CLOCK SETUP ---
    const clock = new THREE.Clock();
    let frameId: number;

    const tick = () => {
      const delta = clock.getDelta();
      const time = clock.getElapsedTime();

      // Retrieve reactive variables securely
      const speedScale = paramsRef.current.currentScale;
      const currentMode = cameraModeRef.current;
      const environmentAtmosphere = paramsRef.current.lightingTime;

      // Sync active entity population in real-time
      syncBiomeEntities();

      // Sway sunshaft groups smoothly
      sunShaftGroup.position.x = Math.sin(time * 0.4) * 8;
      sunShaftGroup.position.z = Math.cos(time * 0.3) * 6;
      shafts.forEach((shaft, idx) => {
        (shaft.material as THREE.MeshBasicMaterial).opacity = (0.05 + Math.sin(time + idx) * 0.05) * (paramsRef.current.showCaustics ? 1.0 : 0.0);
      });

      // Ambient swaying for sea coral plants
      spawnCoralsSwayInfo.forEach((item) => {
        const sway = Math.sin(time * item.speed + item.phase) * 0.08;
        item.group.rotation.z = sway;
        item.group.rotation.x = sway * 0.5;
      });

      // Jointed physics-like kinetic sway propagating up the kelp trees
      spawnKelpSwayInfo.forEach((kelp) => {
        const baseSway = Math.sin(time * kelp.speed + kelp.phase) * 0.05 * (paramsRef.current.currentScale > 0 ? paramsRef.current.currentScale : 0.2);
        let swayScale = baseSway;
        kelp.joints.forEach((joint, idx) => {
          // Progressively delay the sway to simulate underwater currents flowing through leaves
          joint.rotation.z = Math.sin(time * kelp.speed + kelp.phase - idx * 0.45) * swayScale;
          joint.rotation.x = Math.cos(time * kelp.speed + kelp.phase - idx * 0.3) * (swayScale * 0.3);
          swayScale *= 1.25; // whipping gets more pronounced at the tips
        });
      });

      // --- ANIMATE PULSATING ANEMONES ---
      spawnAnemonesSwayInfo.forEach((anemone) => {
        const pulse = 1.0 + Math.sin(time * anemone.speed + anemone.phase) * 0.15;
        const speedScale = paramsRef.current.currentScale > 0 ? paramsRef.current.currentScale : 0.2;
        const scaleVal = anemone.baseScale * (1.0 + (pulse - 1.0) * speedScale);
        // Anemone squashes and bulges realistically as it expands
        anemone.group.scale.set(scaleVal, scaleVal * (1.0 - (pulse - 1.0) * 0.35), scaleVal);
      });

      // --- ANIMATE COOPERATIVE MINNOWS SCHOOLDRIFT ---
      const schoolTime = time * 0.42;
      const schoolScale = paramsRef.current.currentScale > 0 ? paramsRef.current.currentScale : 0.2;
      // Figures-of-eight path looping around the marine aquarium space
      const schoolRadiusX = 55;
      const schoolRadiusZ = 50;
      const schoolX = Math.sin(schoolTime * schoolScale) * schoolRadiusX;
      const schoolZ = Math.sin(schoolTime * 2 * schoolScale) * (schoolRadiusZ / 2);
      const schoolY = Math.cos(schoolTime * 1.5 * schoolScale) * 8 - 4;

      minnowsData.forEach((minnow, idx) => {
        const subAngle = schoolTime * 2.0 * minnow.speedOffset * schoolScale + minnow.phase;
        const offsetR = 2.0 + minnow.radiusOffset;
        
        const targetX = schoolX + Math.cos(subAngle) * offsetR;
        const targetZ = schoolZ + Math.sin(subAngle) * offsetR;
        const targetY = schoolY + minnow.heightOffset + Math.sin(subAngle + idx) * 0.8;

        const mPos = minnow.mesh.position;
        const oldPos = mPos.clone();
        mPos.lerp(new THREE.Vector3(targetX, targetY, targetZ), 0.15);

        const heading = new THREE.Vector3().subVectors(mPos, oldPos);
        if (heading.lengthSq() > 0.0001) {
          heading.normalize();
          const angleY = Math.atan2(heading.x, heading.z);
          minnow.mesh.rotation.y = angleY;
          // Shimming tail wiggle action (faster than school period)
          minnow.mesh.rotation.y += Math.sin(time * 12 + idx) * 0.12 * schoolScale;
          
          const pitch = Math.asin(heading.y);
          minnow.mesh.rotation.x = -pitch;
        }
      });

      // --- ANIMATE OVERHEAD OCEAN CANOPY WATER SURFACE ---
      const waterPos = waterGeometry.attributes.position;
      const waveTime = time * 0.95;
      for (let i = 0; i < waterPos.count; i++) {
        const u = waterPos.getX(i);
        const v = waterPos.getY(i);
        // Multi-sinusoidal waves create realistic, flat-shaded low-poly ripples above
        const waveZ = Math.sin(u * 0.08 + waveTime) * Math.cos(v * 0.08 + waveTime) * 1.1 + 
                      Math.sin((u + v) * 0.035 - waveTime * 0.4) * 0.5;
        waterPos.setZ(i, waveZ);
      }
      waterGeometry.computeVertexNormals();
      waterGeometry.attributes.position.needsUpdate = true;

      // --- ANIMATE SHIFTING CAUSTICS COLOR ON SAND BED ---
      if (paramsRef.current.showCaustics) {
        const colorAttr = sandGeometry.attributes.color;
        const posAttr = sandGeometry.attributes.position;
        const sandTime = time * 0.95;
        const sandCount = posAttr.count;

        for (let i = 0; i < sandCount; i++) {
          const vx = posAttr.getX(i);
          const vy = posAttr.getY(i);

          // Multi-sinusoidal interference patterns for natural water refraction caustics
          const wave1 = Math.sin(vx * 0.07 + sandTime) * Math.cos(vy * 0.07 + sandTime);
          const wave2 = Math.sin(vx * 0.14 - sandTime * 1.3) * Math.sin(vy * 0.14 + sandTime * 1.1);
          const cPower = Math.max(0, (wave1 + wave2) * 0.5);

          // Interpolate between deep sand slate-navy and beautiful glowing cyan hot spots
          const baseR = 0.11, baseG = 0.22, baseB = 0.30;
          const hotR = 0.02, hotG = 0.72, hotB = 0.85;

          const r = THREE.MathUtils.lerp(baseR, hotR, cPower * 0.85);
          const g = THREE.MathUtils.lerp(baseG, hotG, cPower * 0.85);
          const b = THREE.MathUtils.lerp(baseB, hotB, cPower * 0.85);

          colorAttr.setXYZ(i, r, g, b);
        }
        colorAttr.needsUpdate = true;
      }

      // Move oxygen bubbles column
      const positions = bubbleParticles.geometry.attributes.position.array as Float32Array;
      const bubbleCountInternal = positions.length / 3;
      for (let i = 0; i < bubbleCountInternal; i++) {
        // Bubbles rise
        positions[i * 3 + 1] += bubbleSpeeds[i] * 0.08 * (speedScale > 0 ? speedScale : 0.2);
        
        // Horizontal drift
        positions[i * 3] += Math.sin(time + i) * 0.01;

        // If bubbles exit top dome, wrap around sand
        if (positions[i * 3 + 1] > BOUNDS.height / 2 - 2) {
          positions[i * 3 + 1] = -BOUNDS.height / 2 + 1;
          positions[i * 3] = (Math.random() - 0.5) * BOUNDS.width * 2;
          positions[i * 3 + 2] = (Math.random() - 0.5) * BOUNDS.depth * 2;
        }
      }
      bubbleParticles.geometry.attributes.position.needsUpdate = true;
      bubbleParticles.visible = paramsRef.current.showBubbles;

      // Move plankton / Marine Snow particles column
      const planktonPosArr = planktonParticles.geometry.attributes.position.array as Float32Array;
      const planktonCountInternal = planktonPosArr.length / 3;
      for (let i = 0; i < planktonCountInternal; i++) {
        // Drift downwards
        planktonPosArr[i * 3 + 1] -= planktonSpeeds[i] * delta * 2.0 * (speedScale > 0 ? speedScale : 0.2);
        
        // Soft wave sway
        planktonPosArr[i * 3] += Math.sin(time * 0.4 + i) * 0.015;
        planktonPosArr[i * 3 + 2] += Math.cos(time * 0.3 + i) * 0.015;

        // Wrap around top dome
        if (planktonPosArr[i * 3 + 1] < -BOUNDS.height / 2) {
          planktonPosArr[i * 3 + 1] = BOUNDS.height / 2;
          planktonPosArr[i * 3] = (Math.random() - 0.5) * BOUNDS.width * 2;
          planktonPosArr[i * 3 + 2] = (Math.random() - 0.5) * BOUNDS.depth * 2;
        }
      }
      planktonParticles.geometry.attributes.position.needsUpdate = true;
      planktonParticles.visible = paramsRef.current.showBubbles; // align with show particles option

      // --- ANIMATE FOOD PARTICLES & HARVESTING ---
      for (let f = foodParticles.length - 1; f >= 0; f--) {
        const food = foodParticles[f];
        // Food sinks
        if (food.position.y > food.targetY) {
          food.position.y -= delta * 3.5 * speedScale;
          // Spiral down
          food.mesh.rotation.y += delta * 1.5;
          food.mesh.rotation.x += delta * 0.8;
        } else {
          // Sits on sand for a while then dissolves
          food.mesh.scale.multiplyScalar(0.98);
          if (food.mesh.scale.x < 0.05) {
            scene.remove(food.mesh);
            food.mesh.geometry.dispose();
            (food.mesh.material as THREE.Material).dispose();
            foodParticles.splice(f, 1);
          }
        }
      }

      // --- ATMOSPHERE LIGHT & FOG SHADER TUNING ---
      const tgtFogColor = getFogColor(environmentAtmosphere);
      const curFogColor = (scene.background as THREE.Color);
      curFogColor.lerp(new THREE.Color(tgtFogColor), 0.05);
      (scene.fog as THREE.FogExp2).color.lerp(new THREE.Color(tgtFogColor), 0.05);

      // Adjust directional sun intensity & color
      if (environmentAtmosphere === 'midday') {
        sunLight.color.setHex(0xd9f2ff);
        sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, paramsRef.current.waterClarity * 1.4, 0.05);
        ambientLight.color.setHex(0xbce7ff);
        ambientLight.intensity = THREE.MathUtils.lerp(ambientLight.intensity, 0.4, 0.05);
        causticSpot.intensity = THREE.MathUtils.lerp(causticSpot.intensity, 3, 0.05);
      } else if (environmentAtmosphere === 'sunset') {
        sunLight.color.setHex(0xfeb788);
        sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, paramsRef.current.waterClarity * 0.8, 0.05);
        ambientLight.color.setHex(0x5a315e);
        ambientLight.intensity = THREE.MathUtils.lerp(ambientLight.intensity, 0.3, 0.05);
        causticSpot.intensity = THREE.MathUtils.lerp(causticSpot.intensity, 1.5, 0.05);
      } else { // deepsea bioluminescence
        sunLight.color.setHex(0x0284c7);
        sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, 0.15, 0.05);
        ambientLight.color.setHex(0x062f4f);
        ambientLight.intensity = THREE.MathUtils.lerp(ambientLight.intensity, 0.12, 0.05);
        causticSpot.color.setHex(0x00ffcc);
        causticSpot.intensity = THREE.MathUtils.lerp(causticSpot.intensity, 5, 0.05);
      }

      // --- UPDATE FISH/ENTITY SWIM ALGORITHMS ---
      entities.forEach((entity) => {
        // Update swimming loop phase
        const speedMultiplier = speedScale;
        entity.swimCycle += delta * entity.swimSpeed * 4 * speedMultiplier;

        const swimPos = entity.group.position;
        const swimVel = entity.velocity;

        // Perform kinematics (Avoid calculation if speed is zero)
        if (speedMultiplier > 0) {
          
          // 1. SCHOOLING FISH / BOIDS BEHAVIORS FOR SMALL FISH (TANG)
          if (entity.type === 'tang') {
            const escapeForce = new THREE.Vector3();
            const foodForce = new THREE.Vector3();

            // SENSE SHARKS AND RUN AWAY!
            const predators = entities.filter(e => e.type === 'shark');
            predators.forEach((sh) => {
              const dist = swimPos.distanceTo(sh.group.position);
              if (dist < 18) {
                // Scatter force pointing away
                const dir = new THREE.Vector3().subVectors(swimPos, sh.group.position).normalize();
                escapeForce.add(dir.multiplyScalar(6.0 / (dist + 1))); // violent scatter
              }
            });

            // TARGET FOOD PARTICLES FALLING IN WATER
            if (foodParticles.length > 0) {
              // Find closest food
              let closestFood: FoodParticle | null = null;
              let minDist = 40;
              foodParticles.forEach((fp) => {
                const dist = swimPos.distanceTo(fp.position);
                if (dist < minDist) {
                  minDist = dist;
                  closestFood = fp;
                }
              });

              if (closestFood) {
                const targetFood: FoodParticle = closestFood;
                const dirToFood = new THREE.Vector3().subVectors(targetFood.position, swimPos).normalize();
                foodForce.add(dirToFood.multiplyScalar(1.5));

                // If tang is extremely close to food particle, consume it!
                if (minDist < 1.6) {
                  // Eliminate food particle
                  const foodIdx = foodParticles.findIndex(fPart => fPart.id === targetFood.id);
                  if (foodIdx !== -1) {
                    scene.remove(targetFood.mesh);
                    targetFood.mesh.geometry.dispose();
                    (targetFood.mesh.material as THREE.Material).dispose();
                    foodParticles.splice(foodIdx, 1);

                    // Re-trigger visual pop scales for feeding fish
                    entity.group.scale.set(1.4, 1.4, 1.4);
                  }
                }
              }
            }

            // Normal fish alignment, cohesion, separation (simplified boids)
            const cohesionCenter = new THREE.Vector3();
            let cohesionCount = 0;
            const separationForce = new THREE.Vector3();

            entities.forEach((other) => {
              if (other.type === 'tang' && other.id !== entity.id) {
                const innerDist = swimPos.distanceTo(other.group.position);
                if (innerDist < 8) {
                  cohesionCenter.add(other.group.position);
                  cohesionCount++;

                  if (innerDist < 2.5) {
                    const sepDir = new THREE.Vector3().subVectors(swimPos, other.group.position).normalize();
                    separationForce.add(sepDir.multiplyScalar(0.8 / (innerDist + 0.1)));
                  }
                }
              }
            });

            if (cohesionCount > 0) {
              cohesionCenter.divideScalar(cohesionCount);
              const cohesionForce = new THREE.Vector3().subVectors(cohesionCenter, swimPos).normalize().multiplyScalar(0.12);
              swimVel.add(cohesionForce);
            }

            swimVel.add(separationForce);
            swimVel.add(escapeForce);
            swimVel.add(foodForce);

            // Cap the speed to keep simulation beautiful
            const currentSpeedVal = swimVel.length();
            if (currentSpeedVal > 3.2) {
              swimVel.normalize().multiplyScalar(3.2);
            } else if (currentSpeedVal < 0.6) {
              swimVel.normalize().multiplyScalar(0.6);
            }
          }

          // 2. SEA TURTLES OR SHARKS TARGETING FOOD TOO
          if (entity.type === 'turtle') {
            if (foodParticles.length > 0) {
              let minDist = 30;
              let target: FoodParticle | null = null;
              foodParticles.forEach((fp) => {
                const dist = swimPos.distanceTo(fp.position);
                if (dist < minDist) {
                  minDist = dist;
                  target = fp;
                }
              });

              if (target) {
                const tgt: FoodParticle = target;
                const dir = new THREE.Vector3().subVectors(tgt.position, swimPos).normalize();
                swimVel.lerp(dir, 0.05);
              }
            }
          }

          // Bound enforcement (Smooth elastic rebound inside tank borders)
          const limitX = BOUNDS.width - 8;
          const limitY = BOUNDS.height / 2 - 5;
          const limitZ = BOUNDS.depth - 8;

          if (Math.abs(swimPos.x) > limitX) {
            swimVel.x -= Math.sign(swimPos.x) * 0.18;
          }
          if (swimPos.y > limitY) {
            swimVel.y -= 0.1;
          } else if (swimPos.y < -limitY) {
            swimVel.y += 0.1;
          }
          if (Math.abs(swimPos.z) > limitZ) {
            swimVel.z -= Math.sign(swimPos.z) * 0.18;
          }

          // Apply velocity vector to position
          swimPos.addScaledVector(swimVel, delta * 3 * speedMultiplier);

          // Rotate model targeting heading direction
          if (swimVel.lengthSq() > 0.01) {
            // Calculate flat yaw rotation
            const yaw = Math.atan2(swimVel.x, swimVel.z);
            // Squish extreme vertical pitch rotation
            const pitch = Math.max(-0.5, Math.min(0.5, -swimVel.y / 2));
            
            // Lerp rotation smoothly
            const targetRot = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw + Math.PI, 0));
            entity.group.quaternion.slerp(targetRot, 0.05);
          }
        }

        // --- PROC BIOLOGY SUB-ANIMATIONS ---
        const scaleFactor = entity.group.userData.scaleFactor || 1.0;
        entity.group.scale.lerp(new THREE.Vector3(scaleFactor, scaleFactor, scaleFactor), 0.05);

        // Ambient ocean caustics shimmer on animal backs!
        if (paramsRef.current.showCaustics) {
          const cIntensity = Math.max(0, Math.sin(entity.group.position.x * 0.12 + time * 1.5) * Math.cos(entity.group.position.z * 0.12 + time * 1.5));
          entity.group.traverse((child) => {
            if (child instanceof THREE.Mesh && child.material && 'emissive' in child.material) {
              const baseEmissive = child.userData.baseEmissive || new THREE.Color(0, 0, 0);
              if (!child.userData.baseEmissive) {
                child.userData.baseEmissive = child.material.emissive.clone();
              }
              // Shimmer is brighter near the surface of the aquarium
              const depthFactor = Math.max(0.1, Math.min(1.0, (entity.group.position.y + BOUNDS.height / 2) / BOUNDS.height));
              const causticGlow = new THREE.Color(0x0e7490).multiplyScalar(cIntensity * 0.4 * depthFactor);
              (child.material as THREE.MeshPhongMaterial).emissive.copy(baseEmissive).add(causticGlow);
            }
          });
        } else {
          // Reset emissive
          entity.group.traverse((child) => {
            if (child instanceof THREE.Mesh && child.material && 'emissive' in child.material) {
              const baseEmissive = child.userData.baseEmissive;
              if (baseEmissive) {
                (child.material as THREE.MeshPhongMaterial).emissive.copy(baseEmissive);
              }
            }
          });
        }

        // A. Shark Body Undulation (slithering double-jointed speed wave)
        if (entity.type === 'shark') {
          const midPivot = entity.group.userData.midPivot;
          const tailPivot = entity.group.userData.tailPivot;
          if (midPivot) {
            midPivot.rotation.y = Math.sin(entity.swimCycle * 1.5) * 0.16;
          }
          if (tailPivot) {
            tailPivot.rotation.y = Math.sin(entity.swimCycle * 1.5 - 0.6) * 0.28;
          }
        }

        // B. Blue Tang tail wiggle (Fast, energetic vibrating speed)
        if (entity.type === 'tang') {
          const tailPivot = entity.group.userData.tailPivot;
          if (tailPivot) {
            tailPivot.rotation.y = Math.sin(entity.swimCycle * 2.8) * 0.45;
          }
        }

        // C. Manta Ray waves propagating through segment joints (Perfect flowing undulation)
        if (entity.type === 'manta') {
          const lW1 = entity.group.userData.lWing1;
          const lW2 = entity.group.userData.lWing2;
          const lW3 = entity.group.userData.lWing3;
          const rW1 = entity.group.userData.rWing1;
          const rW2 = entity.group.userData.rWing2;
          const rW3 = entity.group.userData.rWing3;
          
          const flapSpeed = 0.9;
          const wave = Math.sin(entity.swimCycle * flapSpeed) * 0.24;
          const waveLag1 = Math.sin(entity.swimCycle * flapSpeed - 0.4) * 0.20;
          const waveLag2 = Math.sin(entity.swimCycle * flapSpeed - 0.8) * 0.16;

          if (lW1) lW1.rotation.z = wave;
          if (lW2) lW2.rotation.z = waveLag1;
          if (lW3) lW3.rotation.z = waveLag2;

          if (rW1) rW1.rotation.z = -wave;
          if (rW2) rW2.rotation.z = -waveLag1;
          if (rW3) rW3.rotation.z = -waveLag2;

          // Small rise and fall matching flappings
          entity.group.position.y += Math.sin(entity.swimCycle * flapSpeed) * 0.016 * speedMultiplier;
        }

        // D. Sea Turtle double flippers rowing and head bobs (Realistic swimming)
        if (entity.type === 'turtle') {
          const fR = entity.group.userData.flipperR;
          const fL = entity.group.userData.flipperL;
          const bR = entity.group.userData.backFlipperR;
          const bL = entity.group.userData.backFlipperL;
          const tHead = entity.group.userData.head;

          const stroke = Math.sin(entity.swimCycle * 0.65) * 0.42;
          const strokeLag = Math.sin(entity.swimCycle * 0.65 - 0.5) * 0.22;

          if (fR) {
            fR.rotation.z = stroke + 0.15;
            fR.rotation.x = -stroke * 0.25;
            fR.rotation.y = -stroke * 0.15;
          }
          if (fL) {
            fL.rotation.z = -stroke - 0.15;
            fL.rotation.x = -stroke * 0.25;
            fL.rotation.y = stroke * 0.15;
          }
          if (bR) {
            bR.rotation.z = strokeLag + 0.05;
          }
          if (bL) {
            bL.rotation.z = -strokeLag - 0.05;
          }
          if (tHead) {
            // Breathing head bob upwards
            tHead.rotation.x = Math.sin(entity.swimCycle * 0.65) * 0.08;
            tHead.position.y = 0.15 + Math.sin(entity.swimCycle * 0.65) * 0.05;
          }
        }

        // E. Jellyfish core pulsing (Transparent bell contraction & oral arm waves)
        if (entity.type === 'jellyfish') {
          const bell = entity.group.userData.bell;
          const tentacles = entity.group.userData.tentacles;
          const oralArms = entity.group.userData.oralArms;
          
          // Jelly pulse cycle: fast squeeze up, slow drift down
          const pulsePhase = entity.swimCycle % (Math.PI * 2);
          let scaleX = 1.0;
          let scaleY = 1.0;

          if (pulsePhase < Math.PI * 0.6) {
            // Squeeze thrust phase!
            const ratio = pulsePhase / (Math.PI * 0.6);
            scaleY = 1.25 - ratio * 0.4;
            scaleX = 0.8 + ratio * 0.35;
            // Push jellyfish upward via velocity
            if (speedMultiplier > 0) {
              entity.group.position.y += delta * 1.65 * speedMultiplier;
            }
          } else {
            // Relax drift phase
            const ratio = (pulsePhase - Math.PI * 0.6) / (Math.PI * 1.4);
            scaleY = 0.85 + ratio * 0.15;
            scaleX = 1.15 - ratio * 0.15;
            if (speedMultiplier > 0) {
              entity.group.position.y -= delta * 0.48 * speedMultiplier;
            }
          }

          if (bell) {
            bell.scale.set(scaleX, scaleY, scaleX);
          }

          // Thin margin tentacles sway (sinusoidal lag chains)
          if (tentacles) {
            tentacles.forEach((tentPivot: THREE.Group, tIdx: number) => {
              let curPivot: THREE.Object3D | null = tentPivot;
              let waveOffset = 0;
              while (curPivot && curPivot.children.length > 0) {
                const mesh = curPivot.children[0] as THREE.Mesh;
                mesh.rotation.z = Math.sin(entity.swimCycle * 0.8 + waveOffset + tIdx) * 0.15;
                mesh.rotation.x = Math.cos(entity.swimCycle * 0.8 + waveOffset + tIdx) * 0.08;
                
                // Advance inside nested hierarchy
                if (mesh.children.length > 0) {
                  curPivot = mesh.children[0] as THREE.Group;
                } else {
                  curPivot = null;
                }
                waveOffset += 0.35;
              }
            });
          }

          // Thick central Oral Arms sway (smooth, delayed, elegant ripples)
          if (oralArms) {
            oralArms.forEach((armPivot: THREE.Group, aIdx: number) => {
              let curPivot: THREE.Object3D | null = armPivot;
              let waveOffset = 0;
              while (curPivot && curPivot.children.length > 0) {
                const mesh = curPivot.children[0] as THREE.Mesh;
                mesh.rotation.z = Math.sin(entity.swimCycle * 0.55 + waveOffset + aIdx) * 0.22;
                mesh.rotation.x = Math.cos(entity.swimCycle * 0.55 + waveOffset + aIdx) * 0.14;
                
                // Advance inside nested hierarchy
                if (mesh.children.length > 0) {
                  curPivot = mesh.children[0] as THREE.Group;
                } else {
                  curPivot = null;
                }
                waveOffset += 0.45;
              }
            });
          }
        }
      });

      // --- OBSERVATIONAL TRACKING CAMERAS LOGIC ---
      if (currentMode === 'cinematic') {
        controls.enabled = false;
        // Slow rotation around aquarium dome structure
        const radius = 64;
        const camY = 16 + Math.sin(time * 0.15) * 6;
        const rotSpeed = time * 0.04;
        
        const tgtCamPos = new THREE.Vector3(
          Math.sin(rotSpeed) * radius,
          camY,
          Math.cos(rotSpeed) * radius
        );
        camera.position.lerp(tgtCamPos, 0.03);
        
        // Track whichever animal is currently highlighted, else scene center
        const highlightSpecies = selectedSpeciesRef.current;
        const targetEnt = entities.find(e => e.type === highlightSpecies);
        if (targetEnt) {
          controls.target.lerp(targetEnt.group.position, 0.05);
          currentTrackingTargetPos.copy(targetEnt.group.position);
        } else {
          controls.target.lerp(new THREE.Vector3(0, 5, 0), 0.05);
          currentTrackingTargetPos.set(0, 5, 0);
        }
      } 
      else if (currentMode === 'orbit') {
        controls.enabled = true;
        // User has full mouse/touch joystick authority
        controls.update();
      } 
      else if (currentMode === 'aquarium') {
        controls.enabled = false;
        // Lock to classic glass window pane perspective
        const glassFront = new THREE.Vector3(0, 6, 75);
        camera.position.lerp(glassFront, 0.04);
        controls.target.lerp(new THREE.Vector3(0, 1, 0), 0.04);
        currentTrackingTargetPos.set(0, 1, 0);
      }
      else {
        // Target tracking mode: follow shark, tang, manta, jellyfish, or turtle
        const targetSpecies: SpeciesId = currentMode as SpeciesId;
        
        // Match already tracked individual, or seek details of a new random candidate
        let isNewSelection = false;
        let activeItem = entities.find(e => e.id === trackedEntityIdRef.current && e.type === targetSpecies);
        if (!activeItem) {
          const candidates = entities.filter(e => e.type === targetSpecies);
          if (candidates.length > 0) {
            const randomIdx = Math.floor(Math.random() * candidates.length);
            activeItem = candidates[randomIdx];
            trackedEntityIdRef.current = activeItem.id;
            isNewSelection = true;
          }
        }

        if (activeItem) {
          const leaderPos = activeItem.group.position;
          const leaderVel = activeItem.velocity.clone().normalize();
          currentTrackingTargetPos.copy(leaderPos);

          if (isNewSelection) {
            // Camera floats behind creature looking forward
            let offsetDist = 12;
            let heightOffset = 4;
            
            if (targetSpecies === 'shark') {
              offsetDist = 17;
              heightOffset = 5;
            } else if (targetSpecies === 'manta') {
              offsetDist = 14;
              heightOffset = 4.5;
            } else if (targetSpecies === 'turtle') {
              offsetDist = 10;
              heightOffset = 3.5;
            } else if (targetSpecies === 'tang') {
              offsetDist = 5.5;
              heightOffset = 1.8;
            } else if (targetSpecies === 'jellyfish') {
              offsetDist = 7.0;
              heightOffset = 2.0;
            }

            const camTgt = new THREE.Vector3()
              .copy(leaderPos)
              .addScaledVector(leaderVel, -offsetDist); // behind
            camTgt.y += heightOffset; // above

            // Instant, glitch-free snap focus!
            camera.position.copy(camTgt);
            controls.target.copy(leaderPos);
            controls.enabled = true;
            controls.update();
          } else {
            // Calculate shift delta to follow creature dynamically without interrupting OrbitControls input
            const targetDelta = new THREE.Vector3().subVectors(leaderPos, controls.target);
            camera.position.add(targetDelta);
            controls.target.copy(leaderPos);
            controls.enabled = true;
            controls.update();
          }
        } else {
          // Fall back to cinematic if track species doesn't exist
          cameraModeRef.current = 'cinematic';
          currentTrackingTargetPos.set(0, 5, 0);
        }
      }

      // Render updated context
      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);

    // --- CLEAN UP HOOK ---
    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      controls.dispose();

      // Exhaustively dispose geometry & material memories
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) {
            object.material.forEach((mat) => mat.dispose());
          } else {
            object.material.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, [onSelectSpecies]); // Re-initialize only if tracking callbacks evolve

  return (
    <div ref={mountRef} className="w-full h-full relative overflow-hidden" onClick={handleCanvasClick}>
      <canvas ref={canvasRef} className="w-full h-full block cursor-crosshair select-none bg-slate-950" />
      
      {/* Dynamic feeding indicator overlay */}
      <div className="absolute top-22 left-1/2 transform -translate-x-1/2 pointer-events-none bg-slate-900/70 border border-white/10 px-4 py-1.5 rounded-full backdrop-blur-md shadow-md text-xs font-mono text-cyan-400/90 whitespace-nowrap animate-pulse flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
        Tap sand floor to release interactive fish feed
      </div>
    </div>
  );
}

// Helpers for lighting presets
function getFogColor(lightingTime: 'midday' | 'sunset' | 'deepsea'): number {
  switch (lightingTime) {
    case 'midday': return 0x071b2d;  // Deep crisp navy
    case 'sunset': return 0x140a1d;  // Purple-indigo twilight
    case 'deepsea': return 0x01030a; // Jet abyssal black
  }
}
