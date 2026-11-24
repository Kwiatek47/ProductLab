import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { jsonResponse, sentBody, stubFetch, testUser } from '../test-helpers';
import { ProfileDialog } from './ProfileDialog';

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderDialog() {
  const props = { onClose: vi.fn(), onSaved: vi.fn(), onDeleted: vi.fn() };
  render(<ProfileDialog user={testUser} {...props} />);
  return props;
}

describe('ProfileDialog', () => {
  it('shows the current name and language and sends both with PUT /api/users/me', async () => {
    const saved = { ...testUser, displayName: 'Jan Kowalski', defaultLanguage: 'EN' };
    const fetch = stubFetch({ 'PUT /api/users/me': () => jsonResponse(200, saved) });
    const props = renderDialog();

    expect(screen.getByLabelText('Imię i nazwisko')).toHaveValue('Anna Nowak');
    expect(screen.getByLabelText('Domyślny język rozmowy')).toHaveValue('PL');
    fireEvent.change(screen.getByLabelText('Imię i nazwisko'), { target: { value: '  Jan Kowalski ' } });
    fireEvent.change(screen.getByLabelText('Domyślny język rozmowy'), { target: { value: 'EN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    await vi.waitFor(() => expect(props.onSaved).toHaveBeenCalledWith(saved));
    expect(sentBody(fetch)).toEqual({ displayName: 'Jan Kowalski', defaultLanguage: 'EN' });
  });

  it('shows an error under the name field for a blank name and sends nothing', () => {
    const fetch = stubFetch({});
    renderDialog();

    fireEvent.change(screen.getByLabelText('Imię i nazwisko'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz' }));

    expect(screen.getByText('Podaj imię (od 1 do 40 znaków).')).toBeInTheDocument();
    expect(screen.getByLabelText('Imię i nazwisko')).toHaveAttribute('aria-invalid', 'true');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('asks for confirmation and says the delete cannot be undone; "Nie, wróć" deletes nothing', () => {
    const fetch = stubFetch({});
    renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Usuń konto' }));

    expect(screen.getByRole('alertdialog')).toHaveTextContent('Tej operacji nie można cofnąć.');
    fireEvent.click(screen.getByRole('button', { name: 'Nie, wróć' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows a Polish message and keeps the account when the only admin tries to delete it (409)', async () => {
    stubFetch({
      'DELETE /api/users/me': () =>
        jsonResponse(409, { statusCode: 409, message: 'The only admin cannot delete the account' }),
    });
    const props = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Usuń konto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, usuń konto' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Jesteś jedynym administratorem.');
    expect(props.onDeleted).not.toHaveBeenCalled();
  });

  it('closes with "Anuluj" and with Escape', () => {
    stubFetch({});
    const props = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(props.onClose).toHaveBeenCalledTimes(2);
  });
});
