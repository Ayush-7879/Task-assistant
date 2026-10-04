// A short two-note beep for new notifications, made with the browser's Web Audio (no sound file needed).
// Browsers only allow sound after the person has clicked or typed on the page once, so the audio is "unlocked"
// by the first click, tap or key press. Until then a notification still shows, just without the beep.

const KEY = "ta_sound";
let ctx = null;
let lastAt = 0;

export const soundOn = () => {
  try {
    return localStorage.getItem(KEY) !== "off"; // on by default
  } catch {
    return true;
  }
};

export const setSound = (on) => {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* storage blocked: the choice just will not stick */
  }
};

const audio = () => {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    ctx = null;
  }
  return ctx;
};

// Call once; the first gesture creates and resumes the audio so later beeps are allowed to play.
let installed = false;
export function installAudioUnlock() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const unlock = () => {
    const c = audio();
    if (c && c.state === "suspended") c.resume().catch(() => {});
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
}

function tone(c, freq, start, length) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  // quick fade in and out so it does not click
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.07, start + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(c.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

// Plays the beep. Does nothing when sound is turned off, when the browser has not allowed audio yet, or when a beep
// just played (several alerts that arrive together make one beep).
export function playBeep() {
  if (!soundOn()) return;
  const now = Date.now();
  if (now - lastAt < 1500) return;
  const c = audio();
  if (!c) return;
  if (c.state === "suspended") {
    c.resume().catch(() => {});
    if (c.state === "suspended") return; // no click or key press yet: the browser blocks sound
  }
  lastAt = now;
  const t = c.currentTime + 0.01;
  tone(c, 880, t, 0.16);
  tone(c, 1175, t + 0.2, 0.22);
}
