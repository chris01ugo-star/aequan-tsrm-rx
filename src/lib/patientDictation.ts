/**
 * Dettatura in accettazione. Oggi usa il riconoscimento vocale del browser (it-IT).
 * Per passare a un endpoint di trascrizione basta sostituire `startItalianDictation`:
 * la UI chiama solo questo modulo e invia il testo già trascritto.
 */

type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
};

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  0: { transcript: string };
};

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => BrowserSpeechRecognition;
  webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
};

export function dictationSupported(): boolean {
  if (typeof window === "undefined") return false;
  const host = window as SpeechWindow;
  return Boolean(host.SpeechRecognition || host.webkitSpeechRecognition);
}

export function startItalianDictation(handlers: {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onEnd: () => void;
}): () => void {
  const host = window as SpeechWindow;
  const Ctor = host.SpeechRecognition || host.webkitSpeechRecognition;
  if (!Ctor) {
    handlers.onEnd();
    return () => undefined;
  }
  const recognition = new Ctor();
  recognition.lang = "it-IT";
  recognition.continuous = false;
  recognition.interimResults = true;
  let finalText = "";
  recognition.onresult = (event) => {
    let interim = "";
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const piece = event.results[index][0]?.transcript ?? "";
      if (event.results[index].isFinal) finalText = `${finalText} ${piece}`.trim();
      else interim = `${interim} ${piece}`.trim();
    }
    handlers.onPartial([finalText, interim].filter(Boolean).join(" "));
  };
  recognition.onerror = () => handlers.onEnd();
  recognition.onend = () => {
    if (finalText) handlers.onFinal(finalText);
    handlers.onEnd();
  };
  recognition.start();
  return () => {
    recognition.onresult = null;
    recognition.onend = null;
    recognition.stop();
  };
}
