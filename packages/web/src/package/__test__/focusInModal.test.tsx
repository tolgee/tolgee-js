import React, { act } from 'react';
import { Dialog } from '@mui/material';
import { createRoot, Root } from 'react-dom/client';

import { DEVTOOLS_ID } from '../constants';
import { getRootElement } from '../ui/getRootElement';

describe('devtools UI over a modal of the page', () => {
  let pageRoot: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    pageRoot = createRoot(container);
    act(() => {
      pageRoot.render(
        <Dialog open transitionDuration={0}>
          <button id="page-button">Confirm</button>
        </Dialog>
      );
    });
  });

  afterEach(() => {
    act(() => pageRoot.unmount());
    document.body.innerHTML = '';
  });

  it('keeps focus in the devtools input', () => {
    const input = document.createElement('input');
    getRootElement().appendChild(input);

    act(() => input.focus());

    expect(document.activeElement?.id).toBe(DEVTOOLS_ID);
    expect((input.getRootNode() as ShadowRoot).activeElement).toBe(input);
  });

  it('leaves the focus trap of the page working', () => {
    const outside = document.createElement('input');
    document.body.appendChild(outside);

    act(() => outside.focus());

    expect(document.activeElement).not.toBe(outside);
  });
});
