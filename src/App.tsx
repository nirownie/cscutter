import { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload, Play, Pause, Scissors, Download, Trash2,
  Volume2, Zap, Target, Crosshair, Film, Settings,
  Clock, Star, AlertTriangle,
  RotateCcw, SkipForward, SkipBack
} from 'lucide-react';
import { analyzeAudio, type Highlight, type AnalysisConfig } from './utils/audioAnalyzer';

type AppState = 'idle' | 'uploading' | 'analyzing' | 'complete';

interface VideoState {
  file: File | null;
  url: string | null;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
}

function App() {
  const [appState, setAppState] = useState<AppState>('idle');
  const [video, setVideo] = useState<VideoState>({
    file: null, url: null, duration: 0, currentTime: 0, isPlaying: false
  });
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [selectedHighlight, setSelectedHighlight] = useState<number | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [config, setConfig] = useState<AnalysisConfig>({
    sensitivity: 0.7,
    minDuration: 3,
    maxDuration: 15,
    preBuffer: 2,
    postBuffer: 3,
    minGap: 5
  });
  const [showSettings, setShowSettings] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleFileUpload = useCallback(async (file: File) => {
    // Check if it's a video file
    const isVideo = file.type.startsWith('video/') || 
                    file.name.toLowerCase().endsWith('.mp4') ||
                    file.name.toLowerCase().endsWith('.webm') ||
                    file.name.toLowerCase().endsWith('.mov') ||
                    file.name.toLowerCase().endsWith('.avi') ||
                    file.name.toLowerCase().endsWith('.mkv');
    
    if (!isVideo) {
      alert('Bitte wähle eine Videodatei aus (MP4, WebM, MOV, AVI, MKV).');
      return;
    }

    // Warn for very large files but don't block
    const fileSizeGB = file.size / (1024 * 1024 * 1024);
    if (fileSizeGB > 5) {
      const proceed = confirm(
        `Die Datei ist ${fileSizeGB.toFixed(2)} GB groß. Die Analyse kann bei sehr großen Dateien länger dauern. Möchtest du fortfahren?`
      );
      if (!proceed) return;
    }

    setAppState('uploading');
    const url = URL.createObjectURL(file);
    
    const videoEl = videoRef.current;
    if (videoEl) {
      videoEl.src = url;
      await new Promise<void>((resolve) => {
        videoEl.onloadedmetadata = () => {
          setVideo({
            file,
            url,
            duration: videoEl.duration,
            currentTime: 0,
            isPlaying: false
          });
          resolve();
        };
      });
    }

    setAppState('analyzing');
    setAnalysisProgress(0);

    try {
      const result = await analyzeAudio(file, config, (progress: number) => {
        setAnalysisProgress(progress);
      });
      setHighlights(result);
      setAppState('complete');
    } catch (err) {
      console.error('Analyse fehlgeschlagen:', err);
      setAppState('complete');
    }
  }, [config]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFileUpload(file);
  }, [handleFileUpload]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileUpload(file);
  }, [handleFileUpload]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play();
      setVideo((prev: VideoState) => ({ ...prev, isPlaying: true }));
    } else {
      v.pause();
      setVideo((prev: VideoState) => ({ ...prev, isPlaying: false }));
    }
  };

  const seekTo = (time: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = time;
    setVideo((prev: VideoState) => ({ ...prev, currentTime: time }));
  };

  const playHighlight = (index: number) => {
    setSelectedHighlight(index);
    const h = highlights[index];
    seekTo(h.startTime);
    const v = videoRef.current;
    if (v) {
      v.play();
      setVideo((prev: VideoState) => ({ ...prev, isPlaying: true }));
    }
  };

  const removeHighlight = (index: number) => {
    setHighlights(prev => prev.filter((_, i) => i !== index));
    if (selectedHighlight === index) setSelectedHighlight(null);
  };

  const resetAll = () => {
    if (video.url) URL.revokeObjectURL(video.url);
    setVideo({ file: null, url: null, duration: 0, currentTime: 0, isPlaying: false });
    setHighlights([]);
    setSelectedHighlight(null);
    setAppState('idle');
    setAnalysisProgress(0);
  };

  const formatTime = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const getIntensityLabel = (intensity: number): string => {
    if (intensity > 0.85) return 'EPIC';
    if (intensity > 0.7) return 'Ace';
    if (intensity > 0.5) return 'Multi-Kill';
    return 'Kill';
  };

  const getIntensityColor = (intensity: number): string => {
    if (intensity > 0.85) return 'text-cs-yellow';
    if (intensity > 0.7) return 'text-cs-orange';
    if (intensity > 0.5) return 'text-cs-blue';
    return 'text-cs-green';
  };

  // Update current time
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const handleTime = () => {
      setVideo((prev: VideoState) => ({ ...prev, currentTime: v.currentTime }));
    };
    v.addEventListener('timeupdate', handleTime);
    return () => v.removeEventListener('timeupdate', handleTime);
  }, []);

  // Auto-stop at highlight end
  useEffect(() => {
    if (selectedHighlight === null) return;
    const h = highlights[selectedHighlight];
    if (!h) return;
    const v = videoRef.current;
    if (!v) return;
    if (video.currentTime >= h.endTime) {
      v.pause();
      setVideo((prev: VideoState) => ({ ...prev, isPlaying: false }));
      setSelectedHighlight(null);
    }
  }, [video.currentTime, selectedHighlight, highlights]);

  return (
    <div className="min-h-screen bg-cs-dark">
      {/* Header */}
      <header className="border-b border-cs-border bg-cs-darker/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <Crosshair className="w-8 h-8 text-cs-orange" />
              <div className="absolute inset-0 bg-cs-orange/20 blur-lg rounded-full" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                CS2 <span className="text-cs-orange">Highlight</span> Cutter
              </h1>
              <p className="text-xs text-gray-500">Auto-Detection & Clip Export</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {appState !== 'idle' && (
              <motion.button
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                onClick={resetAll}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-cs-card border border-cs-border text-gray-400 hover:text-white hover:border-cs-orange/50 transition-all text-sm"
              >
                <RotateCcw className="w-4 h-4" />
                Neu starten
              </motion.button>
            )}
            <button
              onClick={() => setShowSettings(!showSettings)}
              className="p-2 rounded-lg bg-cs-card border border-cs-border text-gray-400 hover:text-white hover:border-cs-orange/50 transition-all"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* Settings Panel */}
        <AnimatePresence>
          {showSettings && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden mb-6"
            >
              <div className="bg-cs-card border border-cs-border rounded-xl p-6">
                <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
                  <Settings className="w-5 h-5 text-cs-orange" />
                  Analyse-Einstellungen
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div>
                    <label className="text-sm text-gray-400 mb-2 block">Empfindlichkeit: {config.sensitivity.toFixed(1)}</label>
                    <input
                      type="range" min="0.3" max="1.0" step="0.05"
                      value={config.sensitivity}
                      onChange={(e) => setConfig(prev => ({ ...prev, sensitivity: parseFloat(e.target.value) }))}
                      className="w-full accent-cs-orange"
                    />
                    <p className="text-xs text-gray-500 mt-1">Höher = mehr Highlights erkannt</p>
                  </div>
                  <div>
                    <label className="text-sm text-gray-400 mb-2 block">Min. Clip-Dauer: {config.minDuration}s</label>
                    <input
                      type="range" min="1" max="10" step="1"
                      value={config.minDuration}
                      onChange={(e) => setConfig(prev => ({ ...prev, minDuration: parseInt(e.target.value) }))}
                      className="w-full accent-cs-orange"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-gray-400 mb-2 block">Max. Clip-Dauer: {config.maxDuration}s</label>
                    <input
                      type="range" min="5" max="30" step="1"
                      value={config.maxDuration}
                      onChange={(e) => setConfig(prev => ({ ...prev, maxDuration: parseInt(e.target.value) }))}
                      className="w-full accent-cs-orange"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-gray-400 mb-2 block">Pre-Buffer: {config.preBuffer}s</label>
                    <input
                      type="range" min="0" max="5" step="0.5"
                      value={config.preBuffer}
                      onChange={(e) => setConfig(prev => ({ ...prev, preBuffer: parseFloat(e.target.value) }))}
                      className="w-full accent-cs-orange"
                    />
                    <p className="text-xs text-gray-500 mt-1">Zeit vor dem Peak</p>
                  </div>
                  <div>
                    <label className="text-sm text-gray-400 mb-2 block">Post-Buffer: {config.postBuffer}s</label>
                    <input
                      type="range" min="0" max="10" step="0.5"
                      value={config.postBuffer}
                      onChange={(e) => setConfig(prev => ({ ...prev, postBuffer: parseFloat(e.target.value) }))}
                      className="w-full accent-cs-orange"
                    />
                    <p className="text-xs text-gray-500 mt-1">Zeit nach dem Peak</p>
                  </div>
                  <div>
                    <label className="text-sm text-gray-400 mb-2 block">Min. Abstand: {config.minGap}s</label>
                    <input
                      type="range" min="1" max="15" step="1"
                      value={config.minGap}
                      onChange={(e) => setConfig(prev => ({ ...prev, minGap: parseInt(e.target.value) }))}
                      className="w-full accent-cs-orange"
                    />
                    <p className="text-xs text-gray-500 mt-1">Zwischen Highlights</p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Upload Zone */}
        {appState === 'idle' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center justify-center min-h-[60vh]"
          >
            <div
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
              onClick={() => fileInputRef.current?.click()}
              className="w-full max-w-2xl border-2 border-dashed border-cs-border rounded-2xl p-16 text-center cursor-pointer hover:border-cs-orange/50 hover:bg-cs-orange/5 transition-all group"
            >
              <motion.div
                animate={{ y: [0, -5, 0] }}
                transition={{ repeat: Infinity, duration: 2 }}
              >
                <Upload className="w-16 h-16 text-gray-500 group-hover:text-cs-orange mx-auto mb-6 transition-colors" />
              </motion.div>
              <h2 className="text-2xl font-bold text-white mb-2">Video hochladen</h2>
              <p className="text-gray-400 mb-4">
                Ziehe dein CS2-Gameplay-Video hierher oder klicke zum Auswählen
              </p>
              <p className="text-sm text-gray-500">
                Unterstützt: MP4, WebM, MOV, AVI, MKV • Max. 10GB
              </p>
              <div className="mt-6 flex items-center justify-center gap-4 text-sm text-gray-500">
                <span className="flex items-center gap-1"><Zap className="w-4 h-4 text-cs-yellow" /> Auto-Detection</span>
                <span className="flex items-center gap-1"><Scissors className="w-4 h-4 text-cs-orange" /> Smart Cutting</span>
                <span className="flex items-center gap-1"><Download className="w-4 h-4 text-cs-green" /> Clip Export</span>
              </div>
              <div className="mt-4 text-xs text-gray-600">
                🔒 Alles lokal verarbeitet • Keine Größenbeschränkung
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,.mp4,.webm,.mov,.avi,.mkv"
              onChange={handleFileInput}
              className="hidden"
            />
          </motion.div>
        )}

        {/* Analyzing State */}
        {appState === 'analyzing' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center min-h-[60vh]"
          >
            <div className="w-full max-w-lg">
              <div className="text-center mb-8">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 3, ease: 'linear' }}
                  className="w-16 h-16 border-4 border-cs-border border-t-cs-orange rounded-full mx-auto mb-6"
                />
                <h2 className="text-2xl font-bold text-white mb-2">Analysiere Gameplay...</h2>
                <p className="text-gray-400">Suche nach Highlights und spannenden Momenten</p>
              </div>

              {/* Progress bar */}
              <div className="bg-cs-card border border-cs-border rounded-xl p-6">
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-gray-400">Audio-Analyse</span>
                  <span className="text-cs-orange font-mono">{Math.round(analysisProgress)}%</span>
                </div>
                <div className="h-3 bg-cs-darker rounded-full overflow-hidden">
                  <motion.div
                    className="h-full bg-gradient-to-r from-cs-orange to-cs-yellow rounded-full"
                    style={{ width: `${analysisProgress}%` }}
                  />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-4">
                  <div className="text-center">
                    <Volume2 className="w-5 h-5 text-cs-blue mx-auto mb-1" />
                    <p className="text-xs text-gray-500">Audio-Extraktion</p>
                  </div>
                  <div className="text-center">
                    <Target className="w-5 h-5 text-cs-orange mx-auto mb-1" />
                    <p className="text-xs text-gray-500">Peak-Detection</p>
                  </div>
                  <div className="text-center">
                    <Scissors className="w-5 h-5 text-cs-green mx-auto mb-1" />
                    <p className="text-xs text-gray-500">Clip-Generierung</p>
                  </div>
                </div>
              </div>

              {/* Waveform visualization */}
              <div className="mt-6 flex items-end justify-center gap-1 h-16">
                {Array.from({ length: 40 }).map((_, i) => (
                  <div
                    key={i}
                    className="w-1.5 bg-cs-orange/60 rounded-full waveform-bar"
                    style={{
                      height: `${20 + Math.random() * 80}%`,
                      animationDelay: `${i * 0.05}s`
                    }}
                  />
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {/* Results */}
        {(appState === 'complete' || appState === 'analyzing') && video.url && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            {/* Video Player */}
            <div className="bg-cs-card border border-cs-border rounded-xl overflow-hidden">
              <div className="relative aspect-video bg-black">
                <video
                  ref={videoRef}
                  className="w-full h-full object-contain"
                  onLoadedMetadata={() => {}}
                />
                {/* Overlay info */}
                {selectedHighlight !== null && highlights[selectedHighlight] && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="absolute top-4 left-4 bg-black/70 backdrop-blur-sm rounded-lg px-3 py-2 border border-cs-orange/50"
                  >
                    <span className={`font-bold ${getIntensityColor(highlights[selectedHighlight].intensity)}`}>
                      {getIntensityLabel(highlights[selectedHighlight].intensity)}
                    </span>
                    <span className="text-gray-400 text-sm ml-2">
                      #{selectedHighlight + 1}
                    </span>
                  </motion.div>
                )}
              </div>

              {/* Controls */}
              <div className="p-4">
                {/* Timeline */}
                <div className="relative h-12 bg-cs-darker rounded-lg mb-4 overflow-hidden cursor-pointer"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = (e.clientX - rect.left) / rect.width;
                    seekTo(x * video.duration);
                  }}
                >
                  {/* Highlight markers on timeline */}
                  {highlights.map((h, i) => (
                    <div
                      key={i}
                      className="absolute top-0 bottom-0 bg-cs-orange/20 border-l border-r border-cs-orange/60 hover:bg-cs-orange/40 transition-colors"
                      style={{
                        left: `${(h.startTime / video.duration) * 100}%`,
                        width: `${((h.endTime - h.startTime) / video.duration) * 100}%`
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        playHighlight(i);
                      }}
                    />
                  ))}
                  {/* Progress */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-cs-orange z-10"
                    style={{ left: `${(video.currentTime / video.duration) * 100}%` }}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => seekTo(Math.max(0, video.currentTime - 5))}
                      className="p-2 text-gray-400 hover:text-white transition-colors"
                    >
                      <SkipBack className="w-5 h-5" />
                    </button>
                    <button
                      onClick={togglePlay}
                      className="p-3 bg-cs-orange rounded-full text-white hover:bg-cs-orange/80 transition-colors"
                    >
                      {video.isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    </button>
                    <button
                      onClick={() => seekTo(Math.min(video.duration, video.currentTime + 5))}
                      className="p-2 text-gray-400 hover:text-white transition-colors"
                    >
                      <SkipForward className="w-5 h-5" />
                    </button>
                    <span className="text-sm text-gray-400 font-mono ml-2">
                      {formatTime(video.currentTime)} / {formatTime(video.duration)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Film className="w-4 h-4 text-gray-500" />
                    <span className="text-sm text-gray-500">
                      {highlights.length} Highlight{highlights.length !== 1 ? 's' : ''} erkannt
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Highlights List */}
            {highlights.length > 0 && (
              <div className="bg-cs-card border border-cs-border rounded-xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Zap className="w-5 h-5 text-cs-orange" />
                    Erkannte Highlights
                  </h3>
                  <span className="text-sm text-gray-500">
                    {highlights.length} Clip{highlights.length !== 1 ? 's' : ''} • 
                    Gesamt: {formatTime(highlights.reduce((acc, h) => acc + (h.endTime - h.startTime), 0))}
                  </span>
                </div>

                <div className="space-y-3 max-h-96 overflow-y-auto pr-2">
                  {highlights.map((highlight, index) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.05 }}
                      className={`flex items-center gap-4 p-4 rounded-lg border transition-all cursor-pointer ${
                        selectedHighlight === index
                          ? 'border-cs-orange bg-cs-orange/10'
                          : 'border-cs-border bg-cs-darker hover:border-cs-orange/30 hover:bg-cs-orange/5'
                      }`}
                      onClick={() => playHighlight(index)}
                    >
                      {/* Number */}
                      <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-cs-darker border border-cs-border flex items-center justify-center">
                        <span className="text-sm font-bold text-gray-400">#{index + 1}</span>
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`font-semibold ${getIntensityColor(highlight.intensity)}`}>
                            {getIntensityLabel(highlight.intensity)}
                          </span>
                          {highlight.intensity > 0.85 && <Star className="w-4 h-4 text-cs-yellow" />}
                        </div>
                        <div className="flex items-center gap-3 text-sm text-gray-500 mt-1">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatTime(highlight.startTime)} - {formatTime(highlight.endTime)}
                          </span>
                          <span>Dauer: {(highlight.endTime - highlight.startTime).toFixed(1)}s</span>
                          <span>Peak: {(highlight.intensity * 100).toFixed(0)}%</span>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); playHighlight(index); }}
                          className="p-2 rounded-lg bg-cs-orange/10 text-cs-orange hover:bg-cs-orange/20 transition-colors"
                          title="Abspielen"
                        >
                          <Play className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); removeHighlight(index); }}
                          className="p-2 rounded-lg bg-cs-red/10 text-cs-red hover:bg-cs-red/20 transition-colors"
                          title="Entfernen"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>

                {/* Summary */}
                <div className="mt-6 pt-4 border-t border-cs-border">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="text-center p-3 bg-cs-darker rounded-lg">
                      <p className="text-2xl font-bold text-cs-orange">{highlights.length}</p>
                      <p className="text-xs text-gray-500">Highlights</p>
                    </div>
                    <div className="text-center p-3 bg-cs-darker rounded-lg">
                      <p className="text-2xl font-bold text-cs-yellow">
                        {highlights.filter(h => h.intensity > 0.85).length}
                      </p>
                      <p className="text-xs text-gray-500">Epic Moments</p>
                    </div>
                    <div className="text-center p-3 bg-cs-darker rounded-lg">
                      <p className="text-2xl font-bold text-cs-blue">
                        {formatTime(highlights.reduce((acc, h) => acc + (h.endTime - h.startTime), 0))}
                      </p>
                      <p className="text-xs text-gray-500">Clip-Zeit gesamt</p>
                    </div>
                    <div className="text-center p-3 bg-cs-darker rounded-lg">
                      <p className="text-2xl font-bold text-cs-green">
                        {highlights.length > 0 ? Math.round(highlights.reduce((acc, h) => acc + h.intensity, 0) / highlights.length * 100) : 0}%
                      </p>
                      <p className="text-xs text-gray-500">Ø Intensität</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* No highlights found */}
            {appState === 'complete' && highlights.length === 0 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="bg-cs-card border border-cs-border rounded-xl p-8 text-center"
              >
                <AlertTriangle className="w-12 h-12 text-cs-yellow mx-auto mb-4" />
                <h3 className="text-lg font-bold text-white mb-2">Keine Highlights erkannt</h3>
                <p className="text-gray-400 mb-4">
                  Versuche die Empfindlichkeit in den Einstellungen zu erhöhen oder lade ein anderes Video hoch.
                </p>
                <button
                  onClick={() => setShowSettings(true)}
                  className="px-4 py-2 bg-cs-orange text-white rounded-lg hover:bg-cs-orange/80 transition-colors"
                >
                  Einstellungen anpassen
                </button>
              </motion.div>
            )}
          </motion.div>
        )}
      </main>

      {/* Hidden canvas for audio processing */}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}

export default App;
