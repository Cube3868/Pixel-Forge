export interface AnimationSuggestion {
  label: string;   // e.g., "Walk Down" or "Fire"
  prompt: string;  // e.g., "walking towards camera" or "muzzle flash and recoil"
  frames: number;  // e.g., 4 or 6
}

export interface AssetDNA {
  name: string;
  description: string;
  archetype: string; // 'character', 'weapon', 'prop', 'vehicle', etc.
  suggestedAnimations: AnimationSuggestion[];
}

export interface AssetJob {
  id: string;
  type: 'baseline' | 'animation';
  label: string; // e.g., "Baseline" or "Walk Down #1"
  prompt: string;
  status: 'pending' | 'generating' | 'validating' | 'fixing' | 'review' | 'processing' | 'complete' | 'failed';
  rawImage?: string; // Base64 data uri of original generation (Green BG)
  processedImage?: string; // Base64 data uri of transparent PNG
  selected?: boolean; // UI state for batch actions
  critique?: string; // If the AI auto-fixed this, what was wrong?
}

export interface ProjectManifest {
  dna: AssetDNA;
  created_at: string;
  assets: {
    label: string;
    file_name: string;
  }[];
}

export type AppState = 
  | { status: 'idle' }
  | { status: 'generating_baseline'; prompt: string }
  | { status: 'review_baseline_raw'; dna: AssetDNA; rawImage: string }
  | { status: 'dashboard'; dna: AssetDNA; baselineJob: AssetJob; jobs: AssetJob[] }
  | { status: 'error'; message: string };