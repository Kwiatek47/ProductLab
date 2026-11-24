import type { ModesResponse } from '../api';
import { minutes } from '../labels';

export type ModeInfo = ModesResponse['modes'][number];

interface ModeChoiceProps {
  /** Radio group name. Each form needs its own. */
  name: string;
  modes: ModeInfo[];
  value: string;
  onChange: (mode: string) => void;
}

/** Mode choice with the phases and their time limits (spec 003, "User interface"). */
export function ModeChoice({ name, modes, value, onChange }: ModeChoiceProps) {
  return (
    <div className="mt-2 grid gap-2">
      {modes.map((mode) => (
        <label
          key={mode.key}
          className={`block cursor-pointer rounded-md border-2 p-3 focus-within:ring-2 focus-within:ring-indigo-500 ${
            value === mode.key ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'
          }`}
        >
          <input
            type="radio"
            name={name}
            value={mode.key}
            checked={value === mode.key}
            onChange={() => onChange(mode.key)}
            className="sr-only"
          />
          <span className="block font-medium">{mode.name}</span>
          <span className="block text-sm text-slate-600">
            {mode.phases.map((phase) => `${phase.name} · ${minutes(phase.timeLimitSeconds)}`).join(', ')}
          </span>
        </label>
      ))}
    </div>
  );
}
