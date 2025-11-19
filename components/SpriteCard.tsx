import React from 'react';
import { AssetJob } from '../types';
import { Download, Loader2, AlertCircle, Wand2, Trash2, CheckSquare, Square, SearchCheck, Hammer } from 'lucide-react';

interface SpriteCardProps {
  job: AssetJob;
  onToggleSelect?: (id: string) => void;
  onProcess?: (id: string) => void;
  onDelete?: (id: string) => void;
}

export const SpriteCard: React.FC<SpriteCardProps> = ({ job, onToggleSelect, onProcess, onDelete }) => {
  const handleDownload = () => {
    if (job.processedImage) {
      const link = document.createElement('a');
      link.href = job.processedImage;
      link.download = `${job.label.replace(/\s+/g, '_')}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const isSelectable = job.status === 'review' || job.status === 'complete';

  return (
    <div 
      className={`
        relative border rounded-lg overflow-hidden flex flex-col shadow-lg transition-all group
        ${job.selected ? 'border-indigo-500 ring-1 ring-indigo-500 bg-indigo-900/20' : 'border-slate-700 bg-slate-800 hover:border-slate-600'}
      `}
    >
      
      {/* Selection Checkbox (Overlay) */}
      {isSelectable && onToggleSelect && (
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(job.id);
          }}
          className="absolute top-2 left-2 z-30 text-white drop-shadow-md hover:scale-110 transition-transform"
        >
          {job.selected ? (
            <div className="bg-indigo-600 text-white rounded-md">
                <CheckSquare size={20} />
            </div>
          ) : (
            <div className="bg-black/50 text-slate-300 rounded-md hover:text-white">
                <Square size={20} />
            </div>
          )}
        </button>
      )}

      {/* Image Area */}
      <div className="relative aspect-square bg-slate-900 flex items-center justify-center overflow-hidden">
        
        {/* Background Pattern */}
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/checkered-light-emboss.png')] opacity-50"></div>

        {job.status === 'complete' && job.processedImage && (
          <img 
            src={job.processedImage} 
            alt={job.label} 
            className="pixel-art relative z-10 w-full h-full object-contain p-4"
          />
        )}

        {/* Raw Image (Green Screen) */}
        {(job.status === 'review' || job.status === 'processing' || job.status === 'validating' || job.status === 'fixing') && job.rawImage && (
          <img 
            src={job.rawImage} 
            alt={job.label} 
            className={`pixel-art relative z-10 w-full h-full object-contain ${job.status !== 'review' ? 'opacity-50 blur-[2px]' : ''}`}
          />
        )}
        
        {/* Loading States */}
        {job.status === 'generating' && (
          <div className="relative z-20 text-indigo-400 flex flex-col items-center animate-pulse">
            <Loader2 className="w-8 h-8 animate-spin mb-2" />
            <span className="text-xs font-mono">Forging...</span>
          </div>
        )}

        {job.status === 'validating' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-sm">
              <div className="text-blue-400 flex flex-col items-center">
                <SearchCheck className="w-8 h-8 animate-pulse mb-2" />
                <span className="text-xs font-mono">QA Checking...</span>
              </div>
            </div>
        )}

        {job.status === 'fixing' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-sm">
              <div className="text-orange-400 flex flex-col items-center">
                <Hammer className="w-8 h-8 animate-bounce mb-2" />
                <span className="text-xs font-mono">Auto-Fixing...</span>
              </div>
            </div>
        )}

        {job.status === 'processing' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="text-emerald-400 flex flex-col items-center">
              <Loader2 className="w-8 h-8 animate-spin mb-2" />
              <span className="text-xs font-mono">Removing BG...</span>
            </div>
          </div>
        )}

        {job.status === 'pending' && (
          <span className="relative z-20 text-slate-500 text-xs font-mono">Queued</span>
        )}

        {job.status === 'failed' && (
          <div className="relative z-20 text-red-400 flex flex-col items-center px-4 text-center">
            <AlertCircle className="w-8 h-8 mb-2" />
            <span className="text-xs">Failed</span>
          </div>
        )}
        
        {/* Status Badges */}
        {job.status === 'review' && (
             <div className="absolute bottom-2 right-2 z-20 flex flex-col items-end gap-1">
                 {job.critique && (
                    <div className="bg-orange-900/80 border border-orange-700/50 text-orange-200 text-[10px] px-2 py-1 rounded backdrop-blur-sm max-w-[120px] truncate" title={`Auto-Fixed: ${job.critique}`}>
                        Fixed by AI
                    </div>
                 )}
                 <div className="bg-yellow-900/80 border border-yellow-700/50 text-yellow-200 text-[10px] px-2 py-1 rounded backdrop-blur-sm">
                     Raw Image
                 </div>
             </div>
        )}
      </div>

      {/* Controls */}
      <div className="p-3 bg-slate-800/50 border-t border-slate-700/50 flex justify-between items-center h-14">
        <div className="flex-1 min-w-0 mr-2">
           <h3 className="text-xs font-bold text-slate-300 font-mono truncate" title={job.label}>
            {job.label}
           </h3>
           <p className="text-[10px] text-slate-500 truncate">
             {job.status === 'review' ? 'Needs Processing' : job.status}
           </p>
        </div>
        
        <div className="flex items-center gap-1">
            {job.status === 'review' && onProcess && (
                <button 
                    onClick={() => onProcess(job.id)}
                    className="bg-emerald-700 hover:bg-emerald-600 text-white p-2 rounded-md transition-colors shadow-sm"
                    title="Remove Green Background"
                >
                    <Wand2 size={14} />
                </button>
            )}

            {onDelete && (
                <button 
                    onClick={() => onDelete(job.id)}
                    className="bg-slate-700/50 hover:bg-red-500/80 text-slate-400 hover:text-white p-2 rounded-md transition-colors"
                    title="Delete"
                >
                    <Trash2 size={14} />
                </button>
            )}

            {job.status === 'complete' && (
                <button 
                    onClick={handleDownload}
                    className="text-slate-400 hover:text-white p-2 transition-colors"
                    title="Download PNG"
                >
                    <Download size={16} />
                </button>
            )}
        </div>
      </div>
    </div>
  );
};