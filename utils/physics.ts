export const SPEED_OF_SOUND_20C = 343; // m/s

export function calculateSpeedOfSound(temperature: number): number {
  return 331.3 + 0.606 * temperature;
}

export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

export function linearToDb(linear: number): number {
  return 20 * Math.log10(linear);
}

// Map a normalized value (0-1) to a heatmap color (Black -> Blue -> Cyan -> Green -> Yellow -> Red -> White)
export function getHeatmapColor(value: number): [number, number, number] {
  // Clamp value
  const v = Math.max(0, Math.min(1, value));
  
  // Color stops
  // 0.0: Black
  // 0.2: Blue
  // 0.4: Cyan
  // 0.6: Green
  // 0.8: Yellow
  // 1.0: Red -> White tip
  
  let r = 0, g = 0, b = 0;

  if (v < 0.2) {
    // Black to Blue
    b = (v / 0.2) * 255;
  } else if (v < 0.4) {
    // Blue to Cyan
    b = 255;
    g = ((v - 0.2) / 0.2) * 255;
  } else if (v < 0.6) {
    // Cyan to Green
    b = 255 - ((v - 0.4) / 0.2) * 255;
    g = 255;
  } else if (v < 0.8) {
    // Green to Yellow
    g = 255;
    r = ((v - 0.6) / 0.2) * 255;
  } else if (v < 0.95) {
    // Yellow to Red
    r = 255;
    g = 255 - ((v - 0.8) / 0.15) * 255;
  } else {
    // Red to White (clipping/hot)
    r = 255;
    g = ((v - 0.95) / 0.05) * 255;
    b = ((v - 0.95) / 0.05) * 255;
  }

  return [Math.round(r), Math.round(g), Math.round(b)];
}

// Map phase radians (-PI to PI) to a cyclic HSV color
export function getPhaseColor(radians: number): [number, number, number] {
  // Map -PI..PI to 0..1
  let t = (radians + Math.PI) / (2 * Math.PI);
  // Clamp/Wrap to ensure 0-1 range
  t = t - Math.floor(t);

  // HSV to RGB conversion with Saturation=1, Value=1
  const i = Math.floor(t * 6);
  const f = t * 6 - i;
  const p = 0;
  const q = 1 - f;
  const u = f; // 't' in standard algo, renamed

  let r=0, g=0, b=0;
  switch (i % 6) {
      case 0: r = 1; g = u; b = 0; break;
      case 1: r = q; g = 1; b = 0; break;
      case 2: r = 0; g = 1; b = u; break;
      case 3: r = 0; g = q; b = 1; break;
      case 4: r = u; g = 0; b = 1; break;
      case 5: r = 1; g = 0; b = q; break;
  }
  
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

// Maps time spread difference to color (0ms: Green, 15ms: Yellow, 30ms+: Red)
export function getTimeSpreadColor(spreadMs: number): [number, number, number] {
  const maxS = 24.0; // 24ms is severely smeared
  const intensity = Math.max(0, Math.min(1, spreadMs / maxS));
  let r = 0, g = 0, b = 0;
  
  if (intensity < 0.3) {
      // 0 to 0.3: Deep Green to Green
      r = 0;
      g = 150 + ((intensity / 0.3) * 105);
      b = 0;
  } else if (intensity < 0.6) {
      // 0.3 to 0.6: Green to Yellow
      const ratio = (intensity - 0.3) / 0.3;
      r = ratio * 255;
      g = 255;
      b = 0;
  } else {
      // 0.6 to 1.0+: Yellow to Red
      const ratio = Math.min(1, (intensity - 0.6) / 0.4);
      r = 255;
      g = 255 * (1 - ratio);
      b = 0;
  }
  return [Math.floor(r), Math.floor(g), Math.floor(b)];
}