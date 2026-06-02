import { useState } from 'react';
import type { SpeciesConfig, SpeciesId, CameraMode, SimulationParams } from './types';
import AquariumCanvas from './components/AquariumCanvas';
import MarineHUD from './components/MarineHUD';

const SPECIES_CONFIGS: SpeciesConfig[] = [
  {
    id: 'shark',
    name: 'Blacktip Reef Shark',
    scientificName: 'Carcharhinus melanopterus',
    color: '#64748b', // Slate Gray
    approxSize: '1.6m - 2.0m',
    depthRange: '5m - 30m',
    conservationStatus: 'Vulnerable',
    facts: [
      'Features distinctive black tips on its dorsal and caudal fin lobes.',
      'Requires continuous movement for breathing via obligate ram ventilation.',
      'Utilizes ampullae of Lorenzini to detect tiny bio-electrical currents from prey.'
    ],
    baseSpeed: 0.5,
    maxSpeed: 1.2,
    baseCount: 2,
    maxCount: 4,
  },
  {
    id: 'tang',
    name: 'Blue Tang Fish',
    scientificName: 'Paracanthurus hepatus',
    color: '#3b82f6', // Vivid Blue
    approxSize: '25cm - 31cm',
    depthRange: '2m - 40m',
    conservationStatus: 'Least Concern',
    facts: [
      'Grows an intensely vibrant royal blue body with neon yellow caudal feathers.',
      'Serves as an essential coral reef physical groomer by eating competitive algae.',
      'Deploys scalpel-sharp caudal spines on its tail as a physical self-defense mechanism.'
    ],
    baseSpeed: 1.8,
    maxSpeed: 3.6,
    baseCount: 28,
    maxCount: 45,
  },
  {
    id: 'manta',
    name: 'Majestic Manta Ray',
    scientificName: 'Mobula alfredi',
    color: '#1e293b', // Deep charcoal
    approxSize: '3.5m - 5.5m wingspan',
    depthRange: '0m - 120m',
    conservationStatus: 'Vulnerable',
    facts: [
      'Holds the highest brain-to-body weight ratio among all cold-blooded fish.',
      'Filters zooplankton gracefully through its cephalic horns using double-side gills.',
      'Capable of swimming up to 24 km/h and performs spectacular breaches out of the water.'
    ],
    baseSpeed: 0.4,
    maxSpeed: 0.9,
    baseCount: 1,
    maxCount: 3,
  },
  {
    id: 'jellyfish',
    name: 'Moon Jellyfish',
    scientificName: 'Aurelia aurita',
    color: '#f472b6', // Bioluminescent pink
    approxSize: '25cm - 40cm',
    depthRange: '0m - 1000m',
    conservationStatus: 'Least Concern',
    facts: [
      'Composed of 95% water and thrives completely without a heart, blood, or brain.',
      'Propels its translucent body through rhythmic, undulating muscle contractions.',
      'Uses soft trailing tentacles equipped with cnidocytes to capture micro-plankton.'
    ],
    baseSpeed: 0.2,
    maxSpeed: 0.4,
    baseCount: 6,
    maxCount: 15,
  },
  {
    id: 'turtle',
    name: 'Green Sea Turtle',
    scientificName: 'Chelonia mydas',
    color: '#15803d', // Olive Shell Green
    approxSize: '1.0m - 1.2m',
    depthRange: '0m - 50m',
    conservationStatus: 'Endangered',
    facts: [
      'Navigates across boundless oceanic paths using sensitivity to Earth’s magnetic field.',
      'Can reduce their heart rate to hold their breath for up to 5 hours underwater.',
      'Primary ocean lawnmower of seagrass, which keeps marine flower meadows healthy.'
    ],
    baseSpeed: 0.3,
    maxSpeed: 0.7,
    baseCount: 2,
    maxCount: 4,
  }
];

export default function App() {
  const [counts, setCounts] = useState<Record<SpeciesId, number>>({
    shark: 2,
    tang: 24,
    manta: 1,
    jellyfish: 6,
    turtle: 1,
  });

  const [cameraMode, setCameraMode] = useState<CameraMode>('cinematic');
  const [selectedSpecies, setSelectedSpecies] = useState<SpeciesId>('shark');
  const [selectionTrigger, setSelectionTrigger] = useState(0);
  const [params, setParams] = useState<SimulationParams>({
    waterClarity: 0.85,
    lightingTime: 'midday',
    currentScale: 1.0,
    showBubbles: true,
    showCaustics: true,
  });

  const handleCountChange = (speciesId: SpeciesId, newValue: number) => {
    setCounts((prev) => ({
      ...prev,
      [speciesId]: newValue,
    }));
  };

  const handleParamsChange = (newParams: Partial<SimulationParams>) => {
    setParams((prev) => ({
      ...prev,
      ...newParams,
    }));
  };

  const handleCameraChange = (newMode: CameraMode) => {
    setCameraMode(newMode);
    // If the camera is set to track an animal, sync the active selection tab
    const speciesMatch: Record<string, SpeciesId> = { 
      shark: 'shark', 
      tang: 'tang',
      manta: 'manta', 
      jellyfish: 'jellyfish', 
      turtle: 'turtle' 
    };
    if (speciesMatch[newMode]) {
      setSelectedSpecies(speciesMatch[newMode]);
    }
    setSelectionTrigger(prev => prev + 1);
  };

  const handleSelectSpecies = (id: SpeciesId) => {
    setSelectedSpecies(id);
    setCameraMode(id as any); // Automatically track the selected species
    setSelectionTrigger(prev => prev + 1);
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans">
      {/* 3D WebGL Canvas Layer */}
      <AquariumCanvas
        counts={counts}
        cameraMode={cameraMode}
        params={params}
        selectedSpecies={selectedSpecies}
        selectionTrigger={selectionTrigger}
        onSelectSpecies={handleSelectSpecies}
        onCameraModeChange={handleCameraChange}
      />

      {/* Floating HUD Interface Layer */}
      <MarineHUD
        speciesConfigs={SPECIES_CONFIGS}
        counts={counts}
        onCountChange={handleCountChange}
        cameraMode={cameraMode}
        onCameraChange={handleCameraChange}
        params={params}
        onParamsChange={handleParamsChange}
        selectedSpecies={selectedSpecies}
        onSelectSpecies={handleSelectSpecies}
      />
    </main>
  );
}
