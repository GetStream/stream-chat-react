import React from 'react';
import { act } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';

import { VoiceGlow, VoiceWave } from '..';

describe('VoiceWave and VoiceGlow hydration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hydrates server markup without mismatches', () => {
    const VoiceTree = () => (
      <>
        <VoiceWave state='speaking' />
        <VoiceGlow state='listening' />
        <VoiceGlow rendering='css' state='speaking' />
      </>
    );
    const html = renderToString(<VoiceTree />);
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.appendChild(container);
    const serverCanvases = Array.from(container.querySelectorAll('canvas'));

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onRecoverableError = vi.fn();
    act(() => {
      hydrateRoot(container, <VoiceTree />, { onRecoverableError });
    });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    // The wave keeps its server canvas; the glow may swap its canvas for a Canvas fallback.
    expect(container.querySelector('.str-chat__ai-voice-wave canvas')).toBe(
      serverCanvases[0],
    );
    expect(container.querySelectorAll('[role="img"]')).toHaveLength(3);
    expect(container.querySelector('.str-chat__ai-voice-glow--css')).toBeInTheDocument();
    container.remove();
  });
});
