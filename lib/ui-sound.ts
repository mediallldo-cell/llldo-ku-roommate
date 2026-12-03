export function playUiSound() {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") return;

  const context = new window.AudioContext();
  const oscillator = context.createOscillator();
  const volume = context.createGain();
  const endTime = context.currentTime + 0.08;

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(660, context.currentTime);
  volume.gain.setValueAtTime(0.035, context.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001, endTime);
  oscillator.connect(volume);
  volume.connect(context.destination);
  oscillator.addEventListener("ended", () => { void context.close(); }, { once: true });
  oscillator.start();
  oscillator.stop(endTime);
}
