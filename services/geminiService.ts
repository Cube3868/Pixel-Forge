import { GoogleGenAI, Type, Modality } from "@google/genai";
import { AssetDNA } from "../types";

const apiKey = process.env.API_KEY;
const ai = new GoogleGenAI({ apiKey: apiKey || 'dummy' });

/**
 * Analyzes the user's prompt to create asset metadata and suggested animations.
 * Handles Characters, Weapons, Props, Vehicles, etc.
 */
export const analyzeAssetRequest = async (userPrompt: string): Promise<AssetDNA> => {
  if (!apiKey) throw new Error("API Key missing");

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: userPrompt,
    config: {
      systemInstruction: `
        You are a professional game technical artist. 
        Analyze the user's request to design a pixel art asset.
        It could be a Character, a Weapon, a Vehicle, a Prop, or an FX.

        1. Extract a creative Name and Archetype.
        2. Create a visual Description optimized for an image generator.
        3. Generate a list of 4-6 "suggestedAnimations" relevant to this specific asset type.
           - If it's a Character: Idle, Walk, Attack, Jump, Hit React.
           - If it's a Gun: Idle, Fire (Muzzle Flash), Reload, Equip.
           - If it's a Vehicle: Idle (Engine vibing), Move/Drive, Boost, Damaged.
           - If it's a Chest: Idle, Open, Close.
           - If it's a Potion: Idle (Bobbing), Splash/Break.

        Output STRICT JSON.
      `,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          archetype: { type: Type.STRING },
          description: { type: Type.STRING },
          suggestedAnimations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: "Short button label e.g. 'Fire'" },
                prompt: { type: Type.STRING, description: "Action description e.g. 'Gun firing with muzzle flash'" },
                frames: { type: Type.INTEGER, description: "Recommended frame count" }
              },
              required: ['label', 'prompt', 'frames']
            }
          }
        },
        required: ['name', 'archetype', 'description', 'suggestedAnimations']
      }
    }
  });

  return JSON.parse(response.text || '{}') as AssetDNA;
};

/**
 * Generates the initial Baseline Image using Imagen.
 * Strict prompt engineering for Green Background.
 */
export const generateBaselineImage = async (description: string): Promise<string> => {
  if (!apiKey) throw new Error("API Key missing");

  const prompt = `
    Pixel art sprite of ${description}.
    Full view, neutral pose/state.
    High quality, clean lines, retro game style.
    CRITICAL: The background must be a SOLID, FLAT, PURE GREEN COLOR (RGB 0, 255, 0).
    No gradients, no shadows on the background, no text.
    Subject should be centered and fully visible.
  `;

  try {
    const response = await ai.models.generateImages({
      model: 'imagen-4.0-generate-001',
      prompt: prompt,
      config: {
        numberOfImages: 1,
        outputMimeType: 'image/png',
        aspectRatio: '1:1', 
      },
    });

    const base64ImageBytes = response.generatedImages?.[0]?.image?.imageBytes;
    if (!base64ImageBytes) throw new Error("No image data returned");

    return `data:image/png;base64,${base64ImageBytes}`;
  } catch (error: any) {
    console.error("Baseline Generation Error:", error);
    throw new Error(`Failed to generate baseline: ${error.message}`);
  }
};

/**
 * Generates an animation frame based on the Baseline Image.
 * Uses Gemini 2.5 Flash Image (Multimodal) to maintain consistency.
 * Optionally takes a critique to improve the result.
 */
export const generateAssetFrame = async (
  baselineBase64: string, 
  animationPrompt: string,
  critique?: string
): Promise<string> => {
  if (!apiKey) throw new Error("API Key missing");

  // Strip data header for API usage
  const base64Data = baselineBase64.split(',')[1];

  let finalPrompt = `
    Create a new pixel art sprite based on this reference asset.
    Action/State: ${animationPrompt}.
    Maintain exact consistency with the reference asset's colors, scale, and style.
    CRITICAL: The background must be a SOLID, FLAT, PURE GREEN COLOR (RGB 0, 255, 0).
  `;

  if (critique) {
    finalPrompt += `\n\nCORRECTION REQUEST: The previous attempt had issues. Please fix: ${critique}.`;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/png',
              data: base64Data
            }
          },
          {
            text: finalPrompt
          }
        ]
      },
      config: {
        responseModalities: [Modality.IMAGE],
      },
    });

    const part = response.candidates?.[0]?.content?.parts?.[0];
    if (!part?.inlineData?.data) {
      throw new Error("No image generated from Gemini");
    }

    return `data:image/png;base64,${part.inlineData.data}`;

  } catch (error: any) {
    console.error("Asset Generation Error:", error);
    throw new Error(`Failed to generate asset: ${error.message}`);
  }
};

/**
 * Validates if a generated asset is consistent with the baseline AND checks animation continuity.
 * Returns consistent: boolean and optional critique.
 */
export const validateAssetConsistency = async (
  baselineBase64: string,
  candidateBase64: string,
  previousBase64?: string
): Promise<{ consistent: boolean; critique?: string }> => {
  if (!apiKey) throw new Error("API Key missing");

  const baselineData = baselineBase64.split(',')[1];
  const candidateData = candidateBase64.split(',')[1];
  
  const parts: any[] = [
    { inlineData: { mimeType: 'image/png', data: baselineData } }
  ];

  let promptText = `
    You are a Lead Pixel Artist QA.
    Image 1 is the Reference Asset (Baseline).
  `;

  if (previousBase64) {
    const previousData = previousBase64.split(',')[1];
    parts.push({ inlineData: { mimeType: 'image/png', data: previousData } });
    parts.push({ inlineData: { mimeType: 'image/png', data: candidateData } });
    
    promptText += `
      Image 2 is the Previous Animation Frame.
      Image 3 is the New Candidate Frame.

      Compare Image 3 against Image 1 (Identity) and Image 2 (Flow).
      
      Check for:
      1. Identity: Does Image 3 look like the object in Image 1? (Colors, details, proportions).
      2. Continuity: Does Image 3 look like the logical next step after Image 2?
      3. Quality: Is the background solid green (RGB 0,255,0)?
      
      If it is good, return JSON: { "consistent": true }.
      If not, return JSON: { "consistent": false, "critique": "Brief explanation of what to fix" }.
    `;
  } else {
    parts.push({ inlineData: { mimeType: 'image/png', data: candidateData } });
    promptText += `
      Image 2 is the New Candidate Frame.

      Compare Image 2 to Image 1.
      Check for:
      1. Color Palette consistency.
      2. Background quality (Is Image 2's background solid green RGB 0,255,0?).
      3. Style consistency (Pixel size, outline style).

      If Image 2 is good, return JSON: { "consistent": true }.
      If not, return JSON: { "consistent": false, "critique": "Brief explanation of what to fix" }.
    `;
  }

  parts.push({ text: promptText });

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            consistent: { type: Type.BOOLEAN },
            critique: { type: Type.STRING }
          },
          required: ['consistent']
        }
      }
    });

    return JSON.parse(response.text || '{"consistent": true}');
  } catch (error) {
    console.error("Validation Error:", error);
    return { consistent: true };
  }
};