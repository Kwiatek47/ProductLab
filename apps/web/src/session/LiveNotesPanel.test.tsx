import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ObservationView } from '../api';
import { LiveNotesPanel } from './LiveNotesPanel';

function note(id: string, sentiment: ObservationView['sentiment'], text: string): ObservationView {
  return {
    id,
    phaseId: 'phase-1',
    criterion: 'scaling',
    criterionName: 'Skalowanie',
    sentiment,
    text,
    createdAt: '2026-11-24T10:03:00.000Z',
  };
}

describe('LiveNotesPanel', () => {
  it('shows each note with its criterion and a plus or minus mark, the newest first', () => {
    render(<LiveNotesPanel observations={[note('o1', 'POSITIVE', 'Dobry cache.'), note('o2', 'NEGATIVE', 'Brak kolejki.')]} />);

    const items = within(screen.getByRole('region', { name: 'Notatki na żywo' })).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Minus');
    expect(items[0]).toHaveTextContent('Skalowanie');
    expect(items[0]).toHaveTextContent('Brak kolejki.');
    expect(items[1]).toHaveTextContent('Plus');
    expect(items[1]).toHaveTextContent('Dobry cache.');
  });

  it('collapses and expands the notes with the header button', () => {
    render(<LiveNotesPanel observations={[note('o1', 'POSITIVE', 'Dobry cache.')]} />);
    const toggle = screen.getByRole('button', { name: /Notatki na żywo/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Dobry cache.')).not.toBeInTheDocument();
    expect(toggle).toHaveTextContent('(1)');

    fireEvent.click(toggle);

    expect(screen.getByText('Dobry cache.')).toBeInTheDocument();
  });

  it('says that there are no notes yet', () => {
    render(<LiveNotesPanel observations={[]} />);

    expect(screen.getByText('Agent nie dodał jeszcze notatek.')).toBeInTheDocument();
  });

  it('says that an ended session has no notes', () => {
    render(<LiveNotesPanel observations={[]} ended />);

    expect(screen.getByText('Brak notatek w tej sesji.')).toBeInTheDocument();
    expect(screen.queryByText('Agent nie dodał jeszcze notatek.')).not.toBeInTheDocument();
  });
});
