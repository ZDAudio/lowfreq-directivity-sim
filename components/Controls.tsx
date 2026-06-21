import React from 'react';
import { Speaker, SimulationSettings, Group } from '../types';
import { PresetType } from '../App';
import { Trash2, Copy, Volume2, VolumeX, Eye, EyeOff, Plus, ArrowLeftRight, Grid, Users, Layers, Activity, Waves, Save, FolderOpen, RotateCcw, Box } from 'lucide-react';

interface Props {
  speakers: Speaker[];
  groups: Group[];
  settings: SimulationSettings;
  viewMode: 'SPL' | 'Phase' | 'TimeSpread';
  onViewModeChange: (mode: 'SPL' | 'Phase' | 'TimeSpread') => void;
  selectedIds: string[];
  onSettingsChange: (s: SimulationSettings) => void;
  onUpdateSpeakers: (ids: string[], updates: Partial<Speaker>) => void;
  onAddSpeaker: () => void;
  onRemoveSpeakers: (ids: string[]) => void;
  onCloneSpeakers: (ids: string[]) => void;
  onApplyPreset: (type: PresetType) => void;
  onCreateGroup: (selectedIds: string[]) => void;
  onUpdateGroup: (id: string, updates: Partial<Group>) => void;
  onDeleteGroup: (id: string) => void;
  onSelectSpeakers: (ids: string[]) => void;
  onSave: () => void;
  onLoad: () => void;
  onUndo: () => void;
  onUndoSnapshot: () => void;
  canUndo: boolean;
  micPosition?: { x: number; y: number } | null;
  onMicMove?: (pos: { x: number; y: number }) => void;
}

const Controls: React.FC<Props> = ({
  speakers,
  groups,
  settings,
  viewMode,
  onViewModeChange,
  selectedIds,
  onSettingsChange,
  onUpdateSpeakers,
  onAddSpeaker,
  onRemoveSpeakers,
  onCloneSpeakers,
  onApplyPreset,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onSelectSpeakers,
  onSave,
  onLoad,
  onUndo,
  onUndoSnapshot,
  canUndo,
  micPosition,
  onMicMove
}) => {
  
  // Helpers for multi-selection values
  const selectedSpeakers = speakers.filter(s => selectedIds.includes(s.id));
  const firstSelected = selectedSpeakers[0];

  // If multiple values differ, we could show mixed state. For simplicity, we show the first one's value.
  const displayGain = firstSelected?.gain || 0;
  const displayDelay = firstSelected?.delay || 0;
  const displayPolarity = firstSelected?.polarity || false;
  const displayMute = selectedSpeakers.every(s => s.mute); // All must be muted to show muted
  const displaySolo = selectedSpeakers.some(s => s.solo); // If any solo, show solo

  // Determine group state of selection
  const uniqueGroupIds = Array.from(new Set(selectedSpeakers.map(s => s.groupId).filter(Boolean)));
  const commonGroupId = uniqueGroupIds.length === 1 ? uniqueGroupIds[0] : null;

  return (
    <div className="flex flex-col h-full bg-gray-850 text-slate-300 border-l border-slate-700 w-80 shadow-xl overflow-y-auto">
      
      {/* Header */}
      <div className="p-4 border-b border-slate-700 bg-gray-950 flex items-center justify-between">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
           <Volume2 className="text-brand-500"/> LowFreq Sim
        </h2>
        <div className="flex gap-1">
             <button 
                onClick={onUndo}
                disabled={!canUndo}
                className={`p-2 rounded transition-colors ${canUndo ? 'text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700' : 'text-slate-700 bg-slate-900 cursor-not-allowed'}`}
                title="Undo (12 steps)"
             >
                 <RotateCcw size={16} />
             </button>
             <button 
                onClick={onSave} 
                className="p-2 text-slate-400 hover:text-white bg-slate-800 rounded hover:bg-slate-700 transition-colors" 
                title="Save to Browser Storage"
            >
                <Save size={16} />
            </button>
            <button 
                onClick={onLoad} 
                className="p-2 text-slate-400 hover:text-white bg-slate-800 rounded hover:bg-slate-700 transition-colors" 
                title="Load from Browser Storage"
            >
                <FolderOpen size={16} />
            </button>
        </div>
      </div>

      {/* Global Settings */}
      <div className="p-4 border-b border-slate-700 space-y-4">
         <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Venue & Physics</h3>
         </div>
         <div className="space-y-3">
             <div className="grid grid-cols-2 gap-3">
                <div className='flex flex-col gap-1'>
                    <div className="flex justify-between items-center">
                        <label className='text-[10px] uppercase text-slate-500'>Freq</label>
                        <span className='text-[10px] font-mono text-brand-500'>{settings.frequency}Hz</span>
                    </div>
                    <input 
                      type="range" min="20" max="200" step="1"
                      value={settings.frequency}
                      onPointerDown={onUndoSnapshot}
                      onChange={(e) => onSettingsChange({...settings, frequency: Number(e.target.value)})}
                      className="w-full accent-brand-500 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer my-1"
                    />
                </div>
                <div className='flex flex-col gap-1'>
                    <label className='text-[10px] uppercase text-slate-500'>Temp (°C)</label>
                    <input 
                      type="number" min="-10" max="50" 
                      value={settings.temperature}
                      onFocus={onUndoSnapshot}
                      onChange={(e) => onSettingsChange({...settings, temperature: Number(e.target.value)})}
                      className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm font-mono"
                    />
                </div>
             </div>
             
             {/* Phase Line Density Slider */}
             <div className='flex flex-col gap-1'>
                <div className="flex justify-between items-center">
                    <label className='text-[10px] uppercase text-slate-500'>Phase Line Density</label>
                    <span className='text-[10px] font-mono text-slate-400'>{settings.phaseLineDensity || 12}</span>
                </div>
                <input 
                  type="range" min="1" max="50" step="1"
                  value={settings.phaseLineDensity || 12}
                  onPointerDown={onUndoSnapshot}
                  onChange={(e) => onSettingsChange({...settings, phaseLineDensity: Number(e.target.value)})}
                  className="w-full accent-slate-500 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer my-1"
                />
             </div>

             <div className="grid grid-cols-2 gap-3 pb-1 border-t border-slate-700/50 pt-3 mt-1">
                <div className='flex flex-col gap-1'>
                    <label className='text-[10px] uppercase text-slate-500' title="Room / Canvas Width">Width / X (m)</label>
                    <input 
                      type="number" min="10" max="200" step="1"
                      value={Math.round(settings.venueWidth)}
                      onFocus={onUndoSnapshot}
                      onChange={(e) => {
                          const nextW = Number(e.target.value);
                          // Auto order calculation
                          const oldMinL = Math.min(settings.venueWidth, settings.venueDepth);
                          const oldSuggested = oldMinL < 15 ? 3 : (oldMinL < 30 ? 2 : 1);
                          let nextOrder = settings.reflectionOrder ?? 2;
                          if (nextOrder === oldSuggested) {
                              const nextMinL = Math.min(nextW, settings.venueDepth);
                              nextOrder = nextMinL < 15 ? 3 : (nextMinL < 30 ? 2 : 1);
                          }
                          onSettingsChange({...settings, venueWidth: nextW, reflectionOrder: nextOrder});
                      }}
                      className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm font-mono text-center"
                    />
                </div>
                <div className='flex flex-col gap-1'>
                    <label className='text-[10px] uppercase text-slate-500' title="Room / Canvas Depth">Depth / Y (m)</label>
                    <input 
                      type="number" min="10" max="200" step="1" 
                      value={Math.round(settings.venueDepth)}
                      onFocus={onUndoSnapshot}
                      onChange={(e) => {
                          const nextD = Number(e.target.value);
                          // Auto order calculation
                          const oldMinL = Math.min(settings.venueWidth, settings.venueDepth);
                          const oldSuggested = oldMinL < 15 ? 3 : (oldMinL < 30 ? 2 : 1);
                          let nextOrder = settings.reflectionOrder ?? 2;
                          if (nextOrder === oldSuggested) {
                              const nextMinL = Math.min(settings.venueWidth, nextD);
                              nextOrder = nextMinL < 15 ? 3 : (nextMinL < 30 ? 2 : 1);
                          }
                          onSettingsChange({...settings, venueDepth: nextD, reflectionOrder: nextOrder});
                      }}
                      className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm font-mono text-center"
                    />
                </div>
             </div>

             {/* View Mode Toggle */}
             <div className="bg-slate-800 p-1 rounded-lg flex gap-1">
                 <button 
                    onClick={() => onViewModeChange('SPL')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors flex items-center justify-center gap-1 ${viewMode === 'SPL' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
                 >
                    <Waves size={12} /> Mag
                 </button>
                 <button 
                    onClick={() => onViewModeChange('Phase')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors flex items-center justify-center gap-1 ${viewMode === 'Phase' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
                 >
                    <Activity size={12} /> Phase
                 </button>
                 <button 
                    title="Arrival Time Spread (Smear)"
                    onClick={() => onViewModeChange('TimeSpread')}
                    className={`flex-1 py-1.5 text-[10px] uppercase tracking-wide font-bold rounded transition-colors flex items-center justify-center gap-1 ${viewMode === 'TimeSpread' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
                 >
                    Smear
                 </button>
             </div>
             <div className="flex items-center gap-2 justify-end">
                <label className="text-xs text-slate-400 flex items-center gap-1 cursor-pointer hover:text-white">
                    <input 
                       type="checkbox" 
                       checked={!!settings.showPolarPlot}
                       onChange={(e) => onSettingsChange({...settings, showPolarPlot: e.target.checked})}
                       className="accent-brand-500 rounded border-slate-600 bg-slate-800"
                    />
                    Show 360° Polar Plot Overlay
                </label>
             </div>
         </div>
      </div>

      {/* Room and Mic Mode */}
      <div className="p-4 border-b border-slate-700 bg-gray-900/30">
         
         <div className="flex justify-between items-center mb-0">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Box size={12}/> Room Boundaries
            </h3>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" className="sr-only peer" 
                checked={settings.enableReflections || false} 
                onChange={(e) => onSettingsChange({...settings, enableReflections: e.target.checked})}
              />
              <div className="w-7 h-4 bg-slate-700 rounded-full peer peer-focus:ring-2 peer-focus:ring-brand-500 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-amber-600"></div>
            </label>
         </div>

         {/* Extracted Mic Coordinates */}
         {micPosition && onMicMove && (
             <div className="flex items-center gap-2 mt-4 pt-3 border-t border-slate-700/50">
                 <label className="text-[10px] uppercase text-slate-500 min-w-max flex items-center gap-1" title="Mic receiver point">
                     🎤 Mic Pos:
                 </label>
                 <div className="flex gap-2">
                     <div className="flex items-center bg-slate-800 border border-slate-600 rounded px-1">
                         <span className="text-[10px] text-slate-500 pl-1">X</span>
                         <input 
                             type="number" step="0.1"
                             value={Number(micPosition.x.toFixed(2))}
                             onChange={(e) => onMicMove({ x: Number(e.target.value), y: micPosition.y })}
                             className="bg-transparent w-full text-right py-1 text-xs font-mono focus:outline-none focus:bg-slate-700"
                         />
                     </div>
                     <div className="flex items-center bg-slate-800 border border-slate-600 rounded px-1">
                         <span className="text-[10px] text-slate-500 pl-1">Y</span>
                         <input 
                             type="number" step="0.1"
                             value={Number(micPosition.y.toFixed(2))}
                             onChange={(e) => onMicMove({ x: micPosition.x, y: Number(e.target.value) })}
                             className="bg-transparent w-full text-right py-1 text-xs font-mono focus:outline-none focus:bg-slate-700"
                         />
                     </div>
                 </div>
             </div>
         )}
         {settings.enableReflections && (
            <div className="space-y-4 mt-4 animate-fadeIn">
                <div className="flex flex-col gap-1">
                    <div className="flex justify-between items-center">
                        <label className="text-[10px] uppercase text-slate-500">Wall Reflectivity</label>
                        <span className="text-[10px] font-mono text-slate-400">{Math.round((settings.reflectionCoefficient ?? 0.8) * 100)}%</span>
                    </div>
                    <input type="range" min="0" max="1" step="0.05"
                      value={settings.reflectionCoefficient ?? 0.8}
                      onPointerDown={onUndoSnapshot}
                      onChange={(e) => onSettingsChange({...settings, reflectionCoefficient: Number(e.target.value)})}
                      className="w-full accent-amber-500 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer"
                    />
                </div>
                <div className="flex flex-col gap-1">
                    <div className="flex justify-between items-center mb-1">
                        <label className="text-[10px] uppercase text-slate-500">Reflection Bounce Order</label>
                        <span className="text-[10px] font-mono text-amber-500">{settings.reflectionOrder ?? 2} Bounces</span>
                    </div>
                    <div className="flex gap-1 mb-2">
                         {[1, 2, 3, 4, 5].map(order => {
                             const minL = Math.min(settings.venueWidth, settings.venueDepth);
                             const suggested = minL < 15 ? 3 : (minL < 30 ? 2 : 1);
                             const isSuggested = order === suggested;
                             const isCurrent = (settings.reflectionOrder ?? 2) === order;
                             return (
                                 <button 
                                     key={order}
                                     onClick={() => {
                                         onUndoSnapshot();
                                         onSettingsChange({...settings, reflectionOrder: order});
                                     }}
                                     className={`flex-1 py-1 text-[10px] rounded transition-all ${isCurrent ? 'bg-amber-600 text-white font-bold shadow-inner' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}
                                     title={isSuggested ? 'Recommended for this room size to balance acoustics & performance' : ''}
                                 >
                                    {order}{isSuggested && <span className="ml-[2px] text-[8px]">★</span>}
                                 </button>
                             )
                         })}
                    </div>
                </div>
                <div className="text-[10px] text-amber-500/80 bg-amber-500/10 p-2 rounded leading-tight space-y-1">
                    <p><strong>★ Auto Info:</strong> Smaller rooms (≤15m) need more bounces (3) to realistically show standing waves. Giant arenas (≥30m) only need 1 bounce b/c the inverse square law quickly kills the echoing energy. High bounces severely lower FPS!</p>
                    <p>Image-Source Method (ISM) is activated for 4 vertical walls based on the canvas bounds.</p>
                </div>
            </div>
         )}
      </div>

      {/* Group Manager */}
      <div className="p-4 border-b border-slate-700 bg-gray-900/30">
          <div className="flex items-center justify-between mb-3">
             <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                 <Users size={12}/> Groups
             </h3>
             <button 
                onClick={() => { onUndoSnapshot(); onCreateGroup([]); }} 
                className="text-[10px] bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded border border-slate-700"
            >
                 + New Group
             </button>
          </div>
          
          <div className="space-y-2">
             {groups.length === 0 && <p className="text-xs text-slate-600 italic">No groups created</p>}
             {groups.map(g => (
                 <div key={g.id} className="flex items-center gap-2 bg-slate-800/50 p-2 rounded border border-slate-700/50">
                     <div className="w-3 h-3 rounded-full" style={{ backgroundColor: g.color }} />
                     <input 
                        className="bg-transparent border-none text-xs font-medium text-white w-full focus:outline-none focus:bg-slate-800 px-1 rounded"
                        value={g.name}
                        onFocus={onUndoSnapshot}
                        onChange={(e) => onUpdateGroup(g.id, { name: e.target.value })}
                     />
                     <div className="flex items-center gap-1">
                        <button 
                            onClick={() => { onUndoSnapshot(); onUpdateGroup(g.id, { mute: !g.mute }); }}
                            className={`p-1 rounded ${g.mute ? 'bg-red-500/20 text-red-500' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Mute Group"
                        >
                            {g.mute ? <VolumeX size={12}/> : <Volume2 size={12}/>}
                        </button>
                        <button 
                            onClick={() => { onUndoSnapshot(); onUpdateGroup(g.id, { solo: !g.solo }); }}
                            className={`p-1 rounded ${g.solo ? 'bg-blue-500/20 text-blue-500' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Solo Group"
                        >
                            {g.solo ? <Eye size={12}/> : <EyeOff size={12}/>}
                        </button>
                         <button 
                            onClick={() => {
                                // Select all speakers in group
                                const ids = speakers.filter(s => s.groupId === g.id).map(s => s.id);
                                onSelectSpeakers(ids);
                            }}
                            className="p-1 text-slate-500 hover:text-white"
                            title="Select Group Members"
                        >
                            <Grid size={12}/>
                        </button>
                         <button 
                            onClick={() => { onUndoSnapshot(); onDeleteGroup(g.id); }}
                            className="p-1 text-slate-600 hover:text-red-400"
                            title="Delete Group"
                        >
                            <Trash2 size={12}/>
                        </button>
                     </div>
                 </div>
             ))}
          </div>
      </div>

      {/* Selected Properties */}
      <div className="p-4 border-b border-slate-700 flex-grow">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-4 flex justify-between items-center">
            {selectedSpeakers.length > 1 ? `${selectedSpeakers.length} Selected` : 'Speaker Properties'}
            {selectedSpeakers.length > 0 && <span className="text-brand-500 text-xs bg-brand-500/10 px-2 py-0.5 rounded">Active</span>}
        </h3>

        {selectedSpeakers.length > 0 ? (
          <div className="space-y-5 animate-fadeIn">
            
            {/* Name & Group Assignment */}
            <div className="grid grid-cols-1 gap-2">
                {selectedSpeakers.length === 1 && (
                     <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Name</label>
                        <input 
                            type="text" 
                            value={firstSelected.name}
                            onFocus={onUndoSnapshot}
                            onChange={(e) => onUpdateSpeakers([firstSelected.id], { name: e.target.value })}
                            className="w-full bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm font-semibold"
                        />
                    </div>
                )}
                
                {/* Group Dropdown */}
                <div>
                     <label className="text-[10px] text-slate-400 block mb-1">Group Assignment</label>
                     <div className="flex gap-2">
                         <select 
                            className="w-full bg-slate-800 border border-slate-600 rounded px-2 py-1 text-xs"
                            value={commonGroupId || ""}
                            onFocus={onUndoSnapshot}
                            onChange={(e) => {
                                const val = e.target.value;
                                if (val === "") {
                                    onUpdateSpeakers(selectedIds, { groupId: undefined });
                                } else {
                                    onUpdateSpeakers(selectedIds, { groupId: val });
                                }
                            }}
                         >
                            <option value="">No Group</option>
                            {uniqueGroupIds.length > 1 && <option value="mixed" disabled>-- Mixed --</option>}
                            {groups.map(g => (
                                <option key={g.id} value={g.id}>{g.name}</option>
                            ))}
                         </select>
                         {commonGroupId === null && selectedSpeakers.length > 0 && (
                             <button 
                                onClick={() => { onUndoSnapshot(); onCreateGroup(selectedIds); }}
                                className="whitespace-nowrap px-2 py-1 bg-brand-600 text-xs rounded hover:bg-brand-500 transition-colors"
                             >
                                Create Group
                             </button>
                         )}
                     </div>
                </div>
            </div>

            {/* Position Controls (Only for single selection ideally, or relative for multi - disable for multi for now to simple) */}
            {selectedSpeakers.length === 1 && (
                <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="text-[10px] text-slate-400 block mb-1">X (m)</label>
                    <input 
                    type="number" step="0.01"
                    value={firstSelected.x}
                    onFocus={onUndoSnapshot}
                    onChange={(e) => onUpdateSpeakers([firstSelected.id], { x: Number(e.target.value) })}
                    className="w-full bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm"
                    />
                </div>
                <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Y (m)</label>
                    <input 
                    type="number" step="0.01"
                    value={firstSelected.y}
                    onFocus={onUndoSnapshot}
                    onChange={(e) => onUpdateSpeakers([firstSelected.id], { y: Number(e.target.value) })}
                    className="w-full bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm"
                    />
                </div>
                </div>
            )}

            {/* Common Acoustic Params */}
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-xs text-slate-400">Gain (dB)</label>
                <span className="text-xs font-mono">{displayGain.toFixed(1)}</span>
              </div>
              <input 
                type="range" min="-60" max="10" step="0.1" 
                value={displayGain}
                onPointerDown={onUndoSnapshot}
                onChange={(e) => onUpdateSpeakers(selectedIds, { gain: Number(e.target.value) })}
                className="w-full accent-green-500 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className="text-xs text-slate-400">Delay (ms)</label>
                <span className="text-xs font-mono">{displayDelay.toFixed(2)} ms</span>
              </div>
              <input 
                type="range" min="0" max="50" step="0.01" 
                value={displayDelay}
                onPointerDown={onUndoSnapshot}
                onChange={(e) => onUpdateSpeakers(selectedIds, { delay: Number(e.target.value) })}
                className="w-full accent-orange-500 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Buttons */}
            <div className="flex items-center gap-2 pt-2">
                <button 
                  onClick={() => { onUndoSnapshot(); onUpdateSpeakers(selectedIds, { polarity: !displayPolarity }); }}
                  className={`flex-1 py-1.5 rounded text-xs font-medium border flex items-center justify-center gap-1 transition-colors ${displayPolarity ? 'bg-yellow-500/20 border-yellow-500 text-yellow-500' : 'bg-slate-800 border-slate-600 hover:bg-slate-700'}`}
                >
                  <ArrowLeftRight size={14} /> {displayPolarity ? 'Inverted' : 'Polarity'}
                </button>
                 <button 
                  onClick={() => { onUndoSnapshot(); onUpdateSpeakers(selectedIds, { mute: !displayMute }); }}
                  className={`flex-1 py-1.5 rounded text-xs font-medium border flex items-center justify-center gap-1 transition-colors ${displayMute ? 'bg-red-500/20 border-red-500 text-red-500' : 'bg-slate-800 border-slate-600 hover:bg-slate-700'}`}
                >
                  {displayMute ? <VolumeX size={14}/> : <Volume2 size={14}/>} {displayMute ? 'Muted' : 'Mute'}
                </button>
                 <button 
                  onClick={() => { onUndoSnapshot(); onUpdateSpeakers(selectedIds, { solo: !displaySolo }); }}
                  className={`flex-1 py-1.5 rounded text-xs font-medium border flex items-center justify-center gap-1 transition-colors ${displaySolo ? 'bg-blue-500/20 border-blue-500 text-blue-500' : 'bg-slate-800 border-slate-600 hover:bg-slate-700'}`}
                >
                  {displaySolo ? <Eye size={14}/> : <EyeOff size={14}/>} Solo
                </button>
            </div>

            <div className="flex items-center gap-2 mt-4 pt-4 border-t border-slate-700">
               {selectedIds.length > 0 && (
                    <button 
                        onClick={() => { onUndoSnapshot(); onCloneSpeakers(selectedIds); }}
                        className="p-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                        title={selectedIds.length > 1 ? "Duplicate Selected" : "Duplicate"}
                    >
                    <Copy size={16} />
                    </button>
               )}
               <button 
                  onClick={() => { onUndoSnapshot(); onRemoveSpeakers(selectedIds); }}
                  className="p-2 rounded bg-slate-800 hover:bg-red-900/50 text-red-400 hover:text-red-300 transition-colors ml-auto"
                  title="Remove Selected"
                >
                  <Trash2 size={16} />
                </button>
            </div>

          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 text-sm">
             <Grid size={48} strokeWidth={1} className="mb-2 opacity-20"/>
             <p>Select speakers to edit</p>
             <p className="text-xs opacity-50">Hold Shift to select multiple</p>
          </div>
        )}
      </div>

       {/* Quick Actions */}
      <div className="p-4 bg-gray-900">
        <button 
            onClick={() => { onUndoSnapshot(); onAddSpeaker(); }}
            className="w-full py-2 bg-brand-600 hover:bg-brand-500 text-white rounded font-medium flex items-center justify-center gap-2 mb-4 transition-colors shadow-lg shadow-brand-900/20"
        >
            <Plus size={18} /> Add Subwoofer
        </button>
        
        <h4 className="text-[10px] uppercase font-bold text-slate-500 mb-2">Quick Arrays</h4>
        <div className="grid grid-cols-2 gap-2 mb-2">
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('broadside'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-slate-300 border border-slate-700">Line</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('endfire'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-slate-300 border border-slate-700">End-Fire</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('gradient'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-slate-300 border border-slate-700">Cardioid</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('inverted_stack'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-slate-300 border border-slate-700">Stack</button>
        </div>
        <h4 className="text-[10px] uppercase font-bold text-slate-500 mb-2 mt-4 text-purple-400">4-Sub Comparison (Dave Rat)</h4>
        <div className="grid grid-cols-3 gap-2">
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('opt_line_4'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-purple-300 border border-purple-900/50" title="4 Subs Broadside">Broadside</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('endfire_4'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-purple-300 border border-purple-900/50" title="4 Subs End-Fire">End-Fire</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('gradient_4'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-purple-300 border border-purple-900/50" title="4 Subs Cardioid Block">Cardioid</button>
        </div>
        <h4 className="text-[10px] uppercase font-bold text-amber-500 mb-2 mt-4 gap-1 flex items-center">
            2 Subs, 6 Setups (Michael Curtis)
        </h4>
        <div className="grid grid-cols-3 gap-2">
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('mkc_lr'); }} className="text-[10px] leading-tight bg-slate-800 hover:bg-slate-700 py-1.5 rounded text-amber-300 border border-amber-900/50" title="Typical Left/Right Separated">L/R Spaced</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('mkc_tight'); }} className="text-[10px] leading-tight bg-slate-800 hover:bg-slate-700 py-1.5 rounded text-amber-300 border border-amber-900/50" title="Side-by-Side Tight Cluster">Center Cluster</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('mkc_spaced'); }} className="text-[10px] leading-tight bg-slate-800 hover:bg-slate-700 py-1.5 rounded text-amber-300 border border-amber-900/50" title="Broadside Spaced Cluster">Spaced Line</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('mkc_endfire'); }} className="text-[10px] leading-tight bg-slate-800 hover:bg-slate-700 py-1.5 rounded text-amber-300 border border-amber-900/50" title="Front-Back Deep End-Fire">End-Fire</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('mkc_gradient'); }} className="text-[10px] leading-tight bg-slate-800 hover:bg-slate-700 py-1.5 rounded text-amber-300 border border-amber-900/50" title="Front-Back Cardioid">Gradient</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('mkc_inverted'); }} className="text-[10px] leading-tight bg-slate-800 hover:bg-slate-700 py-1.5 rounded text-amber-300 border border-amber-900/50" title="Vertical Inverted Cardioid Stack">Cardioid Stack</button>
        </div>
        <h4 className="text-[10px] uppercase font-bold text-slate-500 mb-2 mt-4">Advanced Arcs & Stacks</h4>
        <div className="grid grid-cols-2 gap-2">
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('left_right'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-brand-300 border border-brand-900/50" title="Power Alley Effect">L/R Stacks</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('cardioid_line'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-brand-300 border border-brand-900/50">Cardioid Line</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('physical_arc'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-brand-300 border border-brand-900/50">Physical Arc</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('delay_arc'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-brand-300 border border-brand-900/50">Delay Arc</button>
        </div>
        <h4 className="text-[10px] uppercase font-bold text-slate-500 mb-2 mt-4">Optimized Lines (Anti-Lobing)</h4>
        <div className="grid grid-cols-4 gap-2">
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('opt_line_2'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-emerald-400 border border-emerald-900/50 mx-[-2px] tracking-tighter">2 Subs</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('opt_line_3'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-emerald-400 border border-emerald-900/50 mx-[-2px] tracking-tighter">3 Subs</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('opt_line_4'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-emerald-400 border border-emerald-900/50 mx-[-2px] tracking-tighter">4 Subs</button>
           <button onClick={() => { onUndoSnapshot(); onApplyPreset('opt_line_5'); }} className="text-xs bg-slate-800 hover:bg-slate-700 py-2 rounded text-emerald-400 border border-emerald-900/50 mx-[-2px] tracking-tighter">5 Subs</button>
        </div>
      </div>
    </div>
  );
};

export default Controls;