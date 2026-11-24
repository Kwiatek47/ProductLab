import { useState } from 'react';
import type { Language } from '../api';

/**
 * Language and live notes of a session form (spec 003/R6). Until the user
 * picks a language, the form follows the user's default language, also after
 * a change in the profile. Live notes start on.
 */
export function useSessionOptions(defaultLanguage: Language) {
  const [chosenLanguage, setLanguage] = useState<Language | null>(null);
  const [liveNotes, setLiveNotes] = useState(true);
  return { language: chosenLanguage ?? defaultLanguage, setLanguage, liveNotes, setLiveNotes };
}
