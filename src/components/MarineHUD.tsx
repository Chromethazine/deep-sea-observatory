import { useState, useId } from 'react';
import { 
  Compass, Eye, Droplet, Sun, Wind, ChevronRight,
  Sparkles, Info, Users, Plus, Minus, ArrowRight, Anchor, Heart, 
  Map, Moon, Play, Pause, Camera
} from 'lucide-react';
import type { SpeciesConfig, SpeciesId, CameraMode, SimulationParams } from '../types';

interface MarineHUDProps {
  speciesConfigs: SpeciesConfig[];
  counts: Record<SpeciesId, number>;
  onCountChange: (id: SpeciesId, value: number) => void;
  cameraMode: CameraMode;
  onCameraChange: (mode: CameraMode) => void;
  params: SimulationParams;
  onParamsChange: (params: Partial<SimulationParams>) => void;
  selectedSpecies: SpeciesId;
  onSelectSpecies: (id: SpeciesId) => void;
}

export default function MarineHUD({
  speciesConfigs,
  counts,
  onCountChange,
  cameraMode,
  onCameraChange,
  params,
  onParamsChange,
  selectedSpecies,
  onSelectSpecies,
}: MarineHUDProps) {
  const [activeTab, setActiveTab] = useState<'species' | 'environment' | 'camera'>('species');
  const [isPlaying, setIsPlaying] = useState(true);

  const selectedConfig = speciesConfigs.find(s => s.id === selectedSpecies) || speciesConfigs[0];
  const waterClaritySliderId = useId();
  const simSpeedSliderId = useId();

  const handleTogglePlay = () => {
    const nextPlaying = !isPlaying;
    setIsPlaying(nextPlaying);
    onParamsChange({ currentScale: nextPlaying ? 1.0 : 0.0 });
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Least Concern': return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
      case 'Vulnerable': return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
      case 'Endangered': return 'bg-rose-500/20 text-rose-300 border-rose-500/30';
      default: return 'bg-slate-500/20 text-slate-300 border-slate-500/30';
    }
  };

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-4 md:p-6 z-10 font-sans text-slate-100">
      
      {/* HEADER BAR - Transparent, sleek, brand-like but ultra-humble */}
      <header className="w-full flex justify-between items-center pointer-events-auto bg-slate-950/40 backdrop-blur-md rounded-2xl px-5 py-3 border border-white/10 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-cyan-500/10 border border-cyan-500/30 rounded-lg text-cyan-400">
            <Compass className="w-5 h-5 animate-spin-pulse" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-white flex items-center gap-2">
              Deep Sea Observatory
              <span className="text-[10px] bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 px-1.5 py-0.5 rounded uppercase font-mono tracking-wider">
                3D SIM V1.2
              </span>
            </h1>
            <p className="text-xs text-slate-400">Looping Ecosystem & Interactive Marine Biome</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Pause/Play Simulator */}
          <button
            onClick={handleTogglePlay}
            className="p-2 gap-1.5 flex items-center bg-slate-900/60 hover:bg-slate-800 border border-white/10 rounded-xl text-xs transition duration-200 hover:text-white pointer-events-auto cursor-pointer"
            title={isPlaying ? "Pause Simulation" : "Resume Simulation"}
          >
            {isPlaying ? <Pause className="w-4 h-4 text-cyan-400" /> : <Play className="w-4 h-4 text-emerald-400 fill-emerald-400/20" />}
            <span className="hidden sm:inline font-medium">{isPlaying ? 'Running' : 'Paused'}</span>
          </button>
        </div>
      </header>

      {/* DASHBOARD CONTAINER - Bottom HUD and side Panels */}
      <div className="w-full flex flex-col lg:flex-row gap-4 items-end justify-between mt-auto">
        
        {/* LEFT PANEL: Side Control Card or species catalog */}
        <div className="w-full lg:w-96 pointer-events-auto flex flex-col gap-3">
          
          {/* NAV TABS */}
          <div className="flex bg-slate-950/60 backdrop-blur-md p-1 border border-white/10 rounded-xl w-full">
            <button
              onClick={() => setActiveTab('species')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                activeTab === 'species' 
                  ? 'bg-slate-800 text-cyan-300 border border-white/10 shadow-sm' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              <span>Creatures</span>
            </button>
            <button
              onClick={() => setActiveTab('environment')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                activeTab === 'environment' 
                  ? 'bg-slate-800 text-cyan-300 border border-white/10 shadow-sm' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Droplet className="w-3.5 h-3.5" />
              <span>Ecosystem</span>
            </button>
            <button
              onClick={() => setActiveTab('camera')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                activeTab === 'camera' 
                  ? 'bg-slate-800 text-cyan-300 border border-white/10 shadow-sm' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Camera</span>
            </button>
          </div>

          {/* MAIN PANEL CONTENT */}
          <div className="bg-slate-950/60 backdrop-blur-md border border-white/10 rounded-2xl p-4 shadow-xl max-h-[460px] overflow-y-auto custom-scrollbar flex flex-col gap-4">
            
            {/* SPECIES TAB */}
            {activeTab === 'species' && (
              <div className="flex flex-col gap-3">
                {/* Species list quick toggle */}
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Select Species for Observation</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {speciesConfigs.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => onSelectSpecies(s.id)}
                      className={`py-2 px-1 rounded-xl text-[11px] font-medium border transition-all text-center flex flex-col items-center justify-center gap-1 cursor-pointer ${
                        selectedSpecies === s.id
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40 shadow-inner'
                          : 'bg-slate-900/60 hover:bg-slate-800 border-white/5 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }}></span>
                      <span className="truncate w-full font-mono">{s.name.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>

                <hr className="border-white/5" />

                {/* Species Bio facts */}
                <div>
                  <div className="flex justify-between items-start">
                    <div>
                      <h2 className="text-base font-semibold leading-none text-white">{selectedConfig.name}</h2>
                      <span className="text-xs italic text-cyan-400/80 font-serif leading-tight">{selectedConfig.scientificName}</span>
                    </div>
                    <span className={`text-[10px] border px-2 py-0.5 rounded-full font-bold uppercase tracking-wide ${getStatusColor(selectedConfig.conservationStatus)}`}>
                      {selectedConfig.conservationStatus}
                    </span>
                  </div>

                  {/* Micro stats table */}
                  <div className="grid grid-cols-2 gap-2 mt-3 p-2 bg-slate-900/60 rounded-xl border border-white/5">
                    <div>
                      <span className="text-[10px] text-slate-500 block font-medium">Avg Size</span>
                      <span className="text-xs font-mono font-medium text-slate-200">{selectedConfig.approxSize}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block font-medium">Depth Strata</span>
                      <span className="text-xs font-mono font-medium text-slate-200">{selectedConfig.depthRange}</span>
                    </div>
                  </div>

                  {/* Fact Bullet */}
                  <div className="mt-3 space-y-1.5 text-xs text-slate-300 leading-relaxed font-sans">
                    <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Biological facts</span>
                    {selectedConfig.facts.map((fact, index) => (
                      <p key={index} className="flex gap-2">
                        <span className="text-cyan-400 mt-1 select-none">•</span>
                        <span>{fact}</span>
                      </p>
                    ))}
                  </div>
                </div>

                <hr className="border-white/5" />

                {/* Population count adjustments */}
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Bio-Population</span>
                    <span className="text-xs font-mono text-slate-300">Active Count: <strong className="text-white text-sm">{counts[selectedSpecies]}</strong></span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onCountChange(selectedSpecies, Math.max(0, counts[selectedSpecies] - 1))}
                      disabled={counts[selectedSpecies] <= 0}
                      className="p-1 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 disabled:opacity-30 disabled:hover:bg-slate-900 cursor-pointer transition text-slate-300"
                      title="Decrease density"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onCountChange(selectedSpecies, Math.min(selectedConfig.maxCount, counts[selectedSpecies] + 1))}
                      disabled={counts[selectedSpecies] >= selectedConfig.maxCount}
                      className="p-1 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 disabled:opacity-30 disabled:hover:bg-slate-900 cursor-pointer transition text-slate-300"
                      title="Spawn animal"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ECOSYSTEM / ENVIRONMENT TAB */}
            {activeTab === 'environment' && (
              <div className="flex flex-col gap-4">
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Hydro-Environment Control</span>
                
                {/* Lighting cycle Selection */}
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-400 font-medium">Lighting Atmosphere</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'midday', label: 'Midday', desc: 'Sunny Rays', icon: Sun },
                      { id: 'sunset', label: 'Sunset', desc: 'Warm Glow', icon: Wind },
                      { id: 'deepsea', label: 'Abyss', desc: 'Biochem Glow', icon: Moon }
                    ].map((time) => (
                      <button
                        key={time.id}
                        onClick={() => onParamsChange({ lightingTime: time.id as any })}
                        className={`p-2 rounded-xl border transition-all text-left flex flex-col gap-1 cursor-pointer ${
                          params.lightingTime === time.id
                            ? 'bg-cyan-500/10 text-cyan-300 border-cyan-400/40 shadow-inner'
                            : 'bg-slate-900/60 hover:bg-slate-800 border-white/5 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <time.icon className={`w-4 h-4 ${params.lightingTime === time.id ? 'text-cyan-300' : 'text-slate-400'}`} />
                        <span className="text-xs font-semibold leading-tight">{time.label}</span>
                        <span className="text-[9px] text-slate-500 leading-none">{time.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Clarity slider */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <label htmlFor={waterClaritySliderId} className="text-slate-400 font-medium">Water Clarity & Density</label>
                    <span className="font-mono text-cyan-300">{Math.round(params.waterClarity * 100)}%</span>
                  </div>
                  <input
                    id={waterClaritySliderId}
                    type="range"
                    min="0.1"
                    max="1.0"
                    step="0.05"
                    value={params.waterClarity}
                    onChange={(e) => onParamsChange({ waterClarity: parseFloat(e.target.value) })}
                    className="w-full h-1.5 bg-slate-900 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                  />
                  <div className="flex justify-between text-[9px] text-slate-500 font-mono">
                    <span>Particulate-Heavy</span>
                    <span>Crystal Clear</span>
                  </div>
                </div>

                {/* Simulation Time slider */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <label htmlFor={simSpeedSliderId} className="text-slate-400 font-medium">Oceanic Flow Rate</label>
                    <span className="font-mono text-cyan-300">{params.currentScale.toFixed(1)}x</span>
                  </div>
                  <input
                    id={simSpeedSliderId}
                    type="range"
                    min="0.1"
                    max="2.0"
                    step="0.1"
                    value={params.currentScale}
                    onChange={(e) => onParamsChange({ currentScale: parseFloat(e.target.value) })}
                    disabled={!isPlaying}
                    className="w-full h-1.5 bg-slate-900 rounded-lg appearance-none cursor-pointer accent-cyan-400 disabled:opacity-20"
                  />
                  <div className="flex justify-between text-[9px] text-slate-500 font-mono">
                    <span>Placid</span>
                    <span>Torrential Stream</span>
                  </div>
                </div>

                {/* Toggles */}
                <div className="space-y-2 mt-1">
                  <label className="text-xs text-slate-400 font-medium block">Visual Overlays</label>
                  
                  <button
                    onClick={() => onParamsChange({ showBubbles: !params.showBubbles })}
                    className="w-full flex items-center justify-between p-2 rounded-xl bg-slate-900/60 hover:bg-slate-800 border border-white/5 text-xs text-slate-300 transition duration-150 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Wind className="w-3.5 h-3.5 text-blue-400" />
                      Oxygen bubbles column
                    </span>
                    <span className={`px-2 py-0.5 font-mono text-[10px] rounded-md ${params.showBubbles ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/20' : 'bg-slate-950 text-slate-500'}`}>
                      {params.showBubbles ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    onClick={() => onParamsChange({ showCaustics: !params.showCaustics })}
                    className="w-full flex items-center justify-between p-2 rounded-xl bg-slate-900/60 hover:bg-slate-800 border border-white/5 text-xs text-slate-300 transition duration-150 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      Sun shafts & caustics
                    </span>
                    <span className={`px-2 py-0.5 font-mono text-[10px] rounded-md ${params.showCaustics ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/20' : 'bg-slate-950 text-slate-500'}`}>
                      {params.showCaustics ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* CAMERA TAB */}
            {activeTab === 'camera' && (
              <div className="flex flex-col gap-3">
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Observatory Viewfinder</span>

                <div className="flex flex-col gap-2">
                  {[
                    { id: 'cinematic', label: 'Director Mode 🎬', desc: 'Slowly pans and changes perspective dynamically' },
                    { id: 'orbit', label: 'Manual Orbit 🔄', desc: 'Left click + drag to float around freely, scroll to zoom' },
                    { id: 'shark', label: 'Track: Blacktip Shark 🦈', desc: 'Pins camera to follow the main reef shark' },
                    { id: 'tang', label: 'Track: Blue Tang 🐟', desc: 'Pins camera close up on the vibrant blue tang' },
                    { id: 'manta', label: 'Track: Majestic Manta 🪁', desc: 'Pins camera behind the majestic manta ray' },
                    { id: 'jellyfish', label: 'Track: Moon Jellyfish 🪼', desc: 'Pins camera drifting next to the glowing jellyfish' },
                    { id: 'turtle', label: 'Track: Green Turtle 🐢', desc: 'Pins camera along the grazing sea turtle' },
                    { id: 'aquarium', label: 'Dome Front Glass 🪟', desc: 'Static viewing pane of the full loop aquaria' }
                  ].map((cam) => (
                    <button
                      key={cam.id}
                      onClick={() => onCameraChange(cam.id as CameraMode)}
                      className={`p-2.5 rounded-xl border text-left flex flex-col gap-0.5 cursor-pointer transition-all ${
                        cameraMode === cam.id
                          ? 'bg-cyan-500/10 text-cyan-300 border-cyan-400/40 shadow-inner'
                          : 'bg-slate-900/60 hover:bg-slate-800 border-white/5 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="text-xs font-semibold">{cam.label}</span>
                      <span className="text-[10px] text-slate-500 leading-tight">{cam.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Biological Telemetry Dashboard overlay */}
        <div className="w-full lg:w-72 bg-slate-950/60 backdrop-blur-md border border-white/10 rounded-2xl p-4 shadow-xl pointer-events-auto flex flex-col gap-3.5">
          <div className="flex justify-between items-center">
            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Live Telemetry Readout
            </span>
            <span className="text-[10px] font-mono text-slate-400">FPS: 60</span>
          </div>

          {/* Quick Metrics */}
          <div className="space-y-2 text-xs">
            
            <div className="flex justify-between items-center py-1.5 border-b border-white/5">
              <span className="text-slate-400">Total Bio-Mass</span>
              <span className="font-mono text-cyan-400 font-medium">
                {Object.values(counts).reduce((a, b) => a + b, 0)} specimens
              </span>
            </div>

            <div className="flex justify-between items-center py-1.5 border-b border-white/5">
              <span className="text-slate-400">Water Depth Temp</span>
              <span className="font-mono text-slate-200 font-medium">
                {params.lightingTime === 'deepsea' ? '14.2°C' : params.lightingTime === 'sunset' ? '21.5°C' : '23.8°C'}
              </span>
            </div>

            <div className="flex justify-between items-center py-1.5 border-b border-white/5">
              <span className="text-slate-400">Simulate Pressure</span>
              <span className="font-mono text-slate-200 font-medium">2.4 atm</span>
            </div>

            <div className="flex justify-between items-center py-1.5">
              <span className="text-slate-400">Biochem Glow level</span>
              <span className="font-mono text-slate-200 font-medium">
                {params.lightingTime === 'deepsea' ? 'High' : 'Low'}
              </span>
            </div>
          </div>

          {/* Quick biological tip */}
          <div className="mt-1 bg-cyan-950/30 border border-cyan-500/10 p-2.5 rounded-xl text-[11px] text-slate-400 leading-relaxed font-sans">
            <span className="text-cyan-400 font-bold flex items-center gap-1.5 mb-1 text-[10px] uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              Did You Know?
            </span>
            {selectedSpecies === 'shark' && "The blacktip reef shark relies on RAM ventilation. They must swim continuously to keep breathing."}
            {selectedSpecies === 'manta' && "Manta rays are capable of self-recognition in mirrors, making them some of the most intelligent ocean dwellers."}
            {selectedSpecies === 'jellyfish' && "Moon Jellyfish have simple gravity receptors that tell them which way is up automatically."}
            {selectedSpecies === 'tang' && "The blue tang helps groom coral reefs by grazing on algae, keeping reefs healthy and sunlit."}
            {selectedSpecies === 'turtle' && "Female green sea turtles return to the exact same beach where they were born to lay eggs."}
          </div>

          <div className="text-[10px] text-slate-500 text-center leading-tight">
            Left click + drag to orbit. Right click + drag to pan. Pinch/scroll to zoom camera views.
          </div>
        </div>
        
      </div>
      
    </div>
  );
}
