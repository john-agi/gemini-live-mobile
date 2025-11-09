import { GoogleGenAI, LiveServerMessage } from "@google/genai";
import {
  initialize,
  playPCMData,
  toggleRecording,
  useExpoTwoWayAudioEventListener,
} from "@speechmatics/expo-two-way-audio";
import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { AudioAnalyser } from "./AudioAnalyser";
import { AudioOrbVisual3D } from "./AudioOrbVisual3D";

// Ephemeral tokens will be fetched from the API route instead of using a direct API key

// Utility function for base64 decoding
function decode(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

// Utility function for base64 encoding
function encode(uint8Array: Uint8Array): string {
  let binary = "";
  const len = uint8Array.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(uint8Array[i]);
  }
  return btoa(binary);
}

// Helper UI Components
function ConnectionStatusBadge({
  status,
}: {
  status: "disconnected" | "connecting" | "connected";
}) {
  const colors = {
    disconnected: "#ff6b6b",
    connecting: "#ffd93d",
    connected: "#6bcf7f",
  };
  const labels = {
    disconnected: "Disconnected",
    connecting: "Connecting...",
    connected: "Connected",
  };

  return (
    <View
      style={[
        statusBadgeStyles.badge,
        { backgroundColor: colors[status] + "20", borderColor: colors[status] },
      ]}
    >
      <View
        style={[
          statusBadgeStyles.indicator,
          { backgroundColor: colors[status] },
        ]}
      />
      <Text style={[statusBadgeStyles.text, { color: colors[status] }]}>
        {labels[status]}
      </Text>
    </View>
  );
}

function SessionStateIndicator({
  state,
  interrupted,
}: {
  state: "idle" | "recording" | "processing" | "speaking";
  interrupted: boolean;
}) {
  const stateConfig = {
    idle: { icon: "⚪", text: "Tap record to start", color: "#888" },
    recording: {
      icon: "🎤",
      text: "Recording your voice...",
      color: "#6bcf7f",
    },
    processing: { icon: "🤔", text: "Gemini is thinking...", color: "#6ba3cf" },
    speaking: { icon: "🔊", text: "Gemini is speaking...", color: "#a06bcf" },
  };

  const config = stateConfig[state];
  const displayText = interrupted ? "⚠️ Interrupted" : config.text;

  return (
    <View style={sessionStateStyles.container}>
      <Text
        style={[
          sessionStateStyles.text,
          { color: interrupted ? "#ffd93d" : config.color },
        ]}
      >
        {config.icon} {displayText}
      </Text>
      {state === "processing" && (
        <Text style={sessionStateStyles.spinner}>⋯</Text>
      )}
    </View>
  );
}

function LiveTranscriptPanel({
  inputTranscript,
  outputTranscript,
  sessionState,
}: {
  inputTranscript: string;
  outputTranscript: string;
  sessionState: "idle" | "recording" | "processing" | "speaking";
}) {
  const currentTranscript = outputTranscript || inputTranscript;
  const speaker = outputTranscript ? "Gemini" : "You";
  const color = outputTranscript ? "#a06bcf" : "#6bcf7f";

  if (!currentTranscript && sessionState === "idle") return null;

  return (
    <View style={transcriptStyles.container}>
      <Text style={[transcriptStyles.text, { color }]}>
        <Text style={transcriptStyles.speaker}>{speaker}:</Text>{" "}
        {currentTranscript || "..."}
      </Text>
    </View>
  );
}

function AudioLevelMeter({
  label,
  level,
  color,
}: {
  label: string;
  level: number;
  color: string;
}) {
  // Normalize level to 0-100 range for display
  const normalizedLevel = Math.min(Math.max(level * 200, 0), 100);

  return (
    <View style={meterStyles.container}>
      <Text style={meterStyles.label}>{label}</Text>
      <View style={meterStyles.track}>
        <View
          style={[
            meterStyles.fill,
            { width: `${normalizedLevel}%`, backgroundColor: color },
          ]}
        />
      </View>
    </View>
  );
}

function StatsPanel({
  tokenCounts,
  audioStats,
  turnStatus,
}: {
  tokenCounts: { prompt: number; response: number; total: number };
  audioStats: { sent: number; received: number };
  turnStatus: {
    complete: boolean;
    interrupted: boolean;
    generationComplete: boolean;
  };
}) {
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    if (bytes < k) return bytes + " B";
    return (bytes / k).toFixed(1) + " KB";
  };

  return (
    <View style={statsStyles.container}>
      <View style={statsStyles.row}>
        <Text style={statsStyles.label}>Audio:</Text>
        <Text style={statsStyles.value}>
          {formatBytes(audioStats.sent)} sent |{" "}
          {formatBytes(audioStats.received)} received
        </Text>
      </View>
      <View style={statsStyles.row}>
        <Text style={statsStyles.label}>Tokens:</Text>
        <Text style={statsStyles.value}>
          {tokenCounts.total} total ({tokenCounts.prompt} prompt /{" "}
          {tokenCounts.response} response)
        </Text>
      </View>
      <View style={statsStyles.row}>
        <Text style={statsStyles.label}>Turn:</Text>
        <Text style={statsStyles.value}>
          {turnStatus.complete ? "✓ Complete" : "○ In Progress"}
          {turnStatus.interrupted && " | ⚠️ Interrupted"}
        </Text>
      </View>
    </View>
  );
}

export function AudioOrbComponent() {
  const [isRecording, setIsRecording] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState("");
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [audioInitialized, setAudioInitialized] = useState(false);

  // New state for detailed status tracking
  const [connectionStatus, setConnectionStatus] = useState<
    "disconnected" | "connecting" | "connected"
  >("disconnected");
  const [sessionState, setSessionState] = useState<
    "idle" | "recording" | "processing" | "speaking"
  >("idle");
  const [inputTranscript, setInputTranscript] = useState("");
  const [outputTranscript, setOutputTranscript] = useState("");
  const [tokenCounts, setTokenCounts] = useState({
    prompt: 0,
    response: 0,
    total: 0,
  });
  const [turnStatus, setTurnStatus] = useState({
    complete: false,
    interrupted: false,
    generationComplete: false,
  });
  const [audioStats, setAudioStats] = useState({ sent: 0, received: 0 });
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);

  const sessionRef = useRef<any>(null);
  const inputAnalyserRef = useRef<AudioAnalyser>(new AudioAnalyser(32));
  const outputAnalyserRef = useRef<AudioAnalyser>(new AudioAnalyser(32));

  // Set up microphone data listener
  useExpoTwoWayAudioEventListener("onMicrophoneData", (event) => {
    if (sessionRef.current && event.data) {
      try {
        // event.data is Uint8Array of 16kHz, mono, 16-bit PCM
        // Convert to base64 for Gemini API
        const base64Audio = encode(event.data);

        // Send to Gemini via realtimeInput using SDK-expected format
        sessionRef.current.sendRealtimeInput({
          audio: {
            data: base64Audio,
            mimeType: 'audio/pcm;rate=16000',
          },
        });

        // Update audio stats
        setAudioStats((prev) => ({
          ...prev,
          sent: prev.sent + event.data.length,
        }));

        // Update input visualizer with PCM data
        // Calculate RMS amplitude from PCM samples
        const samples = new Int16Array(event.data.buffer);
        let sum = 0;
        for (let i = 0; i < samples.length; i++) {
          sum += (samples[i] / 32768) ** 2;
        }
        const rms = Math.sqrt(sum / samples.length);
        inputAnalyserRef.current.updateWithAmplitude(rms);

        // Update input level for meter display
        setInputLevel(rms);
      } catch (err) {
        console.error("Error sending audio to Gemini:", err);
      }
    }
  });

  // Mount effect: run exactly once to request permissions and initialize audio
  useEffect(() => {
    requestPermissions();
    initializeAudioModule();

    // Cleanup on unmount only - use refs to avoid dependency issues
    return () => {
      try {
        // Stop recording if active (using ref to avoid dependency on isRecording state)
        toggleRecording(false);
      } catch (err) {
        console.error("Cleanup recording error:", err);
      }

      if (sessionRef.current) {
        try {
          sessionRef.current.close();
        } catch (err) {
          console.error("Cleanup session error:", err);
        }
      }
    };
  }, []); // Empty dependency array - run once on mount

  async function requestPermissions() {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      setPermissionGranted(granted);
      if (!granted) {
        setError("Microphone permission denied");
      }
    } catch (err) {
      setError("Failed to request permissions");
      console.error(err);
    }
  }

  async function initializeAudioModule() {
    try {
      // Set audio mode for recording and background playback
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldPlayInBackground: true,
      });

      // Initialize @speechmatics/expo-two-way-audio
      await initialize();
      setAudioInitialized(true);
      console.log("Audio module initialized");
    } catch (err) {
      console.error("Failed to initialize audio:", err);
      setError("Failed to initialize audio module");
    }
  }

  async function fetchEphemeralToken(): Promise<string | null> {
    try {
      const response = await fetch('/api/auth/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to fetch token');
      }

      const data = await response.json();
      console.log('Ephemeral token fetched:', data.token);
      return data.token;
    } catch (err) {
      console.error('Error fetching ephemeral token:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch auth token');
      return null;
    }
  }

  async function initSession() {
    try {
      // Fetch ephemeral token from API route
      const token = await fetchEphemeralToken();
      if (!token) {
        setError("Failed to obtain authentication token");
        return;
      }

      const client = new GoogleGenAI({
        apiKey: token,
        apiVersion: 'v1alpha',  // Use v1alpha for better React Native WebSocket compatibility
      });

      const session = await client.live.connect({
        model: "gemini-2.5-flash-native-audio-preview-09-2025",
        callbacks: {
          onopen: () => {
            setStatus("Connected to Gemini");
            setConnectionStatus("connected");
            console.log("✅ Session opened successfully");
            console.log("WebSocket ready for bidirectional communication");
          },
          onmessage: async (message: LiveServerMessage) => {
            // Extract input transcription (what user is saying)
            if (message.serverContent?.inputTranscription) {
              const transcript = message.serverContent.inputTranscription;
              if (transcript.text) {
                setInputTranscript(transcript.text);
              }
            }

            // Extract output transcription (what Gemini is saying)
            if (message.serverContent?.outputTranscription) {
              const transcript = message.serverContent.outputTranscription;
              if (transcript.text) {
                setOutputTranscript(transcript.text);
                setSessionState("speaking");
              }
            }

            // Extract turn status information
            if (message.serverContent) {
              setTurnStatus({
                complete: message.serverContent.turnComplete || false,
                interrupted: message.serverContent.interrupted || false,
                generationComplete:
                  message.serverContent.generationComplete || false,
              });

              // Update session state based on turn status
              if (message.serverContent.turnComplete) {
                setSessionState("idle");
              }
            }

            // Extract usage metadata (token counts)
            if (message.usageMetadata) {
              setTokenCounts({
                prompt: message.usageMetadata.promptTokenCount || 0,
                response: message.usageMetadata.responseTokenCount || 0,
                total: message.usageMetadata.totalTokenCount || 0,
              });
            }

            // Handle audio response
            const audio =
              message.serverContent?.modelTurn?.parts?.[0]?.inlineData;

            if (audio && audio.data) {
              try {
                setSessionState("speaking");
                await playAudioResponse(audio.data);
              } catch (err) {
                console.error("Error playing audio:", err);
              }
            }
          },
          onerror: (e: ErrorEvent) => {
            // ErrorEvent in React Native may not have .message property
            const errorMsg =
              e.message ||
              (e as any).error?.message ||
              "WebSocket error occurred";
            setError(errorMsg);
            setConnectionStatus("disconnected");
            console.error("❌ Session error:", {
              type: e.type,
              message: e.message,
              error: (e as any).error,
              fullEvent: e,
            });
          },
          onclose: (e: CloseEvent) => {
            const reason = e.reason || `Code: ${e.code}`;
            setStatus("Session closed: " + reason);
            setConnectionStatus("disconnected");
            setSessionState("idle");
            console.log("⚠️ Session closed:", {
              code: e.code,
              reason: e.reason,
              wasClean: e.wasClean,
              type: e.type,
            });

            // Common WebSocket close codes:
            // 1000 = Normal closure
            // 1006 = Abnormal closure (no close frame received)
            // 1011 = Server error
            if (e.code !== 1000) {
              console.warn("Abnormal WebSocket closure. Code:", e.code);
            }
          },
        },
        // Configuration (model, responseModalities, systemInstruction) is already
        // locked in the ephemeral token, so we don't need to specify it here
      });

      sessionRef.current = session;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to connect to Gemini"
      );
      console.error("Session init error:", err);
    }
  }

  async function playAudioResponse(base64Audio: string) {
    try {
      // Decode base64 to PCM data
      const audioData = decode(base64Audio);

      console.log("Received audio response:", audioData.length, "bytes");

      // Update audio stats
      setAudioStats((prev) => ({
        ...prev,
        received: prev.received + audioData.length,
      }));

      // Note: Gemini outputs 24kHz PCM, but @speechmatics/expo-two-way-audio
      // expects 16kHz. We'll attempt playback - may need resampling in the future.
      await playPCMData(audioData);

      // Update output visualizer
      // Calculate RMS amplitude for visualization
      const samples = new Int16Array(audioData.buffer);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) {
        sum += (samples[i] / 32768) ** 2;
      }
      const rms = Math.sqrt(sum / samples.length);
      outputAnalyserRef.current.updateWithAmplitude(rms);

      // Update output level for meter display
      setOutputLevel(rms);

      // Fade out the visualization after a delay
      setTimeout(() => {
        outputAnalyserRef.current.updateWithAmplitude(0);
        setOutputLevel(0);
      }, 500);
    } catch (err) {
      console.error("Error playing audio response:", err);
      // If playback fails, still log that we received audio
      console.log(
        "Audio received but playback failed. May need 24kHz→16kHz resampling"
      );
    }
  }

  async function startRecordingSession() {
    if (!permissionGranted) {
      setError("Microphone permission not granted");
      return;
    }

    if (!audioInitialized) {
      setError("Audio module not initialized");
      return;
    }

    try {
      setStatus("Initializing session...");
      setConnectionStatus("connecting");
      setSessionState("idle");

      await initSession();

      setStatus("Starting recording...");

      // Start recording with @speechmatics/expo-two-way-audio
      // This will automatically capture 16kHz, mono, 16-bit PCM
      toggleRecording(true);

      setIsRecording(true);
      setSessionState("recording");
      setStatus("Recording - speak now");

      // Reset transcripts and stats
      setInputTranscript("");
      setOutputTranscript("");
      setAudioStats({ sent: 0, received: 0 });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to start recording"
      );
      setConnectionStatus("disconnected");
      setSessionState("idle");
      console.error("Start recording error:", err);
    }
  }

  async function stopRecordingSession() {
    try {
      setStatus("Stopping recording...");
      setSessionState("idle");

      // Stop recording
      toggleRecording(false);

      setIsRecording(false);
      setStatus("Recording stopped");

      // Close Gemini session
      if (sessionRef.current) {
        sessionRef.current.close();
        sessionRef.current = null;
      }

      setConnectionStatus("disconnected");

      // Reset visualizers
      inputAnalyserRef.current.updateWithAmplitude(0);
      outputAnalyserRef.current.updateWithAmplitude(0);

      // Reset levels
      setInputLevel(0);
      setOutputLevel(0);

      console.log("Recording session ended");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop recording");
      setConnectionStatus("disconnected");
      setSessionState("idle");
      console.error("Stop recording error:", err);
    }
  }

  return (
    <View style={styles.container}>
      {/* Status bar at top */}
      <View style={styles.statusBar}>
        <ConnectionStatusBadge status={connectionStatus} />
        <Text style={styles.tokenCount}>Tokens: {tokenCounts.total}</Text>
      </View>

      {/* 3D Orb visualization */}
      <AudioOrbVisual3D
        inputAnalyser={inputAnalyserRef.current}
        outputAnalyser={outputAnalyserRef.current}
      />

      {/* Session state and audio meters */}
      <View style={styles.middlePanel}>
        <SessionStateIndicator
          state={sessionState}
          interrupted={turnStatus.interrupted}
        />

        <View style={styles.metersContainer}>
          <AudioLevelMeter label="Input" level={inputLevel} color="#6bcf7f" />
          <AudioLevelMeter label="Output" level={outputLevel} color="#a06bcf" />
        </View>
      </View>

      {/* Live transcript */}
      <LiveTranscriptPanel
        inputTranscript={inputTranscript}
        outputTranscript={outputTranscript}
        sessionState={sessionState}
      />

      {/* Stats panel */}
      {(tokenCounts.total > 0 || audioStats.sent > 0) && (
        <StatsPanel
          tokenCounts={tokenCounts}
          audioStats={audioStats}
          turnStatus={turnStatus}
        />
      )}

      {/* Controls at bottom */}
      <View style={styles.controls}>
        <TouchableOpacity
          style={[styles.button, isRecording && styles.buttonRecording]}
          onPress={isRecording ? stopRecordingSession : startRecordingSession}
          disabled={!permissionGranted || !audioInitialized}
        >
          <View
            style={[
              styles.buttonInner,
              isRecording && styles.buttonInnerRecording,
            ]}
          />
        </TouchableOpacity>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {!audioInitialized && (
          <Text style={styles.statusText}>Initializing audio...</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#100c14",
  },
  statusBar: {
    position: "absolute",
    top: 60,
    left: 20,
    right: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    zIndex: 10,
  },
  tokenCount: {
    color: "#888",
    fontSize: 12,
    fontWeight: "600",
  },
  middlePanel: {
    position: "absolute",
    top: "50%",
    left: 20,
    right: 20,
    transform: [{ translateY: 120 }],
    alignItems: "center",
    gap: 16,
    zIndex: 10,
  },
  metersContainer: {
    width: "100%",
    gap: 12,
  },
  controls: {
    position: "absolute",
    bottom: 80,
    left: 0,
    right: 0,
    alignItems: "center",
    gap: 16,
    zIndex: 10,
  },
  button: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
    justifyContent: "center",
    alignItems: "center",
  },
  buttonRecording: {
    backgroundColor: "rgba(200, 0, 0, 0.2)",
  },
  buttonInner: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#c80000",
  },
  buttonInnerRecording: {
    borderRadius: 4,
  },
  statusText: {
    color: "white",
    fontSize: 14,
    textAlign: "center",
    paddingHorizontal: 20,
  },
  errorText: {
    color: "#ff6b6b",
    fontSize: 12,
    textAlign: "center",
    paddingHorizontal: 20,
  },
});

// Styles for ConnectionStatusBadge
const statusBadgeStyles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
  },
  indicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  text: {
    fontSize: 12,
    fontWeight: "600",
  },
});

// Styles for SessionStateIndicator
const sessionStateStyles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  text: {
    fontSize: 16,
    fontWeight: "600",
  },
  spinner: {
    fontSize: 16,
    color: "#6ba3cf",
  },
});

// Styles for LiveTranscriptPanel
const transcriptStyles = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: 200,
    left: 20,
    right: 20,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    borderRadius: 12,
    padding: 16,
    zIndex: 10,
  },
  text: {
    fontSize: 14,
    lineHeight: 20,
  },
  speaker: {
    fontWeight: "700",
  },
});

// Styles for AudioLevelMeter
const meterStyles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  label: {
    color: "#888",
    fontSize: 12,
    fontWeight: "600",
    width: 50,
  },
  track: {
    flex: 1,
    height: 6,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 3,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 3,
  },
});

// Styles for StatsPanel
const statsStyles = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: 280,
    left: 20,
    right: 20,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    borderRadius: 12,
    padding: 12,
    gap: 8,
    zIndex: 10,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: {
    color: "#888",
    fontSize: 11,
    fontWeight: "600",
  },
  value: {
    color: "#fff",
    fontSize: 11,
  },
});
