export type SpeciesId = 'shark' | 'tang' | 'manta' | 'jellyfish' | 'turtle';

export interface SpeciesConfig {
  id: SpeciesId;
  name: string;
  scientificName: string;
  color: string;
  approxSize: string;
  depthRange: string;
  conservationStatus: 'Least Concern' | 'Vulnerable' | 'Endangered' | 'Critically Endangered';
  facts: string[];
  baseSpeed: number;
  maxSpeed: number;
  baseCount: number;
  maxCount: number;
}

export type CameraMode = 'cinematic' | 'orbit' | 'shark' | 'tang' | 'manta' | 'jellyfish' | 'turtle' | 'aquarium';

export interface SimulationParams {
  waterClarity: number; // 0 (murky) to 1 (crystal clear)
  lightingTime: 'midday' | 'sunset' | 'deepsea'; // determines colors and light intensity
  currentScale: number; // overall animation speed scale
  showBubbles: boolean;
  showCaustics: boolean;
}

export interface MarineCreatureState {
  id: string;
  type: SpeciesId;
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  scale: number;
}
