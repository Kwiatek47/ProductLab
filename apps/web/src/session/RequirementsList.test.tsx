import { render, screen, within } from '@testing-library/react';
import { startedState } from '../test-helpers';
import { RequirementsList } from './RequirementsList';

describe('RequirementsList', () => {
  it('shows each released requirement with its phase and the time since the session start', () => {
    render(
      <RequirementsList
        phases={startedState.phases}
        startedAt="2026-11-24T10:00:00.000Z"
        requirements={[
          { id: 'r1', text: 'Linki wygasają po 30 dniach.', phaseId: 'phase-1', releasedAt: '2026-11-24T10:05:07.000Z' },
          { id: 'r2', text: 'Liczba kliknięć.', phaseId: 'phase-1', releasedAt: '2026-11-24T10:10:00.000Z' },
        ]}
      />,
    );

    const list = screen.getByRole('region', { name: 'Nowe wymagania' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Linki wygasają po 30 dniach.');
    expect(items[0]).toHaveTextContent('Projekt systemu · 05:07 od startu');
    expect(items[1]).toHaveTextContent('10:00 od startu');
  });

  it('says that the agent will add requirements while the list is empty', () => {
    render(<RequirementsList phases={startedState.phases} startedAt={startedState.startedAt} requirements={[]} />);

    expect(screen.getByText('Agent doda tu nowe wymagania w trakcie sesji.')).toBeInTheDocument();
  });

  it('says that an ended session got no requirements (T25)', () => {
    render(<RequirementsList phases={startedState.phases} startedAt={startedState.startedAt} requirements={[]} ended />);

    expect(screen.getByText('Brak nowych wymagań w tej sesji.')).toBeInTheDocument();
  });
});
