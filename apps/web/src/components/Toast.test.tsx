import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { ToastRegion } from './Toast';
import { useToast, type ToastState } from './use-toast';

afterEach(() => {
  vi.useRealTimers();
});

const saved: ToastState = { id: 1, message: 'Zapisano profil.' };

describe('ToastRegion', () => {
  it('keeps an empty polite live region in the page before any message, and puts the message into it', () => {
    const { rerender } = render(<ToastRegion toast={null} onClose={() => undefined} />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();

    rerender(<ToastRegion toast={saved} onClose={() => undefined} />);

    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('Zapisano profil.');
  });

  it('closes the toast after about 4 seconds', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<ToastRegion toast={saved} onClose={onClose} />);

    act(() => {
      vi.advanceTimersByTime(3_999);
    });
    expect(onClose).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps its timer when the parent passes a new onClose on each render', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const close = () => {
      onClose();
    };
    const { rerender } = render(<ToastRegion toast={saved} onClose={close} />);

    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    rerender(<ToastRegion toast={saved} onClose={() => close()} />);
    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('uses a longer time when the toast has one', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<ToastRegion toast={{ id: 1, message: 'Zarchiwizowano zadanie.', durationMs: 10_000 }} onClose={onClose} />);

    act(() => {
      vi.advanceTimersByTime(9_999);
    });
    expect(onClose).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('can be closed with the close button', () => {
    const onClose = vi.fn();
    render(<ToastRegion toast={saved} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Zamknij komunikat' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows an action button when the toast has one', () => {
    const onClick = vi.fn();
    render(
      <ToastRegion
        toast={{ id: 1, message: 'Zarchiwizowano zadanie.', action: { label: 'Cofnij', onClick } }}
        onClose={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cofnij' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('useToast', () => {
  it('shows a message, hides it, and gives a repeated message a new id so its timer starts again', () => {
    const { result } = renderHook(() => useToast());
    expect(result.current.toast).toBeNull();

    act(() => result.current.show('Zapisano zadanie.'));
    const first = result.current.toast;
    expect(first?.message).toBe('Zapisano zadanie.');
    act(() => result.current.show('Zapisano zadanie.'));
    expect(result.current.toast?.id).not.toBe(first?.id);

    act(() => result.current.hide());
    expect(result.current.toast).toBeNull();
  });

  it('keeps the duration and the action given to show', () => {
    const { result } = renderHook(() => useToast());
    const action = { label: 'Cofnij', onClick: () => undefined };

    act(() => result.current.show('Zarchiwizowano zadanie.', { durationMs: 10_000, action }));

    expect(result.current.toast).toEqual({ id: 1, message: 'Zarchiwizowano zadanie.', durationMs: 10_000, action });
  });
});
