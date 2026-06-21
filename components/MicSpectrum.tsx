import React, { useMemo } from 'react';
import { Speaker, Group, SimulationSettings } from '../types';
import { calculateSpeedOfSound, dbToLinear } from '../utils/physics';

interface Props {
  speakers: Speaker[];
  groups: Group[];
  settings: SimulationSettings;
  micPosition: { x: number; y: number } | null;
}

const MicSpectrum: React.FC<Props> = ({ speakers, groups, settings, micPosition }) => {
  if (!micPosition) return null;

  const width = 300;
  const height = 150;
  const margin = { top: 20, right: 20, bottom: 30, left: 40 };
  const graphWidth = width - margin.left - margin.right;
  const graphHeight = height - margin.top - margin.bottom;

  // Spectrum parameters
  const minFreq = 20;
  const maxFreq = 150; // standard sub range
  const minDb = -36;
  const maxDb = 12;

  const c = calculateSpeedOfSound(settings.temperature);

  const spectrumData = useMemo(() => {
    // 1. Resolve active speakers according to solo/mute
    const anySpeakerSolo = speakers.some((s) => s.solo);
    const anyGroupSolo = groups.some((g) => g.solo);
    const isSoloActive = anySpeakerSolo || anyGroupSolo;

    const baseSpeakers = speakers
      .filter((s) => {
        const group = groups.find((g) => g.id === s.groupId);
        const effectivelyMuted = s.mute || (group?.mute ?? false);
        if (effectivelyMuted) return false;
        if (isSoloActive) {
          return s.solo || (group?.solo ?? false);
        }
        return true;
      })
      .map((s) => ({
        ...s,
        linGain: dbToLinear(s.gain),
      }));

    // 2. Generate Image Sources (if reflections are enabled)
    const generateImageSources = () => {
      const enable = !!settings.enableReflections;
      if (!enable) return baseSpeakers;
      
      const coeff = settings.reflectionCoefficient ?? 0.8;
      const order = settings.reflectionOrder ?? 2;
      const w = settings.venueWidth;
      const d = settings.venueDepth;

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
              linGain: effectiveGainLinear,
            });
          }
        }
      }
      return allSpeakers;
    };

    const allSpeakers = generateImageSources();
    if (allSpeakers.length === 0) return [];

    // Precalculate items
    const speakerOpts = allSpeakers.map(s => {
       const dx = micPosition.x - s.x;
       const dy = micPosition.y - s.y;
       const r = Math.max(Math.sqrt(dx * dx + dy * dy), 0.1);
       const mag = s.linGain / r;
       const delaySec = s.delay / 1000;
       return {
           r,
           mag,
           delaySec,
           polarityShift: s.polarity ? Math.PI : 0
       };
    });

    const data: { f: number; db: number }[] = [];

    // Calculate magnitude for each frequency
    for (let f = minFreq; f <= maxFreq; f++) {
      const k = (2 * Math.PI * f) / c;
      const omega = 2 * Math.PI * f; // wait, phase shift uses omega * delay
      let re = 0,
        im = 0;

      for (let i = 0; i < speakerOpts.length; i++) {
        const s = speakerOpts[i];
        const phaseShift = -(omega * s.delaySec) + s.polarityShift;
        const phase = -k * s.r + phaseShift;

        re += s.mag * Math.cos(phase);
        im += s.mag * Math.sin(phase);
      }

      const pressure = Math.sqrt(re * re + im * im);
      const db = pressure > 0 ? 20 * Math.log10(pressure) : -100;
      data.push({ f, db });
    }

    return data;
  }, [speakers, groups, settings, micPosition, c]);

  if (!spectrumData.length) return null;

  // Scales
  const getX = (f: number) => ((f - minFreq) / (maxFreq - minFreq)) * graphWidth;
  const getY = (db: number) => graphHeight - ((Math.min(Math.max(db, minDb), maxDb) - minDb) / (maxDb - minDb)) * graphHeight;

  // Ticks
  const xTicks = [];
  for (let f = minFreq; f <= maxFreq; f += 5) xTicks.push(f);
  
  const yTicks = [];
  for (let db = minDb; db <= maxDb; db += 3) yTicks.push(db);

  // Path data
  const pathD = `M ${spectrumData.map((d) => `${getX(d.f)},${getY(d.db)}`).join(' L ')}`;

  return (
    <div className="absolute top-4 left-4 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl p-2 z-10 select-none pointer-events-none">
      <div className="flex justify-between items-center mb-1 w-[300px]">
        <h3
          className="text-[10px] font-bold uppercase text-brand-400 tracking-widest pl-2"
          title="Relative magnitude (uncalibrated dB). Useful for comparing the shape of the response across frequencies and mic positions, not as an absolute SPL reading."
        >
          Mic Spectrum <span className="text-slate-500">(rel. dB)</span>
        </h3>
        <span className="text-[10px] text-slate-500 font-mono pr-2">Pos: {micPosition.x.toFixed(1)}m, {micPosition.y.toFixed(1)}m</span>
      </div>
      <svg width={width} height={height} className="block overflow-visible relative">
        <g transform={`translate(${margin.left}, ${margin.top})`}>
          {/* Y Grid */}
          {yTicks.map(db => (
            <g key={db} transform={`translate(0, ${getY(db)})`}>
                <line x1={0} x2={graphWidth} stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
                {(db % 6 === 0) && (
                    <text x={-5} y={3} fontSize="8" fill="#64748b" textAnchor="end">{db}dB</text>
                )}
            </g>
          ))}
          {/* X Grid (every 5Hz) */}
          {xTicks.map(f => (
            <g key={f} transform={`translate(${getX(f)}, 0)`}>
                <line y1={0} y2={graphHeight} stroke={f % 20 === 0 ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.04)"} strokeWidth={1} />
                {(f % 20 === 0) && (
                    <text x={0} y={graphHeight + 12} fontSize="8" fill="#64748b" textAnchor="middle">{f}</text>
                )}
            </g>
          ))}
          
          <rect width={graphWidth} height={graphHeight} fill="none" stroke="#334155" strokeWidth={1} />

          {/* Spectrum Line */}
          <path d={pathD} fill="none" stroke="#10b981" strokeWidth={2} strokeLinejoin="round" />
        </g>
      </svg>
    </div>
  );
};

export default MicSpectrum;
