/**
 * Analyser class for live audio visualisation in React Native.
 * Adapted from Web Audio API AnalyserNode for use with expo-audio.
 */
export class AudioAnalyser {
  private bufferLength: number;
  private dataArray: Uint8Array;
  private fftSize: number;

  constructor(fftSize: number = 32) {
    this.fftSize = fftSize;
    this.bufferLength = fftSize / 2;
    this.dataArray = new Uint8Array(this.bufferLength);
  }

  /**
   * Update analyser with audio sample data.
   * This should be called from audio sample callback with PCM data.
   */
  updateWithSamples(samples: Float32Array | number[]) {
    // Simple amplitude-based frequency estimation
    // For more accurate FFT, we'd need a proper FFT implementation
    const chunkSize = Math.floor(samples.length / this.bufferLength);

    for (let i = 0; i < this.bufferLength; i++) {
      const start = i * chunkSize;
      const end = start + chunkSize;
      let sum = 0;

      for (let j = start; j < end && j < samples.length; j++) {
        sum += Math.abs(samples[j]);
      }

      const avg = sum / chunkSize;
      // Convert to 0-255 range
      this.dataArray[i] = Math.min(255, Math.floor(avg * 255 * 10));
    }
  }

  /**
   * Update with a simple amplitude value (0-1)
   */
  updateWithAmplitude(amplitude: number) {
    // Fill array with amplitude-based values
    const value = Math.min(255, Math.floor(amplitude * 255));
    for (let i = 0; i < this.bufferLength; i++) {
      this.dataArray[i] = value;
    }
  }

  get data(): Uint8Array {
    return this.dataArray;
  }

  get frequencyBinCount(): number {
    return this.bufferLength;
  }
}
