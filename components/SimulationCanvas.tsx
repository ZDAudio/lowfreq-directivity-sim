import React, { useRef, useEffect, useState } from 'react';
import { Speaker, SimulationSettings, Group } from '../types';
import { calculateSpeedOfSound, dbToLinear, getHeatmapColor, getPhaseColor, getTimeSpreadColor } from '../utils/physics';

interface Props {
  speakers: Speaker[];
  groups: Group[];
  settings: SimulationSettings;
  viewMode: 'SPL' | 'Phase' | 'TimeSpread';
  selectedSpeakerIds: string[];
  onUpdateSpeakerPosition: (id: string, x: number, y: number) => void;
  onSelectSpeakers: (ids: string[]) => void;
  onUndoSnapshot: () => void;
  onAddSpeakerAt?: (x: number, y: number) => void;
  micPosition?: { x: number; y: number } | null;
  onMicMove?: (pos: { x: number; y: number }) => void;
  onZoom?: (factor: number) => void;
}

const SimulationCanvas: React.FC<Props> = ({
  speakers,
  groups,
  settings,
  viewMode,
  selectedSpeakerIds,
  onUpdateSpeakerPosition,
  onSelectSpeakers,
  onUndoSnapshot,
  onAddSpeakerAt,
  micPosition,
  onMicMove,
  onZoom
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  // Dragging State (Moving Mic) // Added
  const isDraggingMicRef = useRef(false);

  // Dragging State (Moving Speakers)
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number, y: number } | null>(null);
  const [initialPositions, setInitialPositions] = useState<Record<string, {x: number, y: number}>>({});
  // Tracks whether an undo snapshot has been recorded for the in-progress drag,
  // so a plain selection-click doesn't pollute the undo history.
  const dragSnapshotTakenRef = useRef(false);
  
  // Box Selection State
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectStart, setSelectStart] = useState<{ x: number, y: number } | null>(null);
  const [selectCurrent, setSelectCurrent] = useState<{ x: number, y: number } | null>(null);

  // Polar Plot State
  const [isPolarExpanded, setIsPolarExpanded] = useState(false);

  // Hover/Offscreen State
  const [hoveredSpeaker, setHoveredSpeaker] = useState<Speaker | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{x: number, y: number} | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const ReMapRef = useRef<Float32Array | null>(null);
  const ImMapRef = useRef<Float32Array | null>(null);
  const MagMapRef = useRef<Float32Array | null>(null);
  const TimeSpreadMapRef = useRef<Float32Array | null>(null);

  const SpXRef = useRef<Float32Array | null>(null);
  const SpYRef = useRef<Float32Array | null>(null);
  const SpGainRef = useRef<Float32Array | null>(null);
  const SpPhaseRef = useRef<Float32Array | null>(null);
  const SpDelayRef = useRef<Float32Array | null>(null);
  const TempMagsRef = useRef<Float32Array | null>(null);
  const TempArrRef = useRef<Float32Array | null>(null);

  const [dimensions, setDimensions] = useState({ w: 600, h: 600 });
  useEffect(() => {
    if(!containerRef.current) return;
    const obs = new ResizeObserver(entries => {
        const { width, height } = entries[0].contentRect;
        setDimensions({ w: width, h: height });
    });
    obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  // Physics constants derived from settings
  const c = calculateSpeedOfSound(settings.temperature);
  const k = (2 * Math.PI * settings.frequency) / c;
  
  // Transform helpers (Decoupled aspect ratio)
  const getUniformScale = () => {
     // Use the zoom value (pixels per meter). Fallback to 20 if undefined.
     return settings.zoom ?? 20;
  };

  const metersToPixels = (meters: number, canvasSize: number, _ignoredVenueSize?: number) => {
    return (meters * getUniformScale()) + (canvasSize / 2);
  };

  const pixelsToMeters = (pixels: number, canvasSize: number, _ignoredVenueSize?: number) => {
    return (pixels - (canvasSize / 2)) / getUniformScale();
  };

  // Helper to determine if a speaker is effectively muted
  const isSpeakerActive = (s: Speaker) => {
    const group = groups.find(g => g.id === s.groupId);
    return !s.mute && (!group || !group.mute);
  };

  // Draw Heatmap.
  // The field computation is the heaviest work in the app and runs on the main
  // thread. We coalesce it into a single pass per animation frame via rAF, so
  // rapid state updates (dragging a slider or a speaker) don't trigger a full
  // synchronous recompute on every React render and freeze the UI.
  useEffect(() => {
    let rafId = 0;
    const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    
    // Resolve Solo Logic
    const anySpeakerSolo = speakers.some(s => s.solo);
    const anyGroupSolo = groups.some(g => g.solo);
    const isSoloActive = anySpeakerSolo || anyGroupSolo;

    const baseActiveSpeakers = speakers
      .filter(s => {
         const group = groups.find(g => g.id === s.groupId);
         const effectivelyMuted = s.mute || (group?.mute ?? false);
         
         if (effectivelyMuted) return false;

         if (isSoloActive) {
            // If solo mode is active, only include if this speaker OR its group is soloed
            return s.solo || (group?.solo ?? false);
         }
         return true;
      })
      .map(s => ({
        ...s,
        linGain: dbToLinear(s.gain),
        phaseShift: -(2 * Math.PI * settings.frequency * (s.delay / 1000)) + (s.polarity ? Math.PI : 0)
      }));

    const generateImageSources = (baseSpeakers: typeof baseActiveSpeakers, w: number, d: number, enable: boolean, coeff: number, order: number) => {
        if (!enable) return baseSpeakers;
        const allSpeakers = [...baseSpeakers];
        for (const s of baseSpeakers) {
            for (let mx = -order; mx <= order; mx++) {
                for (let my = -order; my <= order; my++) {
                    if (mx === 0 && my === 0) continue; 
                    const bounces = Math.abs(mx) + Math.abs(my);
                    if (bounces > order) continue; 
                    const imgX = mx * w + (Math.abs(mx) % 2 === 0 ? s.x : -s.x);
                    const imgY = my * d + (Math.abs(my) % 2 === 0 ? s.y : -s.y);
                    const effectiveGainLinear = s.linGain * Math.pow(coeff, bounces);
                    allSpeakers.push({
                        ...s,
                        x: imgX,
                        y: imgY,
                        linGain: effectiveGainLinear
                    });
                }
            }
        }
        return allSpeakers;
    };

    const activeSpeakers = generateImageSources(
        baseActiveSpeakers, 
        settings.venueWidth, 
        settings.venueDepth, 
        !!settings.enableReflections, 
        settings.reflectionCoefficient ?? 0.8, 
        settings.reflectionOrder ?? 2
    );

    if (activeSpeakers.length === 0) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, width, height);
      return;
    }

    // Dynamic Downscaling to keep performance interactive!
    // Thanks to the new C-style Structure-of-Arrays (SoA) TypedArray optimization, 
    // the compute loop is 10x+ faster without GC memory thrashing. We can afford higher fidelity edges!
    let step = 1; // 1 pixel = 1 compute
    const count = activeSpeakers.length;
    if (count > 800) step = 4;
    else if (count > 300) step = 3;
    else if (count > 50) step = 2; // Keep it high resolution for general arrays

    const calcWidth = Math.max(1, Math.ceil(width / step));
    const calcHeight = Math.max(1, Math.ceil(height / step));

    if (calcWidth <= 1 || calcHeight <= 1) return; // avoid zero dimension crash

    // Reuse an offscreen canvas to prevent memory leak / multiple context crashes
    if (!offscreenCanvasRef.current) {
        offscreenCanvasRef.current = document.createElement('canvas');
    }
    const offscreen = offscreenCanvasRef.current;
    if (offscreen.width !== calcWidth) offscreen.width = calcWidth;
    if (offscreen.height !== calcHeight) offscreen.height = calcHeight;

    const octx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!octx) return;
    
    // Fallback if size changed but ImageData fails internally? usually safe.
    const imageData = octx.createImageData(calcWidth, calcHeight);
    const data = imageData.data;

    let maxPressure = 0;
    
    // Arrays to store result for second pass (normalization) if needed
    const pixelsCount = calcWidth * calcHeight;
    if (!ReMapRef.current || ReMapRef.current.length < pixelsCount) {
        ReMapRef.current = new Float32Array(pixelsCount);
        ImMapRef.current = new Float32Array(pixelsCount);
        MagMapRef.current = new Float32Array(pixelsCount);
        TimeSpreadMapRef.current = new Float32Array(pixelsCount);
    }
    const reMap = ReMapRef.current;
    const imMap = ImMapRef.current;
    const magMap = MagMapRef.current;
    const timeSpreadMap = TimeSpreadMapRef.current;

    // Highly optimized Structure-of-Arrays (SoA) for V8 JIT compilation
    const numSpeakers = activeSpeakers.length;
    if (!SpXRef.current || SpXRef.current.length < numSpeakers) {
        // Expand capacity by generic amounts to avoid resizing frequently
        const cap = numSpeakers + 100;
        SpXRef.current = new Float32Array(cap);
        SpYRef.current = new Float32Array(cap);
        SpGainRef.current = new Float32Array(cap);
        SpPhaseRef.current = new Float32Array(cap);
        SpDelayRef.current = new Float32Array(cap);
        TempMagsRef.current = new Float32Array(cap);
        TempArrRef.current = new Float32Array(cap);
    }
    const spX = SpXRef.current;
    const spY = SpYRef.current;
    const spGain = SpGainRef.current;
    const spPhase = SpPhaseRef.current;
    const spDelay = SpDelayRef.current;

    for (let i = 0; i < numSpeakers; i++) {
       spX[i] = activeSpeakers[i].x;
       spY[i] = activeSpeakers[i].y;
       spGain[i] = activeSpeakers[i].linGain;
       spPhase[i] = activeSpeakers[i].phaseShift;
       spDelay[i] = activeSpeakers[i].delay;
    }

    const isTimeSpread = viewMode === 'TimeSpread';
    // Pre-allocate to avoid GC memory leaks in the inner loop (e.g. millions of arrays)
    const tempMags = TempMagsRef.current;
    const tempArrivals = TempArrRef.current;

    const vWidthHalf = settings.venueWidth / 2;
    const vDepthHalf = settings.venueDepth / 2;

    for (let py = 0; py < calcHeight; py++) {
      const yPixels = py * step;
      const yMeters = pixelsToMeters(yPixels, height, settings.venueDepth);
      
      for (let px = 0; px < calcWidth; px++) {
        const xPixels = px * step;
        const xMeters = pixelsToMeters(xPixels, width, settings.venueWidth);

        const idx = py * calcWidth + px;

        // Skip calculations if outside the room boundaries when Room Boundaries the setting is on
        if (settings.enableReflections) {
           if (Math.abs(xMeters) > vWidthHalf || Math.abs(yMeters) > vDepthHalf) {
               magMap[idx] = -1; // Specific flag for "outside"
               continue;
           }
        }

        let reTotal = 0;
        let imTotal = 0;

        for (let i = 0; i < numSpeakers; i++) {
          const dx = xMeters - spX[i];
          const dy = yMeters - spY[i];
          const r = Math.sqrt(dx * dx + dy * dy);
          const dist = r < 0.1 ? 0.1 : r; 
          const mag = spGain[i] / dist;
          const phase = -k * r + spPhase[i];

          reTotal += mag * Math.cos(phase);
          imTotal += mag * Math.sin(phase);

          if (isTimeSpread && tempMags && tempArrivals) {
              tempMags[i] = mag;
              tempArrivals[i] = (r / c) * 1000 + spDelay[i];
          }
        }
        
        const pressure = Math.sqrt(reTotal * reTotal + imTotal * imTotal);
        
        reMap[idx] = reTotal;
        imMap[idx] = imTotal;
        magMap[idx] = pressure;

        if (isTimeSpread && tempMags && tempArrivals && numSpeakers > 0) {
           let localMaxMag = 0;
           for (let i = 0; i < numSpeakers; i++) {
               if (tempMags[i] > localMaxMag) localMaxMag = tempMags[i];
           }
           
           // Only consider arrivals from speakers within 15dB of the loudest speaker here (0.177 linear)
           const threshold = localMaxMag * 0.177;
           let localMinArrival = Infinity;
           let localMaxArrival = -Infinity;
           
           for (let i = 0; i < numSpeakers; i++) {
               if (tempMags[i] >= threshold) {
                   if (tempArrivals[i] < localMinArrival) localMinArrival = tempArrivals[i];
                   if (tempArrivals[i] > localMaxArrival) localMaxArrival = tempArrivals[i];
               }
           }
           timeSpreadMap[idx] = (localMaxArrival === -Infinity) ? 0 : (localMaxArrival - localMinArrival);
        }

        if (pressure > maxPressure) maxPressure = pressure;
      }
    }

    const minPressure = maxPressure * dbToLinear(-settings.dynamicRange);
    const bg: [number, number, number] = [15, 23, 42]; // Background #0f172a

    for (let i = 0; i < pixelsCount; i++) {
      const p = magMap[i];
      let r = bg[0], g = bg[1], b = bg[2];

      if (p === -1) {
          // Out of room boundaries when Reflection is ON
          // Let it remain bg color
      } else {
          let intensity = 0;
          if (p > minPressure && maxPressure > 0) {
              const dbRelative = 20 * Math.log10(p / maxPressure);
              intensity = Math.max(0, Math.min(1, (dbRelative + settings.dynamicRange) / settings.dynamicRange));
          }

          if (viewMode === 'SPL') {
            if (p > minPressure && intensity > 0) {
                [r, g, b] = getHeatmapColor(intensity);
            }
          } else if (viewMode === 'Phase') {
            if (p > minPressure && p > 0) {
                // Visualize instantaneous real pressure (ripples/wavefronts)
                const cosPhase = reMap[i] / p;
                let waveR = bg[0], waveG = bg[1], waveB = bg[2];
                
                if (cosPhase > 0) {
                    // Peak (Reddish)
                    waveR = bg[0] + (255 - bg[0]) * cosPhase;
                    waveG = bg[1] + (60 - bg[1]) * cosPhase;
                    waveB = bg[2] + (60 - bg[2]) * cosPhase;
                } else {
                    // Trough (Blueish)
                    const v = -cosPhase;
                    waveR = bg[0] + (60 - bg[0]) * v;
                    waveG = bg[1] + (180 - bg[1]) * v;
                    waveB = bg[2] + (255 - bg[2]) * v;
                }

                // Alpha fade into shadows based on intensity curve
                const alpha = Math.pow(intensity, 1.2);
                r = waveR * alpha + bg[0] * (1 - alpha);
                g = waveG * alpha + bg[1] * (1 - alpha);
                b = waveB * alpha + bg[2] * (1 - alpha);
            }
          } else if (viewMode === 'TimeSpread') {
            if (p > minPressure && intensity > 0) {
               const [sr, sg, sb] = getTimeSpreadColor(timeSpreadMap[i]);
               const alpha = Math.pow(intensity, 1.2);
               r = sr * alpha + bg[0] * (1 - alpha);
               g = sg * alpha + bg[1] * (1 - alpha);
               b = sb * alpha + bg[2] * (1 - alpha);
            }
          }
      }
      
      const idx = i * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }

    octx.putImageData(imageData, 0, 0);

    // Draw the scaled offscreen image back to the main canvas
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(offscreen, 0, 0, calcWidth, calcHeight, 0, 0, width, height);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [speakers, groups, settings, k, viewMode, dimensions]);

  // Draw Overlay (grid, speakers, wavefronts, polar plot).
  // Also rAF-throttled: the polar plot recomputes a full multi-frequency
  // directivity sweep, and this effect re-runs on every mouse move during a
  // box-select, so coalescing to one draw per frame avoids redundant work.
  useEffect(() => {
    let rafId = 0;
    const draw = () => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    ctx.clearRect(0, 0, width, height);

    // Grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    
    const startX = Math.ceil(-settings.venueWidth / 2);
    const endX = Math.floor(settings.venueWidth / 2);
    const labelSpacingX = Math.max(1, Math.ceil(settings.venueWidth / 15));

    for (let x = startX; x <= endX; x++) {
        const px = metersToPixels(x, width, settings.venueWidth);
        ctx.strokeStyle = x === 0 ? 'rgba(255, 255, 255, 0.3)' : 'rgba(255, 255, 255, 0.05)';
        ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, height); ctx.stroke();
        
        if (x % labelSpacingX === 0) {
             ctx.fillStyle = x === 0 ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.3)';
             ctx.font = '10px sans-serif';
             ctx.fillText(`${x}m`, px + 2, height - 5);
        }
    }

    const startY = Math.ceil(-settings.venueDepth / 2);
    const endY = Math.floor(settings.venueDepth / 2);
    const labelSpacingY = Math.max(1, Math.ceil(settings.venueDepth / 15));

    for (let y = startY; y <= endY; y++) {
        const py = metersToPixels(y, height, settings.venueDepth);
        ctx.strokeStyle = y === 0 ? 'rgba(255, 255, 255, 0.3)' : 'rgba(255, 255, 255, 0.05)';
        ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(width, py); ctx.stroke();
        
        if (y % labelSpacingY === 0) {
             ctx.fillStyle = y === 0 ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.3)';
             ctx.font = '10px sans-serif';
             if (y !== 0) ctx.fillText(`${y}m`, 5, py - 2);
        }
    }

    // Phase Wavefronts for Selected Speakers
    if (viewMode === 'Phase' && selectedSpeakerIds.length > 0) {
      // Use setting or default to 12
      const maxRings = settings.phaseLineDensity || 12;

      selectedSpeakerIds.forEach(id => {
        const s = speakers.find(sp => sp.id === id);
        if (!s) return;
        
        const phaseShift = -(2 * Math.PI * settings.frequency * (s.delay / 1000)) + (s.polarity ? Math.PI : 0);
        const lambda = c / settings.frequency; 
        const base_r = (phaseShift / (2 * Math.PI)) * lambda;
        const start_m = Math.ceil(-base_r / lambda);
        const maxDistMeters = Math.sqrt(settings.venueWidth**2 + settings.venueDepth**2);
        const sx = metersToPixels(s.x, width, settings.venueWidth);
        const sy = metersToPixels(s.y, height, settings.venueDepth);
        const scale = getUniformScale();

        ctx.lineWidth = 1;
        
        // Peaks
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.setLineDash([]);
        let ringCount = 0;
        for (let m = start_m; ; m++) {
            const r = base_r + m * lambda;
            if (r > maxDistMeters || ringCount >= maxRings) break;
            // Ensure we don't draw negative radii or very small noise
            if (r > 0) {
               const radiusPx = r * scale;
               ctx.beginPath(); ctx.arc(sx, sy, radiusPx, 0, 2 * Math.PI); ctx.stroke();
               ringCount++;
            }
        }

        // Troughs
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.setLineDash([4, 4]);
        const base_r_trough = base_r - (lambda / 2);
        const start_m_trough = Math.ceil(-base_r_trough / lambda);
        
        ringCount = 0;
        for (let m = start_m_trough; ; m++) {
              const r = base_r_trough + m * lambda;
              if (r > maxDistMeters || ringCount >= maxRings) break;
              if (r > 0) {
                  const radiusPx = r * scale;
                  ctx.beginPath(); ctx.arc(sx, sy, radiusPx, 0, 2 * Math.PI); ctx.stroke();
                  ringCount++;
              }
        }
      });
      ctx.setLineDash([]); 
    }

    // Selection Box
    if (isSelecting && selectStart && selectCurrent) {
        const x = Math.min(selectStart.x, selectCurrent.x);
        const y = Math.min(selectStart.y, selectCurrent.y);
        const w = Math.abs(selectCurrent.x - selectStart.x);
        const h = Math.abs(selectCurrent.y - selectStart.y);

        ctx.fillStyle = 'rgba(59, 130, 246, 0.2)';
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1;
        
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
    }

    // Speakers
    speakers.forEach(s => {
      const x = metersToPixels(s.x, width, settings.venueWidth);
      const y = metersToPixels(s.y, height, settings.venueDepth);
      
      const isSelected = selectedSpeakerIds.includes(s.id);
      const group = groups.find(g => g.id === s.groupId);
      const color = group ? group.color : '#3b82f6'; 
      const isMuted = s.mute || (group?.mute ?? false);

      // Selection Ring
      if (isSelected) {
          ctx.beginPath();
          ctx.arc(x, y, 12, 0, 2 * Math.PI);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(x, y, 8, 0, 2 * Math.PI);
      
      if (isMuted) {
          ctx.fillStyle = '#ef4444';
      } else {
          ctx.fillStyle = color;
      }
      
      ctx.fill();
      
      // Border
      ctx.lineWidth = 2;
      ctx.strokeStyle = isSelected ? '#fff' : (group ? '#fff' : '#ccc');
      ctx.stroke();

      // Label
      ctx.fillStyle = '#fff';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      
      const label = s.name;
      ctx.fillText(label, x, y - 15);
    });

    // Center Axes (adds spatial reasoning)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(width / 2, 0); ctx.lineTo(width / 2, height);
    ctx.moveTo(0, height / 2); ctx.lineTo(width, height / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Canvas Room Boundary Drawing
    if (settings.enableReflections) {
       const w2 = Math.round(settings.venueWidth * 10) / 20; // Safe div by 2 for decimals
       const d2 = Math.round(settings.venueDepth * 10) / 20;

       const pxLeft = metersToPixels(-settings.venueWidth / 2, width);
       const pxRight = metersToPixels(settings.venueWidth / 2, width);
       const pyTop = metersToPixels(-settings.venueDepth / 2, height);
       const pyBottom = metersToPixels(settings.venueDepth / 2, height);
       const roomW = pxRight - pxLeft;
       const roomH = pyBottom - pyTop;

       // Hard border
       ctx.strokeStyle = '#f59e0b'; // amber-500
       ctx.lineWidth = 4;
       ctx.strokeRect(pxLeft, pyTop, roomW, roomH);

       // Inner glow
       ctx.strokeStyle = 'rgba(245, 158, 11, 0.3)';
       ctx.lineWidth = 12;
       ctx.strokeRect(pxLeft, pyTop, roomW, roomH);
       
       ctx.fillStyle = '#f59e0b';
       ctx.textBaseline = 'top';
       ctx.font = 'bold 10px sans-serif';
       ctx.textAlign = 'left';
       // Info tag
       ctx.fillText(`ROOM MODE ON (Reflectivity: ${Math.round((settings.reflectionCoefficient ?? 0.8)*100)}% | Size: ${Math.round(settings.venueWidth)}m x ${Math.round(settings.venueDepth)}m)`, pxLeft + 10, pyTop + 10);

       // Wall axis markers
       ctx.font = '10px monospace';
       ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
       
       // Left Wall
       ctx.textAlign = 'left';
       ctx.textBaseline = 'middle';
       ctx.fillText(`← -${w2}m`, pxLeft + 8, height / 2);
       
       // Right Wall
       ctx.textAlign = 'right';
       ctx.fillText(`+${w2}m →`, pxRight - 8, height / 2);

       // Top Wall (Rear)
       ctx.textAlign = 'center';
       ctx.textBaseline = 'top';
       ctx.fillText(`↑ -${d2}m (Rear)`, width / 2, pyTop + 8);

       // Bottom Wall (Front)
       ctx.textBaseline = 'bottom';
       ctx.fillText(`↓ +${d2}m (Front)`, width / 2, pyBottom - 18);
    }

    if (settings.showPolarPlot) {
      const polarFreqs = [30, 45, 60, 75, 90, 110];
      const polarColors = ["#ef4444", "#f59e0b", "#10b981", "#06b6d4", "#3b82f6", "#8b5cf6"];

      const numPoints = 120; // 3 deg resolution
      const farFieldDist = Math.max(settings.venueDepth, settings.venueWidth) * 5; // true far-field

      const anyGroupSolo = groups.some(g => g.solo);
      const isSoloActive = speakers.some(s => s.solo) || anyGroupSolo;
      const compActiveSpeakers = speakers.filter(s => {
          const group = groups.find(g => g.id === s.groupId);
          if (s.mute || (group?.mute ?? false)) return false;
          if (isSoloActive) return s.solo || (group?.solo ?? false);
          return true;
      }).map(s => ({
          ...s,
          linGain: dbToLinear(s.gain)
      }));

      const drawPolarPlot = (freqs: number[], colors: string[], cx: number, cy: number, radius: number, label: string) => {
         // Background
         ctx.beginPath();
         ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
         ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
         ctx.fill();
         ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
         ctx.lineWidth = 1;
         ctx.stroke();

         // Concentric circles (0, -12, -24 dB)
         [0.5, 1.0].forEach(r => {
             ctx.beginPath();
             ctx.arc(cx, cy, radius * r, 0, 2 * Math.PI);
             ctx.stroke();
         });

         // Crosshairs
         ctx.beginPath();
         ctx.moveTo(cx, cy - radius);
         ctx.lineTo(cx, cy + radius);
         ctx.moveTo(cx - radius, cy);
         ctx.lineTo(cx + radius, cy);
         ctx.stroke();

         freqs.forEach((freq, fIdx) => {
            const kFreq = (2 * Math.PI * freq) / c;
            let maxPolarPressure = 0;
            const polarData = new Float32Array(numPoints);

            for (let i = 0; i < numPoints; i++) {
               const angle = (i / numPoints) * 2 * Math.PI; 
               // Map Top to 0 deg/front (sin for x, -cos for y)
               const xMeters = farFieldDist * Math.sin(angle); 
               const yMeters = -farFieldDist * Math.cos(angle); 

               let reTotal = 0;
               let imTotal = 0;

               for (const s of compActiveSpeakers) {
                  const dx = xMeters - s.x;
                  const dy = yMeters - s.y;
                  const r = Math.sqrt(dx * dx + dy * dy);
                  const dist = Math.max(r, 0.1);
                  const mag = s.linGain / dist;
                  const phaseShift = -(2 * Math.PI * freq * (s.delay / 1000)) + (s.polarity ? Math.PI : 0);
                  const phase = -kFreq * r + phaseShift;

                  reTotal += mag * Math.cos(phase);
                  imTotal += mag * Math.sin(phase);
               }
               
               const pressure = Math.sqrt(reTotal * reTotal + imTotal * imTotal);
               polarData[i] = pressure;
               if (pressure > maxPolarPressure) maxPolarPressure = pressure;
            }

            if (maxPolarPressure > 0) {
               ctx.beginPath();
               for (let i = 0; i < numPoints; i++) {
                   const angle = (i / numPoints) * 2 * Math.PI;
                   const dbRel = 20 * Math.log10(polarData[i] / maxPolarPressure);
                   const dBScale = 24; // map -24dB to center
                   let normalizedR = (dbRel + dBScale) / dBScale;
                   normalizedR = Math.max(0, Math.min(1, normalizedR));
                   
                   const px = cx + Math.sin(angle) * (radius * normalizedR);
                   const py = cy - Math.cos(angle) * (radius * normalizedR);
                   
                   if (i === 0) ctx.moveTo(px, py);
                   else ctx.lineTo(px, py);
               }
               ctx.closePath();
               ctx.strokeStyle = colors[fIdx];
               ctx.lineWidth = freqs.length > 1 ? 1.5 : 2;
               ctx.stroke();
               
               if (freqs.length === 1) {
                  ctx.fillStyle = colors[fIdx] + '40';
                  ctx.fill();
               }
            }
         });
         
         ctx.fillStyle = 'rgba(255,255,255,0.8)';
         ctx.font = '10px sans-serif';
         ctx.textAlign = 'center';
         ctx.fillText(label, cx, cy + radius + 14);
      };

      if (!isPolarExpanded) {
         const polarRadius = 50; 
         const centerX = width - polarRadius - 20;
         const centerY = height - polarRadius - 25;
         drawPolarPlot(polarFreqs, polarColors, centerX, centerY, polarRadius, 'Array (Click Expand)');
      } else {
         const maxGridRadius = 40;
         const totalWidthWanted = width - 40;
         const possibleRadius = (totalWidthWanted - 50) / 12;
         const gridRadius = Math.max(20, Math.min(maxGridRadius, possibleRadius));
         const spacing = (totalWidthWanted - 12 * gridRadius) / 5;
         
         const startX = 20 + gridRadius;
         const cy = height - gridRadius - 25;

         ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
         ctx.fillRect(0, height - gridRadius * 2 - 50, width, gridRadius * 2 + 50);
         
         ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
         ctx.textAlign = 'center';
         ctx.font = '10px sans-serif';
         ctx.fillText('CLICK TO FOLD', width / 2, height - gridRadius * 2 - 40);

         polarFreqs.forEach((freq, i) => {
            const cx = startX + i * (gridRadius * 2 + spacing);
            drawPolarPlot([freq], [polarColors[i]], cx, cy, gridRadius, `${freq}Hz`);
         });
      }
    }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [speakers, groups, settings, selectedSpeakerIds, viewMode, c, k, isSelecting, selectStart, selectCurrent, isPolarExpanded]);

  const micCanvasRef = useRef<HTMLCanvasElement>(null);

  // Draw Fast Interaction Layer (Mic)
  useEffect(() => {
    const canvas = micCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    if (micPosition) {
       const mx = metersToPixels(micPosition.x, width, settings.venueWidth);
       const my = metersToPixels(micPosition.y, height, settings.venueDepth);
       
       // Outer ring
       ctx.strokeStyle = '#10b981'; // emerald-500
       ctx.lineWidth = 1;
       ctx.beginPath();
       ctx.arc(mx, my, 12, 0, 2 * Math.PI);
       ctx.stroke();

       // Inner body
       ctx.fillStyle = '#10b981';
       ctx.beginPath();
       ctx.arc(mx, my, 6, 0, 2 * Math.PI);
       ctx.fill();

       // Crosshair guides
       ctx.strokeStyle = 'rgba(16, 185, 129, 0.2)';
       ctx.setLineDash([2, 4]);
       ctx.beginPath();
       ctx.moveTo(0, my); ctx.lineTo(width, my);
       ctx.moveTo(mx, 0); ctx.lineTo(mx, height);
       ctx.stroke();
       ctx.setLineDash([]);

       // Label
       ctx.fillStyle = '#fff';
       ctx.textBaseline = 'middle';
       ctx.font = 'bold 10px sans-serif';
       ctx.textAlign = 'center';
       ctx.fillText('MIC', mx, my - 18);
    }
  }, [micPosition, settings.venueWidth, settings.venueDepth, dimensions]);

  // Interaction Handlers
  const handleDoubleClick = (e: React.MouseEvent) => {
    if (!onAddSpeakerAt) return;
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    const width = overlayRef.current!.width;
    const height = overlayRef.current!.height;
    
    for (let i = speakers.length - 1; i >= 0; i--) {
      const s = speakers[i];
      const sx = metersToPixels(s.x, width, settings.venueWidth);
      const sy = metersToPixels(s.y, height, settings.venueDepth);
      if (Math.sqrt((mouseX - sx) ** 2 + (mouseY - sy) ** 2) < 15) {
        return; // Clicked on a speaker
      }
    }

    onUndoSnapshot();
    const xMeters = pixelsToMeters(mouseX, width, settings.venueWidth);
    const yMeters = pixelsToMeters(mouseY, height, settings.venueDepth);
    onAddSpeakerAt(Math.round(xMeters * 100) / 100, Math.round(yMeters * 100) / 100);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return;
    
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Hit test
    let clickedId: string | null = null;
    const width = overlayRef.current!.width;
    const height = overlayRef.current!.height;

    // Hit test for Polar Plot first!
    if (settings.showPolarPlot) {
       if (!isPolarExpanded) {
           const polarRadius = 50; 
           const centerX = width - polarRadius - 20;
           const centerY = height - polarRadius - 25;
           if (Math.sqrt((mouseX - centerX)**2 + (mouseY - centerY)**2) < polarRadius + 15) {
               setIsPolarExpanded(true);
               return;
           }
       } else {
           // Expanded area click (bottom section)
           if (mouseY > height - 130) {
               setIsPolarExpanded(false);
               return;
           }
       }
    }

    // Check hit on Mic first
    if (micPosition && onMicMove) {
      const micPx = metersToPixels(micPosition.x, width, settings.venueWidth);
      const micPy = metersToPixels(micPosition.y, height, settings.venueDepth);
      if (Math.sqrt((mouseX - micPx) ** 2 + (mouseY - micPy) ** 2) < 20) {
        isDraggingMicRef.current = true;
        return;
      }
    }

    for (let i = speakers.length - 1; i >= 0; i--) {
      const s = speakers[i];
      const width = overlayRef.current!.width;
      const height = overlayRef.current!.height;
      const sx = metersToPixels(s.x, width, settings.venueWidth);
      const sy = metersToPixels(s.y, height, settings.venueDepth);
      
      const dist = Math.sqrt((mouseX - sx) ** 2 + (mouseY - sy) ** 2);
      if (dist < 15) {
        clickedId = s.id;
        break;
      }
    }

    if (clickedId) {
        // --- SPEAKER CLICK ---
        // Note: undo snapshot is deferred until an actual drag begins (see handleMouseMove),
        // so a plain selection-click doesn't add a no-op entry to the undo history.
        dragSnapshotTakenRef.current = false;

        const isShift = e.shiftKey;
        let newSelection = [...selectedSpeakerIds];

        if (isShift) {
            if (newSelection.includes(clickedId)) {
                newSelection = newSelection.filter(id => id !== clickedId);
            } else {
                newSelection.push(clickedId);
            }
        } else {
            if (!newSelection.includes(clickedId)) {
                newSelection = [clickedId];
            }
        }
        
        onSelectSpeakers(newSelection);
        
        // Setup Drag
        setIsDragging(true);
        setDragStart({ x: mouseX, y: mouseY });
        
        setHoveredSpeaker(null);
        setTooltipPos(null);

        const positions: Record<string, {x: number, y: number}> = {};
        speakers.forEach(s => {
            if (newSelection.includes(s.id)) {
                positions[s.id] = { x: s.x, y: s.y };
            }
        });
        setInitialPositions(positions);
    } else {
        // --- BACKGROUND CLICK (Start Box Select) ---
        setIsSelecting(true);
        setSelectStart({ x: mouseX, y: mouseY });
        setSelectCurrent({ x: mouseX, y: mouseY });

        // If shift is NOT held, clear current selection immediately
        if (!e.shiftKey) {
            onSelectSpeakers([]);
        }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return;

    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    const width = overlayRef.current!.width;
    const height = overlayRef.current!.height;

    // --- Drag Mic Logic ---
    if (isDraggingMicRef.current && onMicMove) {
        const xMeters = pixelsToMeters(mouseX, width, settings.venueWidth);
        const yMeters = pixelsToMeters(mouseY, height, settings.venueDepth);
        onMicMove({ x: xMeters, y: yMeters });
        return;
    }

    // --- Drag Speaker Logic ---
    if (isDragging && dragStart && selectedSpeakerIds.length > 0) {
        const deltaPixelsX = mouseX - dragStart.x;
        const deltaPixelsY = mouseY - dragStart.y;

        // Record one undo snapshot the first time the pointer actually moves,
        // capturing the pre-drag positions exactly once per drag.
        if (!dragSnapshotTakenRef.current && (Math.abs(deltaPixelsX) > 1 || Math.abs(deltaPixelsY) > 1)) {
            onUndoSnapshot();
            dragSnapshotTakenRef.current = true;
        }

        const scale = getUniformScale();
        const deltaMetersX = deltaPixelsX / scale;
        const deltaMetersY = deltaPixelsY / scale;

        selectedSpeakerIds.forEach(id => {
            const initial = initialPositions[id];
            if (initial) {
                const newX = initial.x + deltaMetersX;
                const newY = initial.y + deltaMetersY;
                onUpdateSpeakerPosition(id, newX, newY);
            }
        });
        return;
    }

    // --- Box Selection Logic ---
    if (isSelecting) {
        setSelectCurrent({ x: mouseX, y: mouseY });
        return;
    }

    // --- Hover Logic (Phase Mode) ---
    if (viewMode === 'Phase') {
        let foundSpeaker: Speaker | null = null;
        for (let i = speakers.length - 1; i >= 0; i--) {
            const s = speakers[i];
            const sx = metersToPixels(s.x, width, settings.venueWidth);
            const sy = metersToPixels(s.y, height, settings.venueDepth);
            const dist = Math.sqrt((mouseX - sx) ** 2 + (mouseY - sy) ** 2);
            if (dist < 15) {
                foundSpeaker = s;
                break;
            }
        }

        if (foundSpeaker) {
            setHoveredSpeaker(foundSpeaker);
            setTooltipPos({ x: e.clientX, y: e.clientY });
        } else {
            setHoveredSpeaker(null);
            setTooltipPos(null);
        }
    } else if (hoveredSpeaker) {
        setHoveredSpeaker(null);
        setTooltipPos(null);
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    // --- Box Selection End ---
    if (isSelecting && selectStart && selectCurrent) {
        const xMin = Math.min(selectStart.x, selectCurrent.x);
        const xMax = Math.max(selectStart.x, selectCurrent.x);
        const yMin = Math.min(selectStart.y, selectCurrent.y);
        const yMax = Math.max(selectStart.y, selectCurrent.y);

        // Don't select if it was just a tiny click-like movement (< 2px)
        const isDragBox = Math.abs(selectCurrent.x - selectStart.x) > 2 || Math.abs(selectCurrent.y - selectStart.y) > 2;
        
        if (isDragBox) {
            const newSelection = e.shiftKey ? [...selectedSpeakerIds] : [];
            const width = overlayRef.current!.width;
            const height = overlayRef.current!.height;

            speakers.forEach(s => {
                const sx = metersToPixels(s.x, width, settings.venueWidth);
                const sy = metersToPixels(s.y, height, settings.venueDepth);

                if (sx >= xMin && sx <= xMax && sy >= yMin && sy <= yMax) {
                    if (!newSelection.includes(s.id)) {
                        newSelection.push(s.id);
                    }
                }
            });
            onSelectSpeakers(newSelection);
        }
    }

    // Reset Dragging
    setIsDragging(false);
    setDragStart(null);
    setInitialPositions({});
    
    // Reset Selection Box
    setIsSelecting(false);
    setSelectStart(null);
    setSelectCurrent(null);

    // Reset Mic Drag
    isDraggingMicRef.current = false;

    // Reset Hover
    setHoveredSpeaker(null);
    setTooltipPos(null);
  };

  return (
    <div ref={containerRef} className="relative w-full h-full bg-slate-900 rounded-lg overflow-hidden border border-slate-700 shadow-inner cursor-crosshair">
      <canvas 
        ref={canvasRef}
        width={dimensions.w}
        height={dimensions.h}
        className="absolute top-0 left-0 w-full h-full pointer-events-none"
      />
      <canvas 
        ref={overlayRef}
        width={dimensions.w}
        height={dimensions.h}
        className="absolute top-0 left-0 w-full h-full pointer-events-none"
      />
      <canvas 
        ref={micCanvasRef}
        width={dimensions.w}
        height={dimensions.h}
        className="absolute top-0 left-0 w-full h-full focus:outline-none"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        onWheel={(e) => {
           if (onZoom) {
              if (e.deltaY > 0) onZoom(0.9);
              else if (e.deltaY < 0) onZoom(1.1);
           }
        }}
        tabIndex={0}
      />
      
      {/* Tooltip for Phase View */}
      {hoveredSpeaker && tooltipPos && viewMode === 'Phase' && (
        <div 
          style={{ 
            position: 'fixed', 
            left: tooltipPos.x + 15, 
            top: tooltipPos.y + 15,
            zIndex: 50
          }} 
          className="bg-slate-800 border border-slate-600 p-2 rounded shadow-lg text-xs pointer-events-none"
        >
          <div className="font-bold text-white mb-1">{hoveredSpeaker.name}</div>
          <div className="text-slate-300">λ: {(c / settings.frequency).toFixed(2)} m</div>
          <div className="text-slate-300">
             Phase Offset: {((-360 * settings.frequency * (hoveredSpeaker.delay / 1000) + (hoveredSpeaker.polarity ? 180 : 0)) % 360).toFixed(1)}°
          </div>
          <div className="text-slate-400 text-[10px] mt-1 border-t border-slate-700 pt-1">
             Delay: {hoveredSpeaker.delay.toFixed(2)}ms {hoveredSpeaker.polarity ? '(Inv)' : ''}
          </div>
        </div>
      )}

      <div className="absolute top-4 left-4 pointer-events-none bg-black/60 backdrop-blur text-xs text-white p-2 rounded">
        <div>Resolution: {Math.round(dimensions.w)}px</div>
        <div>Scale: {(settings.venueWidth / dimensions.w * 100).toFixed(1)} cm/px</div>
      </div>
    </div>
  );
};

export default SimulationCanvas;