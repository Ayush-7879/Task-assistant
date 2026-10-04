import { useCallback, useEffect, useRef, useState } from "react";

// Browser speech-to-text (free, built in). Works best in Chrome and Edge.
const SpeechRecognition =
  typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

const MESSAGES = {
  "not-allowed": "Microphone permission is blocked. Allow it in the browser address bar.",
  "service-not-allowed": "Microphone permission is blocked. Allow it in the browser address bar.",
  "no-speech": "I did not hear anything. Try again.",
  "audio-capture": "No microphone found.",
  network: "Speech recognition could not reach the speech service. Check your internet, and open the app in Chrome or Edge (it does not work in Brave, Firefox or the Claude app preview). You can still type.",
};

export function useSpeech() {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const recRef = useRef(null);

  // onText: called while you speak (live text). onEnd: called once with the final text when you stop.
  const start = useCallback((lang, onText, onEnd) => {
    if (!SpeechRecognition) return;
    setError("");
    const rec = new SpeechRecognition();
    let finalText = "";
    let failed = false;
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      finalText = Array.from(e.results).map((r) => r[0].transcript).join(" ");
      onText(finalText);
    };
    rec.onerror = (e) => {
      failed = true;
      setError(MESSAGES[e.error] || "Voice input failed. Try again.");
    };
    rec.onend = () => {
      setListening(false);
      if (!failed && finalText.trim()) onEnd?.(finalText.trim());
    };
    recRef.current = rec;
    rec.start();
    setListening(true);
  }, []);

  const stop = useCallback(() => recRef.current?.stop(), []);

  useEffect(() => () => recRef.current?.abort(), []);

  return { supported: Boolean(SpeechRecognition), listening, error, start, stop };
}
