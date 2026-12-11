// A quiet two-note UI tick. Created on the first carousel interaction, so nothing is downloaded.
let audio: AudioContext | undefined;
let last = -Infinity;

export function primeCarouselSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
  } catch { /* Browser audio support is optional. */ }
}

export function playCarouselTick() {
  if (!audio || audio.state !== "running" || document.hidden) return;
  const now = audio.currentTime;
  if (now - last < 0.07) return;
  last = now;
  for (const [delay, hz, gain] of [[0, 660, 0.045], [0.017, 970, 0.026]]) {
    const voice = audio.createOscillator();
    const volume = audio.createGain();
    const at = now + delay;
    voice.type = "sine";
    voice.frequency.setValueAtTime(hz, at);
    voice.frequency.exponentialRampToValueAtTime(hz * 0.72, at + 0.035);
    volume.gain.setValueAtTime(gain, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.038);
    voice.connect(volume).connect(audio.destination);
    voice.onended = () => { voice.disconnect(); volume.disconnect(); };
    voice.start(at);
    voice.stop(at + 0.045);
  }
}
