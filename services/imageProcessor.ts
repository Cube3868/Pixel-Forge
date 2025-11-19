/**
 * Processes a base64 image string to remove green background using client-side Canvas API.
 * Returns a Promise that resolves to a new base64 string (PNG with transparency).
 */
export const processTransparency = (base64Input: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "Anonymous"; // Handle potential CORS if relying on external URLs, though we use Base64 here.
    
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      if (!ctx) {
        reject(new Error("Could not get canvas context"));
        return;
      }

      // Draw original image
      ctx.drawImage(img, 0, 0);

      // Get pixel data
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      // Chroma Key Logic
      // Target: Bright Green
      // We check if Green channel is significantly dominant over Red and Blue.
      
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        // Heuristic: Is this pixel "Green Screen"?
        // 1. Green must be the dominant channel
        // 2. Green must be > 100 (avoid removing dark greenish blacks in the character)
        // 3. Green must be significantly brighter than Red and Blue (dominance)
        
        // Adjust these thresholds if the AI generates slightly off-green backgrounds
        const isBrightGreen = g > 100;
        const isDominant = g > (r + 40) && g > (b + 40);

        if (isBrightGreen && isDominant) {
          data[i + 3] = 0; // Set Alpha to 0 (Transparent)
        }
      }

      // Put data back
      ctx.putImageData(imageData, 0, 0);

      // Return as Base64
      resolve(canvas.toDataURL('image/png'));
    };

    img.onerror = (err) => {
      reject(new Error("Failed to load image for processing"));
    };

    img.src = base64Input;
  });
};