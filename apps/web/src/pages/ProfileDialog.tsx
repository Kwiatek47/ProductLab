import { useEffect, useId, useState, type FormEvent } from 'react';
import { api, ApiError, type Language, type User } from '../api';
import { languageLabels } from '../labels';

const LANGUAGES: Language[] = ['PL', 'EN'];

const messages = {
  displayName: 'Podaj imię (od 1 do 40 znaków).',
  onlyAdmin: 'Jesteś jedynym administratorem. Najpierw nadaj rolę administratora innemu użytkownikowi.',
  offline: 'Brak połączenia z serwerem.',
  unknown: 'Coś poszło nie tak. Spróbuj ponownie.',
};

function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return messages.offline;
  if (error.status === 409) return messages.onlyAdmin;
  return messages.unknown;
}

interface ProfileDialogProps {
  user: User;
  onClose: () => void;
  onSaved: (user: User) => void;
  onDeleted: () => void;
}

/**
 * Profile dialog opened from the initials in the header (spec 001, "User
 * interface"): display name, default conversation language and account
 * delete with a confirmation. The design has no artboard for it.
 */
export function ProfileDialog({ user, onClose, onSaved, onDeleted }: ProfileDialogProps) {
  const titleId = useId();
  const nameId = useId();
  const languageId = useId();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [language, setLanguage] = useState<Language>(user.defaultLanguage);
  const [nameError, setNameError] = useState('');
  const [formError, setFormError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const name = displayName.trim();
    setFormError('');
    if (name.length < 1 || name.length > 40) {
      setNameError(messages.displayName);
      return;
    }
    setNameError('');
    setBusy(true);
    try {
      onSaved(await api.updateProfile({ displayName: name, defaultLanguage: language }));
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && error.status === 400) setNameError(messages.displayName);
      else setFormError(errorMessage(error));
    }
  }

  async function deleteAccount(): Promise<void> {
    setBusy(true);
    setFormError('');
    try {
      await api.deleteAccount();
      onDeleted();
    } catch (error) {
      setBusy(false);
      setConfirming(false);
      setFormError(errorMessage(error));
    }
  }

  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-lg sm:p-6"
      >
        <h2 id={titleId} className="text-lg font-semibold">
          Profil
        </h2>
        <p className="mt-1 break-all text-sm text-slate-600">{user.email}</p>

        <form noValidate onSubmit={(event) => void save(event)} className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor={nameId} className="text-sm font-medium">
              Imię i nazwisko
            </label>
            <input
              id={nameId}
              autoComplete="name"
              value={displayName}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${nameId}-error` : undefined}
              onChange={(event) => setDisplayName(event.target.value)}
              className={`rounded-md border px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500 ${
                nameError ? 'border-red-500' : 'border-slate-300'
              }`}
            />
            {nameError && (
              <p id={`${nameId}-error`} className="text-sm text-red-600">
                {nameError}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={languageId} className="text-sm font-medium">
              Domyślny język rozmowy
            </label>
            <select
              id={languageId}
              value={language}
              onChange={(event) => setLanguage(event.target.value as Language)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {LANGUAGES.map((value) => (
                <option key={value} value={value}>
                  {languageLabels[value]}
                </option>
              ))}
            </select>
          </div>

          {formError && (
            <p role="alert" className="text-sm text-red-600">
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-60"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              Zapisz
            </button>
          </div>
        </form>

        <section className="mt-6 border-t border-slate-200 pt-4">
          {confirming ? (
            <div role="alertdialog" aria-label="Potwierdź usunięcie konta" className="rounded-md bg-red-50 p-3">
              <p className="text-sm text-red-800">
                Czy na pewno usunąć konto? Usuniemy wszystkie Twoje sesje, rozmowy i wyniki. Tej operacji nie można
                cofnąć.
              </p>
              <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={busy}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-60"
                >
                  Nie, wróć
                </button>
                <button
                  type="button"
                  onClick={() => void deleteAccount()}
                  disabled={busy}
                  className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  Tak, usuń konto
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy}
              className="text-sm font-medium text-red-700 hover:underline disabled:opacity-60"
            >
              Usuń konto
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
