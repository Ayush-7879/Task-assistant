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
  const stoppedRef = useRef(false);

  // onText: called while you speak (live text). onEnd: called once with the final text when you stop.
  // opts.keepGoing: for long dictation (meeting notes). The browser ends a recognition after a pause in speech; with
  // keepGoing it is started again straight away, so it only stops when you press Stop. The words so far are kept.
  const start = useCallback((lang, onText, onEnd, opts = {}) => {
    if (!SpeechRecognition) return;
    setError("");
    const keep = Boolean(opts.keepGoing);
    stoppedRef.current = false;
    let committed = ""; // everything said before the latest restart
    let finalText = "";
    let failed = false;

    const run = () => {
      const rec = new SpeechRecognition();
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = keep;
      rec.onresult = (e) => {
        const now = Array.from(e.results).map((r) => r[0].transcript).join(" ");
        finalText = `${committed} ${now}`.trim();
        onText(finalText);
      };
      rec.onerror = (e) => {
        if (keep && (e.error === "no-speech" || e.error === "aborted")) return; // a pause is not a failure
        failed = true;
        setError(MESSAGES[e.error] || "Voice input failed. Try again.");
      };
      rec.onend = () => {
        if (keep && !failed && !stoppedRef.current) {
          committed = finalText;
          setTimeout(() => {
            if (stoppedRef.current) return;
            try { run(); } catch { setListening(false); }
          }, 200);
          return;
        }
        setListening(false);
        if (!failed && finalText.trim()) onEnd?.(finalText.trim());
      };
      recRef.current = rec;
      rec.start();
    };
    run();
    setListening(true);
  }, []);

  const stop = useCallback(() => {
    stoppedRef.current = true;
    recRef.current?.stop();
  }, []);

  useEffect(() => () => {
    stoppedRef.current = true;
    recRef.current?.abort();
  }, []);

  return { supported: Boolean(SpeechRecognition), listening, error, start, stop };
}
