'use client';

import { Info } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/format';
import { Portal } from './portal';

interface Placement {
  left: number;
  top: number;
  width: number;
  above: boolean;
  arrowX: number;
}

const GUTTER = 16;
const MAX_WIDTH = 300;

/**
 * A small ⓘ button that explains a term in a floating caption bubble.
 * Opens on hover and keyboard focus. A tap or click pins it open, which makes it
 * usable on phones. Rendered in a Portal so glass cards (`backdrop-filter`)
 * and `overflow: hidden` containers can't clip or misplace it.
 */
export function InfoTip({ term, children, className }: { term: string; children: React.ReactNode; className?: string }) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<Placement | null>(null);
  const open = hover || pinned;

  const place = useCallback(() => {
    const el = btn.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(MAX_WIDTH, window.innerWidth - GUTTER * 2);
    const centre = r.left + r.width / 2;
    const left = Math.min(Math.max(centre - width / 2, GUTTER), window.innerWidth - GUTTER - width);
    const above = r.top > 200;
    setPos({ left, width, top: above ? r.top - 10 : r.bottom + 10, above, arrowX: centre - left });
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    const close = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      if (e.type === 'pointerdown' && btn.current?.contains(e.target as Node)) return;
      setPinned(false);
      setHover(false);
    };
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open, place]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={`What is “${term}”?`}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        onClick={(e) => {
          // Inside a <label>, don't also focus the labelled field.
          e.preventDefault();
          e.stopPropagation();
          setPinned((p) => !p);
        }}
        className={cn(
          'inline-flex h-4 w-4 shrink-0 translate-y-[2px] items-center justify-center rounded-full align-baseline text-ink-400 transition hover:text-sun-300 focus-visible:text-sun-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sun-400/40',
          open && 'text-sun-300',
          className,
        )}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && pos && (
        <Portal>
          <div
            id={id}
            role="tooltip"
            className="pointer-events-none fixed z-[70]"
            style={{ left: pos.left, top: pos.top, width: pos.width, transform: pos.above ? 'translateY(-100%)' : undefined }}
          >
            <div className="relative rounded-2xl border border-white/10 bg-ink-900/95 p-3.5 text-left shadow-[0_18px_50px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xl">
              <p className="text-[13px] font-bold text-white">{term}</p>
              <div className="mt-1 space-y-1.5 text-xs font-normal normal-case leading-relaxed tracking-normal text-ink-300">{children}</div>
              <span
                aria-hidden
                className={cn(
                  'absolute h-2.5 w-2.5 rotate-45 border-white/10 bg-ink-900',
                  pos.above ? '-bottom-[6px] border-b border-r' : '-top-[6px] border-l border-t',
                )}
                style={{ left: Math.min(Math.max(pos.arrowX - 5, 14), pos.width - 19) }}
              />
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
