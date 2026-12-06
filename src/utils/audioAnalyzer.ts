export interface AnalysisConfig {
  sensitivity: number;
  minDuration: number;
  maxDuration: number;
  preBuffer: number;
  postBuffer: number;
  minGap: number;
}

export interface Highlight {
  startTime: number;
  endTime: number;
  intensity: number;
  peakTime: number;
  type: 'kill' | 'multikill' | 'ace' | 'epic' | 'explosion';
}

interface Peak {
  time: number;
  amplitude: number;
}

/**
 * Analyzes audio from a video file to detect highlights.
 * Uses Web Audio API to decode audio and find peaks that correspond
 * to game events like kills, explosions, etc.
 */
export async function analyzeAudio(
  file: File,
  config: AnalysisConfig,
  onProgress: (progress: number) => void
): Promise<Highlight[]> {
  onProgress(5);

  // Step 1: Read file as ArrayBuffer
  const arrayBuffer = await file.arrayBuffer();
  onProgress(15);

  // Step 2: Decode audio using Web Audio API
  const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  let audioBuffer: AudioBuffer;
  
  try {
    audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
  } catch (err) {
    console.error('Audio decode error:', err);
    audioContext.close();
    return [];
  }
  onProgress(35);

  // Step 3: Extract audio data and analyze
  const channelData = audioBuffer.getChannelData(0); // Mono or left channel
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;

  // Calculate RMS energy in windows
  const windowSize = Math.floor(sampleRate * 0.05); // 50ms windows
  const hopSize = Math.floor(sampleRate * 0.02); // 20ms hop
  const numWindows = Math.floor((channelData.length - windowSize) / hopSize);
  
  const energyProfile: { time: number; energy: number }[] = [];
  
  for (let i = 0; i < numWindows; i++) {
    const start = i * hopSize;
    let sum = 0;
    for (let j = 0; j < windowSize; j++) {
      const sample = channelData[start + j] || 0;
      sum += sample * sample;
    }
    const rms = Math.sqrt(sum / windowSize);
    energyProfile.push({
      time: start / sampleRate,
      energy: rms
    });

    // Update progress during analysis
    if (i % Math.floor(numWindows / 20) === 0) {
      onProgress(35 + (i / numWindows) * 30);
    }
  }
  onProgress(65);

  // Step 4: Find peaks in energy profile
  const peaks = findPeaks(energyProfile, config.sensitivity);
  onProgress(75);

  // Step 5: Classify peaks and merge close ones
  const classifiedPeaks = classifyAndMergePeaks(peaks, config);
  onProgress(85);

  // Step 6: Generate highlight clips
  const highlights = generateHighlightClips(classifiedPeaks, duration, config);
  onProgress(95);

  // Clean up
  audioContext.close();
  onProgress(100);

  return highlights;
}

/**
 * Finds peaks in the energy profile using adaptive thresholding
 */
function findPeaks(
  energyProfile: { time: number; energy: number }[],
  sensitivity: number
): Peak[] {
  if (energyProfile.length === 0) return [];

  // Calculate rolling mean and standard deviation
  const windowLen = Math.max(50, Math.floor(energyProfile.length * 0.02)); // 2% of data
  const peaks: Peak[] = [];

  // Calculate global stats for adaptive threshold
  const energies = energyProfile.map(e => e.energy);
  const globalMean = energies.reduce((a, b) => a + b, 0) / energies.length;
  const globalStd = Math.sqrt(
    energies.reduce((a, b) => a + (b - globalMean) ** 2, 0) / energies.length
  );

  // Threshold based on sensitivity (higher sensitivity = lower threshold)
  const thresholdMultiplier = 3.0 - (sensitivity * 2.0); // Range: 1.0 to 3.0
  const threshold = globalMean + globalStd * thresholdMultiplier;

  // Minimum distance between peaks (in samples)
  const minPeakDistance = Math.floor(energyProfile.length * 0.005); // 0.5% of data

  let lastPeakIndex = -minPeakDistance;

  for (let i = 1; i < energyProfile.length - 1; i++) {
    const current = energyProfile[i].energy;
    const prev = energyProfile[i - 1].energy;
    const next = energyProfile[i + 1].energy;

    // Check if this is a local maximum above threshold
    if (current > threshold && current >= prev && current >= next) {
      // Check minimum distance from last peak
      if (i - lastPeakIndex >= minPeakDistance) {
        peaks.push({
          time: energyProfile[i].time,
          amplitude: current
        });
        lastPeakIndex = i;
      } else if (current > (peaks[peaks.length - 1]?.amplitude || 0)) {
        // Replace previous peak if this one is stronger
        peaks[peaks.length - 1] = {
          time: energyProfile[i].time,
          amplitude: current
        };
        lastPeakIndex = i;
      }
    }
  }

  return peaks;
}

/**
 * Classifies peaks based on their amplitude and merges close peaks
 */
function classifyAndMergePeaks(peaks: Peak[], config: AnalysisConfig): Peak[] {
  if (peaks.length === 0) return [];

  // Normalize amplitudes to 0-1 range
  const maxAmplitude = Math.max(...peaks.map(p => p.amplitude));
  const normalizedPeaks = peaks.map(p => ({
    ...p,
    amplitude: p.amplitude / maxAmplitude
  }));

  // Merge peaks that are too close together
  const merged: Peak[] = [];
  let currentGroup: Peak[] = [normalizedPeaks[0]];

  for (let i = 1; i < normalizedPeaks.length; i++) {
    const prev = currentGroup[currentGroup.length - 1];
    const curr = normalizedPeaks[i];

    if (curr.time - prev.time < config.minGap) {
      // Merge: keep the stronger peak
      if (curr.amplitude > prev.amplitude) {
        currentGroup[currentGroup.length - 1] = curr;
      }
    } else {
      // New group
      merged.push(currentGroup.reduce((best, p) => 
        p.amplitude > best.amplitude ? p : best
      ));
      currentGroup = [curr];
    }
  }
  // Don't forget the last group
  merged.push(currentGroup.reduce((best, p) => 
    p.amplitude > best.amplitude ? p : best
  ));

  return merged;
}

/**
 * Generates highlight clips from classified peaks
 */
function generateHighlightClips(
  peaks: Peak[],
  totalDuration: number,
  config: AnalysisConfig
): Highlight[] {
  return peaks
    .filter(p => p.amplitude >= (1 - config.sensitivity) * 0.3) // Filter by minimum intensity
    .map(peak => {
      let startTime = Math.max(0, peak.time - config.preBuffer);
      let endTime = Math.min(totalDuration, peak.time + config.postBuffer);

      // Enforce max duration
      const clipDuration = endTime - startTime;
      if (clipDuration > config.maxDuration) {
        // Center the peak in the clip
        const halfMax = config.maxDuration / 2;
        startTime = Math.max(0, peak.time - halfMax);
        endTime = Math.min(totalDuration, startTime + config.maxDuration);
      }

      // Enforce min duration
      if (endTime - startTime < config.minDuration) {
        endTime = Math.min(totalDuration, startTime + config.minDuration);
      }

      // Classify type based on intensity
      let type: Highlight['type'];
      if (peak.amplitude > 0.85) {
        type = 'epic';
      } else if (peak.amplitude > 0.7) {
        type = 'ace';
      } else if (peak.amplitude > 0.5) {
        type = 'multikill';
      } else if (peak.amplitude > 0.3) {
        type = 'kill';
      } else {
        type = 'explosion';
      }

      return {
        startTime,
        endTime,
        intensity: peak.amplitude,
        peakTime: peak.time,
        type
      };
    })
    .sort((a, b) => a.startTime - b.startTime);
}
