'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Render children directly under <body>. Required for full-screen dialogs:
 * our glass cards use `backdrop-filter`, which turns any `position: fixed`
 * descendant into one positioned relative to the card instead of the viewport.
 */
export function Portal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}
