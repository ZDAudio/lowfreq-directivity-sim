export interface Position {
  x: number; // meters
  y: number; // meters
}

export interface Group {
  id: string;
  name: string;
  color: string;
  mute: boolean;
  solo: boolean;
}

export interface Speaker {
  id: string;
  groupId?: string; // Optional reference to a group
  x: number; // meters from center
  y: number; // meters from center
  z: number; // height (reserved for 3D future use, default 0)
  gain: number; // dB
  delay: number; // milliseconds
  polarity: boolean; // true = inverted
  mute: boolean;
  solo: boolean;
  name: string;
}

export interface SimulationSettings {
  frequency: number; // Hz
  temperature: number; // Celsius
  venueWidth: number; // meters
  venueDepth: number; // meters
  dynamicRange: number; // dB (heatmap range)
  phaseLineDensity: number; // Number of wavefront circles to draw per speaker
  showPolarPlot?: boolean; // Show mini polar plot overlay
  enableReflections?: boolean; // Toggle room boundary mode
  reflectionCoefficient?: number; // 0 to 1 (Wall Reflectivity)
  reflectionOrder?: number; // Number of bounces
  zoom?: number; // UI scaling factor
}