import { GoogleGenAI, Modality } from "@google/genai";

// Use the server-side API key (not EXPO_PUBLIC_)
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

export async function POST(request: Request) {
  if (!GEMINI_API_KEY) {
    return new Response(
      JSON.stringify({ error: "Server API key not configured" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  try {
    const client = new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const now = new Date();
    const expireTime = new Date(now.getTime() + 30 * 60 * 1000); // 30 minutes from now
    const newSessionExpireTime = new Date(now.getTime() + 1 * 60 * 1000); // 1 minute from now

    const token = await client.authTokens.create({
      config: {
        uses: 1, // Single use token
        expireTime: expireTime.toISOString(),
        newSessionExpireTime: newSessionExpireTime.toISOString(),
        liveConnectConstraints: {
          model: "gemini-2.5-flash-native-audio-preview-09-2025",
          config: {
            sessionResumption: {},
            responseModalities: [Modality.AUDIO],
            systemInstruction:
              "You are a helpful assistant and answer in a friendly tone.",
          },
        },
        httpOptions: { apiVersion: "v1alpha" },
      },
    });

    return Response.json({
      token: token.name,
      expiresAt: expireTime.toISOString(),
    });
  } catch (error) {
    console.error("Error creating ephemeral token:", error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Failed to create token",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}
