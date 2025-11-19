import React, { useState, useCallback } from 'react';
import JSZip from 'jszip';
import { AppState, AssetJob, AssetDNA } from './types';
import { analyzeAssetRequest, generateBaselineImage, generateAssetFrame, validateAssetConsistency } from './services/geminiService';
import { processTransparency } from './services/imageProcessor';
import { SpriteCard } from './components/SpriteCard';
import { AnimationPreview } from './components/AnimationPreview';
import { Wand2, Download, RefreshCw, Check, Layers, Play, Plus, Trash2, CheckSquare, Gamepad2 } from 'lucide-react';

const App: React.FC = () => {
  const [state, setState] = useState<AppState>({ status: 'idle' });
  const apiKey = process.env.API_KEY;

  // --- 1. Baseline Generation (Phase 1) ---

  const handleInitialPrompt = async (prompt: string) => {
    if (!prompt.trim()) return;
    setState({ status: 'generating_baseline', prompt });

    try {
      const dna = await analyzeAssetRequest(prompt);
      // Step 1: Generate RAW Green Screen Image only
      const rawImage = await generateBaselineImage(dna.description);
      
      // Stop here and let user review the Raw Green Image
      setState({ status: 'review_baseline_raw', dna, rawImage });
    } catch (error: any) {
      setState({ status: 'error', message: error.message || "Failed to create asset" });
    }
  };

  // --- 2. Baseline Processing (Phase 2) ---

  const handleProcessBaseline = async () => {
    if (state.status !== 'review_baseline_raw') return;

    try {
      // User Approved: Now WE (the app) remove the background
      const processedImage = await processTransparency(state.rawImage);

      const baselineJob: AssetJob = {
        id: 'baseline',
        type: 'baseline',
        label: 'Baseline Reference',
        prompt: state.dna.description,
        status: 'complete',
        rawImage: state.rawImage,
        processedImage
      };

      setState({
        status: 'dashboard',
        dna: state.dna,
        baselineJob,
        jobs: []
      });
    } catch (e: any) {
        setState({ status: 'error', message: "Failed to process transparency: " + e.message });
    }
  };

  const handleRetryBaseline = () => {
    // Go back to start
    setState({ status: 'idle' });
  };

  // --- 3. Dashboard Actions ---

  const generateAnimationBatch = async (animName: string, animPrompt: string, frames: number) => {
    if (state.status !== 'dashboard') return;

    const newJobs: AssetJob[] = [];
    for (let i = 1; i <= frames; i++) {
      newJobs.push({
        id: `${animName.replace(/\s/g, '')}-${Date.now()}-${i}`,
        type: 'animation',
        label: `${animName} #${i}`,
        prompt: `${animPrompt}, frame ${i}`,
        status: 'pending',
        selected: false
      });
    }

    const updatedJobs = [...state.jobs, ...newJobs];
    setState({ ...state, jobs: updatedJobs });

    // Keep track of the last successfully generated image to ensure continuity
    let previousRawImage: string | undefined = undefined;

    // Process API Calls Sequentially (One by one)
    for (const job of newJobs) {
      const updateJob = (updates: Partial<AssetJob>) => {
        setState(prev => {
            if (prev.status !== 'dashboard') return prev;
            return {
              ...prev,
              jobs: prev.jobs.map(j => j.id === job.id ? { ...j, ...updates } : j)
            };
          });
      };

      try {
        // 1. GENERATE
        updateJob({ status: 'generating' });
        let raw = await generateAssetFrame(state.baselineJob.processedImage!, job.prompt);
        
        // 2. VALIDATE (Pre-review)
        updateJob({ status: 'validating', rawImage: raw });
        
        // Validate against Baseline (Identity) AND Previous Frame (Animation Flow)
        const validation = await validateAssetConsistency(
            state.baselineJob.rawImage!, 
            raw, 
            previousRawImage
        );

        if (!validation.consistent) {
            // 3. AUTO-FIX
            updateJob({ status: 'fixing', critique: validation.critique });
            // Regenerate with critique
            raw = await generateAssetFrame(state.baselineJob.processedImage!, job.prompt, validation.critique);
        }

        // 4. FINAL REVIEW
        // Default 'selected' to true for easy batch processing
        updateJob({ status: 'review', rawImage: raw, selected: true });
        
        // Set this as the anchor for the next frame
        previousRawImage = raw;

      } catch (e) {
        updateJob({ status: 'failed' });
      }
    }
  };

  // Explicit Action: Remove Green Background (Batch or Single)
  const processJobId = async (jobId: string) => {
    if (state.status !== 'dashboard') return;
    
    const job = state.jobs.find(j => j.id === jobId);
    if (!job || !job.rawImage) return;

     // Update status to processing
     setState(prev => {
        if (prev.status !== 'dashboard') return prev;
        return {
          ...prev,
          jobs: prev.jobs.map(j => j.id === jobId ? { ...j, status: 'processing' } : j)
        };
    });

    try {
        const processed = await processTransparency(job.rawImage);
        
        setState(prev => {
            if (prev.status !== 'dashboard') return prev;
            return {
              ...prev,
              jobs: prev.jobs.map(j => j.id === jobId ? { ...j, status: 'complete', processedImage: processed, selected: false } : j)
            };
        });
    } catch (e) {
        console.error(`Failed to process job ${jobId}`, e);
        setState(prev => {
            if (prev.status !== 'dashboard') return prev;
            return {
              ...prev,
              jobs: prev.jobs.map(j => j.id === jobId ? { ...j, status: 'review' } : j) // Revert on fail
            };
        });
    }
  };

  const handleProcessSelected = async () => {
      if (state.status !== 'dashboard') return;
      const selectedIds = state.jobs.filter(j => j.selected && j.status === 'review').map(j => j.id);
      
      await Promise.all(selectedIds.map(id => processJobId(id)));
  };

  const handleToggleSelect = (id: string) => {
    if (state.status !== 'dashboard') return;
    setState({
        ...state,
        jobs: state.jobs.map(j => j.id === id ? { ...j, selected: !j.selected } : j)
    });
  };

  const handleDeleteJob = (jobId: string) => {
    if (state.status !== 'dashboard') return;
    setState({
        ...state,
        jobs: state.jobs.filter(j => j.id !== jobId)
    });
  };

  const downloadZip = useCallback(async () => {
    if (state.status !== 'dashboard') return;

    const zip = new JSZip();
    const folder = zip.folder(state.dna.name.replace(/\s+/g, '_') || "asset");

    if (!folder) return;

    // Add Baseline
    if (state.baselineJob.processedImage) {
      folder.file("baseline.png", state.baselineJob.processedImage.split(',')[1], { base64: true });
    }

    // Add Assets (Only processed ones)
    state.jobs.forEach(job => {
      if (job.status === 'complete' && job.processedImage) {
        const safeName = job.label.replace(/\s+/g, '_').toLowerCase();
        folder.file(`${safeName}.png`, job.processedImage.split(',')[1], { base64: true });
      }
    });

    const content = await zip.generateAsync({ type: "blob" });
    const url = window.URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${state.dna.name}_assets.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [state]);

  // --- Rendering ---

  const renderHeader = () => (
    <header className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-md sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-6 py-4 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-600 rounded-lg shadow-lg shadow-indigo-900/50">
            <Gamepad2 className="text-white w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">Pixel Forge <span className="text-indigo-400">AI</span></h1>
        </div>
        {state.status === 'dashboard' && (
            <div className="flex items-center gap-4">
                 <button onClick={() => setState({status: 'idle'})} className="text-sm text-slate-400 hover:text-white transition-colors">
                    New Project
                </button>
            </div>
        )}
      </div>
    </header>
  );

  // 1. Input View
  if (state.status === 'idle' || state.status === 'generating_baseline') {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col font-sans">
        {renderHeader()}
        <main className="flex-1 flex flex-col items-center justify-center p-6 max-w-3xl mx-auto w-full">
          <div className="text-center mb-10 animate-fade-in">
            <h2 className="text-4xl font-bold text-white mb-4">Asset Foundry</h2>
            <p className="text-slate-400 max-w-lg mx-auto text-lg">
              Describe any pixel art game asset (Character, Weapon, Item, Vehicle). We'll forge a baseline, then help you animate it.
            </p>
          </div>

          <div className="w-full max-w-xl bg-slate-900 p-2 rounded-2xl border border-slate-800 shadow-2xl ring-1 ring-white/5">
            <form onSubmit={(e) => {
                e.preventDefault();
                const input = (e.target as HTMLFormElement).elements.namedItem('prompt') as HTMLInputElement;
                handleInitialPrompt(input.value);
              }} className="relative">
              <input 
                name="prompt"
                type="text" 
                disabled={state.status === 'generating_baseline'}
                placeholder="e.g. A futuristic railgun with blue neon energy..." 
                className="w-full bg-slate-950 text-white placeholder-slate-600 rounded-xl pl-5 pr-36 py-5 text-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/50 border border-slate-800 disabled:opacity-50"
                autoFocus
              />
              <button 
                type="submit"
                disabled={state.status === 'generating_baseline'}
                className="absolute right-2 top-2 bottom-2 bg-indigo-600 hover:bg-indigo-500 text-white px-6 rounded-lg font-medium transition-colors flex items-center gap-2 disabled:opacity-80"
              >
                {state.status === 'generating_baseline' ? (
                    <><Layers className="animate-bounce" size={18} /> Forging...</>
                ) : (
                    <><Wand2 size={18} /> Create</>
                )}
              </button>
            </form>
          </div>
          {!apiKey && <div className="mt-4 text-yellow-500 text-sm bg-yellow-900/20 px-4 py-2 rounded border border-yellow-900/50">API_KEY missing in environment</div>}
        </main>
      </div>
    );
  }

  // 2. Review View (Baseline Green Screen)
  if (state.status === 'review_baseline_raw') {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col">
        {renderHeader()}
        <main className="flex-1 flex flex-col items-center justify-center p-6">
          <div className="bg-slate-900/80 backdrop-blur-xl p-8 rounded-2xl border border-slate-700 shadow-2xl mb-8 flex flex-col items-center max-w-md w-full">
             <div className="w-full flex justify-between items-center mb-6">
                 <div>
                    <h2 className="text-xl font-bold text-white">{state.dna.name}</h2>
                    <p className="text-indigo-400 text-sm font-mono capitalize">{state.dna.archetype}</p>
                 </div>
                 <div className="px-3 py-1 bg-emerald-900/30 text-emerald-400 text-xs border border-emerald-800 rounded-full">
                    Raw Output
                 </div>
             </div>
             
             <div className="relative w-full aspect-square bg-black rounded-xl overflow-hidden mb-6 ring-2 ring-slate-700 group">
                 {/* Show Raw Green Screen */}
                  <img src={state.rawImage} className="w-full h-full object-contain pixel-art" alt="Baseline Raw" />
                  <div className="absolute bottom-0 left-0 right-0 bg-black/70 text-white text-xs py-2 text-center">
                      Original Green Screen
                  </div>
             </div>

             <div className="flex gap-3 w-full">
               <button onClick={handleRetryBaseline} className="flex-1 px-4 py-3 rounded-xl border border-slate-600 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors flex items-center justify-center gap-2">
                 <RefreshCw size={16} /> Discard
               </button>
               <button onClick={handleProcessBaseline} className="flex-1 px-4 py-3 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 transition-colors flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/30 font-medium">
                 <Wand2 size={16} /> Remove BG & Approve
               </button>
             </div>
          </div>
        </main>
      </div>
    );
  }

  // 3. Dashboard View
  if (state.status === 'dashboard') {
    const selectedCount = state.jobs.filter(j => j.selected).length;
    const selectedJobs = state.jobs.filter(j => j.selected);
    
    const previewFrames = selectedJobs.length > 0 
        ? selectedJobs.map(j => j.processedImage || j.rawImage).filter((s): s is string => !!s)
        : [state.baselineJob.processedImage || state.baselineJob.rawImage!].filter(Boolean);
    
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col">
        {renderHeader()}
        
        <div className="flex-1 max-w-7xl mx-auto w-full p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Sidebar */}
          <div className="lg:col-span-4 xl:col-span-3 space-y-6">
            
            {/* LIVE PREVIEW / REFERENCE MODEL */}
            <div className="bg-slate-900 rounded-xl p-4 border border-slate-800">
               <div className="flex items-center justify-between mb-3">
                 <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    {selectedJobs.length > 1 ? 'Live Preview' : 'Reference'}
                 </h3>
                 {selectedJobs.length > 1 ? (
                    <span className="text-[10px] text-indigo-400 bg-indigo-900/20 px-2 py-0.5 rounded border border-indigo-900/50 animate-pulse flex items-center gap-1">
                        <Play size={8} /> Playing
                    </span>
                 ) : (
                    <span className="text-[10px] text-emerald-500 bg-emerald-900/20 px-2 py-0.5 rounded border border-emerald-900/50">Active</span>
                 )}
               </div>
               <div className="aspect-square rounded-lg overflow-hidden border border-slate-700 mb-3 relative bg-slate-800">
                  <AnimationPreview frames={previewFrames} fps={8} />
               </div>
               <div className="space-y-1">
                 <div className="font-bold text-white truncate">{state.dna.name}</div>
                 <div className="text-xs text-slate-400 line-clamp-2">{state.dna.description}</div>
               </div>
            </div>

            {/* Generator Controls - Dynamic! */}
            <div className="bg-slate-900 rounded-xl p-4 border border-slate-800 shadow-xl">
              <h3 className="text-xs font-bold text-indigo-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                <Play size={14} /> Suggested Jobs
              </h3>
              <div className="space-y-2">
                {state.dna.suggestedAnimations && state.dna.suggestedAnimations.length > 0 ? (
                    state.dna.suggestedAnimations.map((anim) => (
                        <button
                            key={anim.label}
                            onClick={() => generateAnimationBatch(anim.label, anim.prompt, anim.frames)}
                            className="w-full text-left px-4 py-3 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/50 transition-all group flex justify-between items-center"
                        >
                            <span className="text-slate-300 group-hover:text-white text-sm font-medium">{anim.label}</span>
                            <span className="text-[10px] text-slate-500 font-mono bg-slate-900 px-2 py-1 rounded border border-slate-800 group-hover:border-slate-700">{anim.frames} frames</span>
                        </button>
                    ))
                ) : (
                    <div className="text-xs text-slate-500 italic p-2">No AI suggestions available.</div>
                )}
              </div>
              
              {/* Custom Prompt */}
              <div className="mt-4 pt-4 border-t border-slate-800">
                 <form onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.target as HTMLFormElement;
                    const input = form.elements.namedItem('custom_anim') as HTMLInputElement;
                    if(input.value) {
                        generateAnimationBatch(input.value, input.value, 1);
                        input.value = '';
                    }
                 }}>
                    <div className="flex gap-2">
                        <input name="custom_anim" placeholder="Custom action..." className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500" />
                        <button type="submit" className="bg-indigo-600 text-white p-2 rounded-lg hover:bg-indigo-500 transition-colors"><Plus size={14} /></button>
                    </div>
                 </form>
              </div>
            </div>

            {/* Global Download */}
            <button 
                onClick={downloadZip}
                disabled={!state.jobs.some(j => j.status === 'complete')}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium flex items-center justify-center gap-2 border border-slate-700 transition-colors"
            >
                <Download size={18} /> Download ZIP
            </button>

          </div>

          {/* Main Grid */}
          <div className="lg:col-span-8 xl:col-span-9">
             <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-4 rounded-xl border border-slate-800 sticky top-20 z-40 shadow-lg">
                <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                        Asset Library
                        <span className="text-xs font-normal text-slate-500 bg-slate-950 px-2 py-1 rounded-full">{state.jobs.length}</span>
                    </h2>
                </div>
                
                {/* Batch Actions */}
                {selectedCount > 0 && (
                    <div className="flex items-center gap-2 animate-fade-in">
                        <span className="text-sm text-slate-400 mr-2">{selectedCount} selected</span>
                        <button 
                            onClick={handleProcessSelected}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg font-medium text-sm flex items-center gap-2 shadow-lg shadow-emerald-900/30 transition-colors"
                        >
                            <Wand2 size={16} /> Remove Background ({selectedCount})
                        </button>
                    </div>
                )}
             </div>
             
             {state.jobs.length === 0 ? (
                 <div className="h-96 border-2 border-dashed border-slate-800 rounded-2xl flex flex-col items-center justify-center text-slate-600 bg-slate-900/20">
                    <div className="p-4 bg-slate-800 rounded-full mb-4 opacity-50">
                        <Layers className="w-8 h-8" />
                    </div>
                    <p className="font-medium">No assets generated yet</p>
                    <p className="text-sm mt-2">Select a suggested animation from the left.</p>
                 </div>
             ) : (
                 <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {state.jobs.map(job => (
                        <SpriteCard 
                            key={job.id} 
                            job={job} 
                            onToggleSelect={handleToggleSelect}
                            onProcess={(id) => processJobId(id)}
                            onDelete={handleDeleteJob}
                        />
                    ))}
                 </div>
             )}
          </div>

        </div>
      </div>
    );
  }

  // Error State
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="bg-red-950/50 border border-red-900/50 text-red-200 p-8 rounded-xl max-w-md text-center backdrop-blur-md">
        <div className="w-12 h-12 bg-red-900/50 rounded-full flex items-center justify-center mx-auto mb-4">
            <Trash2 className="w-6 h-6 text-red-400" />
        </div>
        <h2 className="text-xl font-bold mb-2 text-white">System Error</h2>
        <p className="mb-6 text-red-200/80">{(state as any).message}</p>
        <button onClick={() => setState({status: 'idle'})} className="bg-white text-red-900 px-6 py-2 rounded-lg font-medium hover:bg-slate-200 transition-colors">
            Return to Forge
        </button>
      </div>
    </div>
  );
};

export default App;