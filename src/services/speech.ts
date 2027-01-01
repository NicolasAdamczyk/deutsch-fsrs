const PREFERRED_FEMALE_DE_VOICES = [
  'katja',
  'hedda',
  'anna',
  'vicki',
  'amala',
  'louisa',
  'elke',
  'female',
  'frau',
  'google deutsch',
  'microsoft katja',
  'microsoft hedda',
];

let activeUtterance: SpeechSynthesisUtterance | null = null;
let lastFailureLogAt = 0;

function waitForVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const current = synth.getVoices();
  if (current.length > 0) return Promise.resolve(current);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener('voiceschanged', onVoicesChanged);
      resolve(synth.getVoices());
    };
    const onVoicesChanged = () => finish();

    synth.addEventListener('voiceschanged', onVoicesChanged);
    window.setTimeout(finish, 600);
  });
}

function pickGermanFemaleVoice(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | undefined {
  const germanVoices = voices.filter((v) => {
    const lang = v.lang.toLowerCase();
    const name = v.name.toLowerCase();
    return (
      lang.startsWith('de') ||
      name.includes('deutsch') ||
      name.includes('german')
    );
  });

  if (germanVoices.length === 0) return undefined;

  const deDeVoices = germanVoices.filter((v) =>
    v.lang.toLowerCase().startsWith('de-de')
  );
  const pool = deDeVoices.length > 0 ? deDeVoices : germanVoices;

  const preferred = pool.find((voice) => {
    const haystack = `${voice.name} ${voice.voiceURI}`.toLowerCase();
    return PREFERRED_FEMALE_DE_VOICES.some((token) =>
      haystack.includes(token)
    );
  });

  return preferred ?? pool[0];
}

export function listGermanVoices(): { name: string; lang: string }[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith('de'))
    .map((v) => ({ name: v.name, lang: v.lang }));
}

export function getActiveSpeechUtterance(): SpeechSynthesisUtterance | null {
  return activeUtterance;
}

export async function speakGerman(
  text: string,
  rate: number = 0.95
): Promise<{ ok: boolean; reason?: string }> {
  const cleaned = text.trim();
  if (!cleaned) return { ok: false, reason: 'Texte vide' };

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return {
      ok: false,
      reason: 'Synthèse vocale indisponible sur cet appareil.',
    };
  }

  const synth = window.speechSynthesis;
  const voices = await waitForVoices(synth);
  const germanVoice = pickGermanFemaleVoice(voices);

  if (!germanVoice) {
    const now = Date.now();
    if (now - lastFailureLogAt > 5000) {
      lastFailureLogAt = now;
      console.warn(
        '[speech] Aucune voix allemande (de-DE) détectée. Voix disponibles :',
        voices.map((v) => `${v.name} (${v.lang})`)
      );
    }
    return {
      ok: false,
      reason:
        'Aucune voix allemande installée. Ajoute Deutsch (Deutschland) dans les paramètres vocaux.',
    };
  }

  if (synth.speaking || synth.pending) {
    synth.cancel();
  }

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(cleaned);
    activeUtterance = utterance;

    utterance.voice = germanVoice;
    utterance.lang = germanVoice.lang || 'de-DE';
    utterance.rate = rate;
    utterance.volume = 1;

    let finished = false;
    const done = (ok: boolean, reason?: string) => {
      if (finished) return;
      finished = true;
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      resolve({ ok, reason });
    };

    const guardTimer = window.setTimeout(() => {
      if (!finished && !synth.speaking) {
        done(false, 'La voix allemande ne répond pas sur ce navigateur.');
      }
    }, 2500);

    utterance.onend = () => {
      window.clearTimeout(guardTimer);
      done(true);
    };

    utterance.onerror = (event) => {
      window.clearTimeout(guardTimer);
      done(false, `Audio allemand impossible (${event.error || 'erreur'}).`);
    };

    try {
      synth.resume();
      synth.speak(utterance);
    } catch {
      window.clearTimeout(guardTimer);
      done(false, 'Erreur au démarrage de la synthèse vocale.');
    }
  });
}