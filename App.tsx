import React, { useState } from 'react';
import SimulationCanvas from './components/SimulationCanvas';
import Controls from './components/Controls';
import MicSpectrum from './components/MicSpectrum';
import { Speaker, SimulationSettings, Group } from './types';
import { calculateSpeedOfSound } from './utils/physics';

const generateId = () => Math.random().toString(36).substr(2, 9);

// Default colors for new groups
const GROUP_COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#facc15', '#a855f7', '#f97316', '#ec4899'];

interface AppState {
  speakers: Speaker[];
  groups: Group[];
  settings: SimulationSettings;
}

export type PresetType = 'broadside' | 'endfire' | 'gradient' | 'inverted_stack' | 'physical_arc' | 'delay_arc' | 'left_right' | 'cardioid_line' | 'opt_line_2' | 'opt_line_3' | 'opt_line_4' | 'opt_line_5' | 'endfire_4' | 'gradient_4' | 'mkc_lr' | 'mkc_tight' | 'mkc_spaced' | 'mkc_endfire' | 'mkc_gradient' | 'mkc_inverted';

const App: React.FC = () => {
  // --- State ---
  const defaultSettings: SimulationSettings = {
    frequency: 60, // Standard sub frequency
    temperature: 20,
    venueWidth: 20,
    venueDepth: 20,
    dynamicRange: 36, // dB
    phaseLineDensity: 12, // Default number of rings
    zoom: 20 // 20 pixels per meter
  };

  const [settings, setSettings] = useState<SimulationSettings>(defaultSettings);
  
  const [micPosition, setMicPosition] = useState<{x: number, y: number}>({ x: 0, y: 5 });

  const [viewMode, setViewMode] = useState<'SPL' | 'Phase' | 'TimeSpread'>('SPL');

  const [speakers, setSpeakers] = useState<Speaker[]>([
    { id: '1', name: 'Sub 1', x: -0.5, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false },
    { id: '2', name: 'Sub 2', x: 0.5, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false },
  ]);

  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedSpeakerIds, setSelectedSpeakerIds] = useState<string[]>(['1']);

  // Clipboard State
  const [clipboard, setClipboard] = useState<Speaker[]>([]);

  // History State
  const [history, setHistory] = useState<AppState[]>([]);

  // --- Handlers ---

  const saveUndoSnapshot = () => {
    setHistory(prev => {
      const currentState: AppState = { speakers, groups, settings };
      const newHistory = [...prev, currentState];
      // Limit to 12 steps
      if (newHistory.length > 12) {
        return newHistory.slice(newHistory.length - 12);
      }
      return newHistory;
    });
  };

  const handleUndo = () => {
    setHistory(prev => {
      if (prev.length === 0) return prev;
      const lastState = prev[prev.length - 1];
      
      setSpeakers(lastState.speakers);
      setGroups(lastState.groups);
      setSettings(lastState.settings);
      
      // Keep selection valid if possible, otherwise clear
      // We don't strictly track selection in undo history to avoid jumpiness, 
      // but we should ensure selected IDs still exist
      setSelectedSpeakerIds(ids => ids.filter(id => lastState.speakers.find(s => s.id === id)));

      return prev.slice(0, prev.length - 1);
    });
  };

  // Unified updater for one or more speakers
  const handleUpdateSpeakers = (ids: string[], updates: Partial<Speaker>) => {
    setSpeakers(prev => prev.map(s => ids.includes(s.id) ? { ...s, ...updates } : s));
  };

  const handleUpdateSpeakerPosition = (id: string, x: number, y: number) => {
      setSpeakers(prev => prev.map(s => s.id === id ? { ...s, x, y } : s));
  };

  const handleUpdateGroup = (id: string, updates: Partial<Group>) => {
    setGroups(prev => prev.map(g => g.id === id ? { ...g, ...updates } : g));
  };

  const handleCreateGroup = (speakerIds: string[]) => {
    const newGroup: Group = {
      id: generateId(),
      name: `Group ${String.fromCharCode(65 + groups.length)}`, // Group A, Group B...
      color: GROUP_COLORS[groups.length % GROUP_COLORS.length],
      mute: false,
      solo: false
    };
    setGroups([...groups, newGroup]);
    
    // Assign selected speakers to this new group
    if (speakerIds.length > 0) {
      handleUpdateSpeakers(speakerIds, { groupId: newGroup.id });
    }
  };

  const handleDeleteGroup = (groupId: string) => {
    // Remove group
    setGroups(prev => prev.filter(g => g.id !== groupId));
    // Unassign speakers
    setSpeakers(prev => prev.map(s => s.groupId === groupId ? { ...s, groupId: undefined } : s));
  };

  const handleAddSpeaker = () => {
    const newSpeaker: Speaker = {
      id: generateId(),
      name: `Sub ${speakers.length + 1}`,
      x: 0,
      y: 0,
      z: 0,
      gain: 0,
      delay: 0,
      polarity: false,
      mute: false,
      solo: false
    };
    setSpeakers([...speakers, newSpeaker]);
    setSelectedSpeakerIds([newSpeaker.id]);
  };

  const handleAddSpeakerAt = (x: number, y: number) => {
    const newSpeaker: Speaker = {
      id: generateId(),
      name: `Sub ${speakers.length + 1}`,
      x,
      y,
      z: 0,
      gain: 0,
      delay: 0,
      polarity: false,
      mute: false,
      solo: false
    };
    setSpeakers([...speakers, newSpeaker]);
    setSelectedSpeakerIds([newSpeaker.id]);
  };

  const handleRemoveSpeakers = (ids: string[]) => {
    setSpeakers(prev => prev.filter(s => !ids.includes(s.id)));
    setSelectedSpeakerIds([]);
  };

  const handleCloneSpeakers = (ids: string[]) => {
    const newSpeakers: Speaker[] = [];
    const newIds: string[] = [];

    ids.forEach(id => {
        const original = speakers.find(s => s.id === id);
        if (original) {
            const newId = generateId();
            newSpeakers.push({
                ...original,
                id: newId,
                name: `${original.name} (Copy)`,
                x: original.x + 0.5, // slightly offset
                y: original.y + 0.5
            });
            newIds.push(newId);
        }
    });

    if (newSpeakers.length > 0) {
        setSpeakers([...speakers, ...newSpeakers]);
        setSelectedSpeakerIds(newIds);
    }
  };

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input or textarea
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) return;

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const cmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

      if (cmdOrCtrl && e.key.toLowerCase() === 'c') {
         if (selectedSpeakerIds.length > 0) {
             const selected = speakers.filter(s => selectedSpeakerIds.includes(s.id));
             setClipboard(selected);
         }
         return;
      }

      if (cmdOrCtrl && e.key.toLowerCase() === 'x') {
         if (selectedSpeakerIds.length > 0) {
             const selected = speakers.filter(s => selectedSpeakerIds.includes(s.id));
             setClipboard(selected);
             saveUndoSnapshot();
             handleRemoveSpeakers(selectedSpeakerIds);
         }
         return;
      }

      if (cmdOrCtrl && e.key.toLowerCase() === 'v') {
         if (clipboard.length > 0) {
             saveUndoSnapshot();
             const newSpeakers: Speaker[] = [];
             const newIds: string[] = [];
             
             clipboard.forEach(original => {
                 const newId = generateId();
                 newSpeakers.push({
                     ...original,
                     id: newId,
                     name: `${original.name} (Copy)`,
                     x: original.x + 0.5,
                     y: original.y + 0.5
                 });
                 newIds.push(newId);
             });
             
             setSpeakers(prev => [...prev, ...newSpeakers]);
             setSelectedSpeakerIds(newIds);
         }
         return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (selectedSpeakerIds.length > 0) {
          saveUndoSnapshot();
          handleRemoveSpeakers(selectedSpeakerIds);
        }
      }

      if (e.key.toLowerCase() === 'r') {
        // user: R is zoom out (decrease pixels per meter)
        setSettings(prev => ({
            ...prev,
            zoom: Math.max(2, (prev.zoom ?? 20) * 0.9)
        }));
      }

      if (e.key.toLowerCase() === 't') {
        // user: T is zoom in (increase pixels per meter)
        setSettings(prev => ({
            ...prev,
            zoom: Math.min(100, (prev.zoom ?? 20) * 1.1)
        }));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedSpeakerIds, speakers, groups, settings, clipboard]);

  const handleSelectionChange = (ids: string[]) => {
    setSelectedSpeakerIds(ids);
  };

  const handleApplyPreset = (type: PresetType) => {
    const c = calculateSpeedOfSound(settings.temperature);
    const lambda = c / settings.frequency;
    
    let newSpeakers: Speaker[] = [];

    switch (type) {
        case 'broadside':
            [-1.5, -0.5, 0.5, 1.5].forEach((offset, i) => {
                newSpeakers.push({
                    id: generateId(), name: `Sub ${i+1}`, x: offset, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false
                });
            });
            break;
        case 'endfire_4':
        case 'endfire':
            const qWl = lambda / 4; 
            const qDelayMs = (qWl / c) * 1000;
            [0, 1, 2, 3].forEach((i) => {
                const yPos = i * qWl - (1.5 * qWl);
                newSpeakers.push({
                    id: generateId(), name: `EF ${i+1}`, x: 0, y: yPos, z: 0, gain: 0, 
                    delay: i * qDelayMs, // Dave Rat specific correct End Fire (delay front) + 1/4 wavelength optimal
                    polarity: false, mute: false, solo: false
                });
            });
            break;
        case 'gradient':
            const gWl = lambda / 4; 
            const gTimeMs = (gWl / c) * 1000;
            newSpeakers.push({
                id: generateId(), name: 'Front', x: 0, y: gWl/2, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false
            });
            newSpeakers.push({
                id: generateId(), name: 'Rear', x: 0, y: -gWl/2, z: 0, gain: 0, 
                delay: gTimeMs, polarity: true, mute: false, solo: false // Inverted Stack / Gradient Cardioid optimal
            });
            break;
        case 'gradient_4': {
            const gWl4 = lambda / 4;
            const gTimeMs4 = (gWl4 / c) * 1000;
            const wSpc = 1.5;
            // 2x2 Gradient Cardioid block
            [-wSpc/2, wSpc/2].forEach((xPos, idx) => {
                newSpeakers.push({ id: generateId(), name: `Front ${idx+1}`, x: xPos, y: gWl4/2, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
                newSpeakers.push({ id: generateId(), name: `Rear ${idx+1}`, x: xPos, y: -gWl4/2, z: 0, gain: 0, delay: gTimeMs4, polarity: true, mute: false, solo: false });
            });
            break;
        }
        case 'inverted_stack':
             newSpeakers.push({ id: generateId(), name: 'Sub 1', x: -0.6, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
             newSpeakers.push({ id: generateId(), name: 'Sub 2 (Cardioid)', x: 0, y: 0.1, z: 0, gain: 0, delay: 0, polarity: true, mute: false, solo: false }); 
             newSpeakers.push({ id: generateId(), name: 'Sub 3', x: 0.6, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
             break;
        case 'physical_arc':
            // 7 subs physically curved to widen coverage
            const radius = 4;
            [-3, -2, -1, 0, 1, 2, 3].forEach((pos, i) => {
                const angle = pos * 12 * (Math.PI / 180); // 12 degrees between subs
                const x = radius * Math.sin(angle);
                const y = radius * (1 - Math.cos(angle)) * -1; // curve backwards
                newSpeakers.push({
                    id: generateId(), name: `Arc ${i+1}`, x, y, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false
                });
            });
            break;
        case 'delay_arc':
            // 7 subs arranged straight, electronically delayed to simulate an arc
            const virtualRadius = 4;
            [-3, -2, -1, 0, 1, 2, 3].forEach((offset, i) => {
                // Determine distance to virtual focal point
                const d = Math.sqrt(offset*offset + virtualRadius*virtualRadius);
                const delayMs = ((d - virtualRadius) / c) * 1000;
                newSpeakers.push({
                    id: generateId(), name: `D-Arc ${i+1}`, x: offset, y: 0, z: 0, gain: 0, delay: delayMs, polarity: false, mute: false, solo: false
                });
            });
            break;
        case 'left_right':
            // Left/Right traditional "Power Alley" setup
            // 3 subs on left, 3 on right, 12 meters apart
            [-6, 6].forEach((sideX) => {
                const sideName = sideX < 0 ? 'L' : 'R';
                [-0.6, 0, 0.6].forEach((yOffset, i) => {
                    newSpeakers.push({
                        id: generateId(), name: `${sideName} Sub ${i+1}`, x: sideX, y: yOffset, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false
                    });
                });
            });
            break;
        case 'opt_line_2':
        case 'opt_line_3':
        case 'opt_line_4':
        case 'opt_line_5': {
            const count = parseInt(type.split('_')[2]);
            // 1.5m spacing guarantees acoustic coupling up to ~114Hz (Eliminates grating lobes perfectly)
            const optSpacing = 1.5; 
            // Calculate a gentle virtual arc radius scaled by the array size
            // We only apply this arc to arrays larger than 2 subs to prevent narrow laser-beaming
            const virtualRadius = Math.max(3, count * 1.5); 
            
            for(let i=0; i<count; i++) {
                const xPos = (i - (count - 1) / 2) * optSpacing;
                
                // Calculate virtual delay arc to widen the coverage profile and smear edge lobing
                let dMs = 0;
                if (count > 2) {
                    const d = Math.sqrt(xPos*xPos + virtualRadius*virtualRadius);
                    dMs = ((d - virtualRadius) / c) * 1000;
                }
                
                newSpeakers.push({
                    id: generateId(), name: `Opt-${count} (${i+1})`, x: xPos, y: 0, z: 0, gain: 0, delay: dMs, polarity: false, mute: false, solo: false
                });
            }
            break;
        }
        case 'cardioid_line':
            // 5 front subs, 5 back subs inverted and delayed
            const cardDist = 1.0; // 1m physical spacing front-to-back
            const cardTimeMs = (cardDist / c) * 1000;
            [-3, -1.5, 0, 1.5, 3].forEach((xOffset, i) => {
                // Front
                newSpeakers.push({
                    id: generateId(), name: `C-Front ${i+1}`, x: xOffset, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false
                });
                // Rear
                newSpeakers.push({
                    id: generateId(), name: `C-Rear ${i+1}`, x: xOffset, y: -cardDist, z: 0, gain: 0, 
                    delay: cardTimeMs, polarity: true, mute: false, solo: false
                });
            });
            break;
        case 'mkc_lr':
            newSpeakers.push({ id: generateId(), name: 'Left Sub', x: -4, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            newSpeakers.push({ id: generateId(), name: 'Right Sub', x: 4, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            break;
        case 'mkc_tight':
            newSpeakers.push({ id: generateId(), name: 'Sub L', x: -0.4, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            newSpeakers.push({ id: generateId(), name: 'Sub R', x: 0.4, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            break;
        case 'mkc_spaced':
            newSpeakers.push({ id: generateId(), name: 'Sub L', x: -1.0, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            newSpeakers.push({ id: generateId(), name: 'Sub R', x: 1.0, y: 0, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            break;
        case 'mkc_endfire':
            // Using dynamically calculated quarter-wavelength (qWl) based on the user's selected frequency
            newSpeakers.push({ id: generateId(), name: 'Front', x: 0, y: qWl/2, z: 0, gain: 0, delay: qDelayMs, polarity: false, mute: false, solo: false });
            newSpeakers.push({ id: generateId(), name: 'Rear', x: 0, y: -qWl/2, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            break;
        case 'mkc_gradient':
            newSpeakers.push({ id: generateId(), name: 'Front', x: 0, y: qWl/2, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            newSpeakers.push({ id: generateId(), name: 'Rear (Inv)', x: 0, y: -qWl/2, z: 0, gain: 0, delay: qDelayMs, polarity: true, mute: false, solo: false });
            break;
        case 'mkc_inverted':
            // Practically same coordinates 2D-wise as tight stack, but inverted and delayed to simulate bottom firing fwds, top firing backwards
            newSpeakers.push({ id: generateId(), name: 'Bottom (Fwd)', x: 0, y: -0.1, z: 0, gain: 0, delay: 0, polarity: false, mute: false, solo: false });
            // Let's offset y slightly for UI clickability
            newSpeakers.push({ id: generateId(), name: 'Top (Rev)', x: 0, y: 0.1, z: 0, gain: 0, delay: (0.4 / c) * 1000, polarity: true, mute: false, solo: false });
            break;
    }
    setSpeakers(newSpeakers);
    if(newSpeakers.length > 0) setSelectedSpeakerIds([newSpeakers[0].id]);
  };

  const handleSave = () => {
    const state = {
      speakers,
      groups,
      settings
    };
    try {
      localStorage.setItem('lowfreq_sim_data', JSON.stringify(state));
      // Basic feedback via console, could be improved with a toast notification
      console.log('Simulation state saved to Local Storage');
    } catch (error) {
      console.error('Failed to save simulation:', error);
    }
  };

  const handleLoad = () => {
    try {
      const dataStr = localStorage.getItem('lowfreq_sim_data');
      if (dataStr) {
        saveUndoSnapshot(); // Save current before loading
        const data = JSON.parse(dataStr);
        if (data.speakers) setSpeakers(data.speakers);
        if (data.groups) setGroups(data.groups);
        if (data.settings) {
          // Merge with default settings to ensure new fields (like phaseLineDensity) exist
          setSettings({ ...defaultSettings, ...data.settings });
        }
        console.log('Simulation state loaded from Local Storage');
      }
    } catch (error) {
      console.error('Failed to load simulation:', error);
    }
  };

  return (
    <div className="flex h-screen w-full bg-gray-950 text-white overflow-hidden font-sans">
      
      {/* Simulation Area */}
      <div className="flex-grow relative flex flex-col">
         <div className="flex-grow p-4 relative">
             <SimulationCanvas 
                speakers={speakers}
                groups={groups}
                settings={settings}
                viewMode={viewMode}
                selectedSpeakerIds={selectedSpeakerIds}
                onUpdateSpeakerPosition={handleUpdateSpeakerPosition}
                onSelectSpeakers={handleSelectionChange}
                onUndoSnapshot={saveUndoSnapshot}
                onAddSpeakerAt={handleAddSpeakerAt}
                micPosition={micPosition}
                onMicMove={setMicPosition}
                onZoom={(factor) => {
                  setSettings(prev => ({
                     ...prev,
                     zoom: Math.max(2, Math.min(100, (prev.zoom ?? 20) * factor))
                  }));
                }}
             />
             <MicSpectrum 
                 speakers={speakers}
                 groups={groups}
                 settings={settings}
                 micPosition={micPosition}
             />
         </div>
         
         <div className="h-8 bg-gray-900 border-t border-slate-800 flex items-center px-4 text-xs text-slate-500 justify-between">
            <span className="truncate max-w-[50%]">Shift+Click select. Drag move. Dbl-Click add. Cmd C/X/V copy/paste. Scroll/R/T zoom. Del remove.</span>
            
            {viewMode === 'SPL' && (
              <span className="flex items-center gap-2" title="Colors are normalized to the loudest point currently on screen. Levels are relative, not absolute SPL — they cannot be compared between different configurations.">
                   <span className="text-[10px] uppercase font-bold text-slate-500">Relative dB:</span>
                   <span className="w-3 h-3 rounded-full bg-blue-500 inline-block"/> -30
                   <span className="w-3 h-3 rounded-full bg-green-500 inline-block"/> -12
                   <span className="w-3 h-3 rounded-full bg-yellow-500 inline-block"/> -3
                   <span className="w-3 h-3 rounded-full bg-red-500 inline-block"/> 0 (peak)
              </span>
            )}
            {viewMode === 'Phase' && (
              <span className="flex items-center gap-2">
                   <span className="text-[10px] uppercase font-bold text-slate-500">Wavefronts:</span>
                   <span className="w-3 h-3 bg-red-500 rounded-full inline-block"/> Peak (+)
                   <span className="w-3 h-3 bg-sky-500 rounded-full inline-block"/> Trough (-)
              </span>
            )}
            {viewMode === 'TimeSpread' && (
              <span className="flex items-center gap-2">
                   <span className="text-[10px] uppercase font-bold text-slate-500">Alignment Smear:</span>
                   <span className="w-3 h-3 rounded-full bg-green-500 inline-block" title="0ms Difference"/> Tight (0ms)
                   <span className="w-3 h-3 rounded-full bg-yellow-500 inline-block ml-1" title="~12ms Difference"/> OK
                   <span className="w-3 h-3 rounded-full bg-red-500 inline-block ml-1" title=">24ms Difference"/> Smeared
              </span>
            )}
         </div>
      </div>

      {/* Sidebar */}
      <Controls 
        speakers={speakers}
        groups={groups}
        settings={settings}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        selectedIds={selectedSpeakerIds}
        onSettingsChange={setSettings}
        onUpdateSpeakers={handleUpdateSpeakers}
        onAddSpeaker={handleAddSpeaker}
        onRemoveSpeakers={handleRemoveSpeakers}
        onCloneSpeakers={handleCloneSpeakers}
        onApplyPreset={handleApplyPreset}
        onCreateGroup={handleCreateGroup}
        onUpdateGroup={handleUpdateGroup}
        onDeleteGroup={handleDeleteGroup}
        onSelectSpeakers={handleSelectionChange}
        onSave={handleSave}
        onLoad={handleLoad}
        onUndo={handleUndo}
        onUndoSnapshot={saveUndoSnapshot}
        canUndo={history.length > 0}
        micPosition={micPosition}
        onMicMove={setMicPosition}
      />
      
    </div>
  );
};

export default App;