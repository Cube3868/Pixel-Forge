import React, { useState, useEffect } from 'react';

interface AnimationPreviewProps {
  frames: string[];
  fps?: number;
}

export const AnimationPreview: React.FC<AnimationPreviewProps> = ({ frames, fps = 8 }) => {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    // Reset index when frames change to avoid out-of-bounds
    setIndex(0);
  }, [frames.length]);

  useEffect(() => {
    if (frames.length <= 1) return;

    const interval = setInterval(() => {
      setIndex((prev) => (prev + 1) % frames.length);
    }, 1000 / fps);

    return () => clearInterval(interval);
  }, [frames, fps]);

  if (frames.length === 0) return null;

  // Safety check for index
  const safeIndex = index % frames.length;
  const currentFrame = frames[safeIndex];

  return (
    <div className="w-full h-full bg-[url('https://www.transparenttextures.com/patterns/checkered-light-emboss.png')] bg-slate-800 flex items-center justify-center relative overflow-hidden group">
      <img 
        src={currentFrame} 
        alt={`Frame ${safeIndex + 1}`}
        className="pixel-art w-full h-full object-contain p-2"
      />
      
      {frames.length > 1 && (
        <>
            {/* Frame Counter Badge */}
            <div className="absolute bottom-2 right-2 bg-black/70 backdrop-blur-sm text-white text-[10px] px-2 py-1 rounded font-mono border border-white/10">
                {safeIndex + 1} / {frames.length}
            </div>
            
            {/* Active Indicator */}
            <div className="absolute top-2 right-2 w-2 h-2 bg-green-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.8)]"></div>
        </>
      )}
    </div>
  );
};
