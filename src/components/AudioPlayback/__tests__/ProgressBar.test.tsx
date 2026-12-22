import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { ProgressBar } from '../components/ProgressBar';

describe('ProgressBar', () => {
  it('adds slider semantics', () => {
    render(<ProgressBar progress={40} seek={vi.fn()} />);

    const root = screen.getByTestId('audio-progress');
    expect(root).toHaveAttribute('role', 'slider');
    expect(root).toHaveAttribute('aria-label', 'Seek audio position');
    expect(root).toHaveAttribute('tabindex', '0');
    expect(root).toHaveAttribute('aria-valuemin', '0');
    expect(root).toHaveAttribute('aria-valuemax', '100');
    expect(root).toHaveAttribute('aria-valuenow', '40');
    expect(root).toHaveAttribute('aria-valuetext', 'Audio position 40 percent');
  });

  it('seeks forward with ArrowRight key', () => {
    const seek = vi.fn();
    render(<ProgressBar progress={40} seek={seek} />);

    const root = screen.getByTestId('audio-progress');
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(
      fromPartial<DOMRect>({
        width: 200,
        x: 10,
      }),
    );

    fireEvent.keyDown(root, { key: 'ArrowRight' });

    expect(seek).toHaveBeenCalledWith({
      clientX: 100,
      currentTarget: root,
    });
  });

  it('seeks forward with PageUp key using larger step', () => {
    const seek = vi.fn();
    render(<ProgressBar progress={40} seek={seek} />);

    const root = screen.getByTestId('audio-progress');
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(
      fromPartial<DOMRect>({
        width: 200,
        x: 10,
      }),
    );

    fireEvent.keyDown(root, { key: 'PageUp' });

    expect(seek).toHaveBeenCalledWith({
      clientX: 110,
      currentTarget: root,
    });
  });

  describe('with a seek handler that measures from the left edge', () => {
    // A 200px wide track that starts at x = 10.
    const renderTrack = (dir: 'ltr' | 'rtl') => {
      const soughtRatios: number[] = [];
      render(
        <div dir={dir}>
          <ProgressBar
            progress={40}
            seek={({ clientX, currentTarget }) => {
              const { width, x } = currentTarget.getBoundingClientRect();
              soughtRatios.push((clientX - x) / width);
            }}
          />
        </div>,
      );
      const track = screen.getByTestId('audio-progress');
      vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(
        fromPartial<DOMRect>({ width: 200, x: 10 }),
      );
      return { soughtRatios, track };
    };

    // The point 25% into the audio is drawn 50px from the edge the track fills from.
    it.each([
      { clientX: 60, dir: 'ltr' as const },
      { clientX: 160, dir: 'rtl' as const },
    ])('seeks to the clicked point in $dir', ({ clientX, dir }) => {
      const { soughtRatios, track } = renderTrack(dir);

      fireEvent.click(track, { clientX });

      expect(soughtRatios).toEqual([0.25]);
    });

    it.each([
      { clientX: 60, dir: 'ltr' as const },
      { clientX: 160, dir: 'rtl' as const },
    ])('seeks to the dragged point in $dir', ({ clientX, dir }) => {
      const { soughtRatios, track } = renderTrack(dir);

      fireEvent.pointerDown(track);
      fireEvent.pointerMove(track, { clientX });

      expect(soughtRatios).toEqual([0.25]);
    });

    it.each([
      { dir: 'ltr' as const, key: 'ArrowRight', ratio: 0.45 },
      { dir: 'ltr' as const, key: 'ArrowLeft', ratio: 0.35 },
      { dir: 'rtl' as const, key: 'ArrowLeft', ratio: 0.45 },
      { dir: 'rtl' as const, key: 'ArrowRight', ratio: 0.35 },
      { dir: 'rtl' as const, key: 'Home', ratio: 0 },
      { dir: 'rtl' as const, key: 'End', ratio: 1 },
    ])('seeks to $ratio with $key in $dir', ({ dir, key, ratio }) => {
      const { soughtRatios, track } = renderTrack(dir);

      fireEvent.keyDown(track, { key });

      expect(soughtRatios).toEqual([ratio]);
    });
  });

  it('adds time-based aria-valuetext when duration data is available', () => {
    render(
      <ProgressBar
        durationSeconds={200}
        progress={40}
        secondsElapsed={80}
        seek={vi.fn()}
      />,
    );

    const root = screen.getByTestId('audio-progress');
    expect(root).toHaveAttribute('aria-valuetext', 'Audio position 01:20 of 03:20');
  });
});
