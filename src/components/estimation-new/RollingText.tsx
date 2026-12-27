'use client';

import gsap from 'gsap';
import {useLayoutEffect, useRef} from 'react';

interface RollingTextProps {
  value: string;
  className?: string;
  /** 'controlled' leaves digit strip animation to a parent GSAP timeline (e.g. Table rows). */
  mode?: 'controlled' | 'auto';
  triggerKey?: string | number;
  delay?: number;
  duration?: number;
}

const DIGITS_TWICE = Array.from({length: 20}, (_, i) => i % 10);

export function RollingText({
  value,
  className = '',
  mode = 'auto',
  triggerKey,
  delay = 0.05,
  duration = 0.82,
}: RollingTextProps) {
  const rootRef = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    if (mode !== 'auto' || !rootRef.current) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nodes = Array.from(rootRef.current.querySelectorAll<HTMLElement>('.roll-dg'));
    const ctx = gsap.context(() => {
      nodes.forEach((node, idx) => {
        const strip = node.querySelector<HTMLElement>('.roll-dg__strip');
        if (!strip) return;
        const d = Number(node.dataset.d ?? 0);
        const targetY = -((10 + d) / 20) * 100;
        if (reduced) {
          gsap.set(strip, {yPercent: targetY});
        } else {
          gsap.fromTo(
            strip,
            {yPercent: 0},
            {
              yPercent: targetY,
              duration: duration + idx * 0.045,
              delay,
              ease: 'expo.out',
              overwrite: true,
            },
          );
        }
      });
    }, rootRef);
    return () => ctx.revert();
  }, [value, mode, triggerKey, delay, duration]);

  return (
    <span ref={rootRef} className={`roll-num ${className}`} aria-label={value}>
      {Array.from(value).map((ch, idx) => {
        if (!/\d/.test(ch)) {
          return (
            <span key={`s-${idx}`} className="roll-sep whitespace-pre" aria-hidden="true">
              {ch}
            </span>
          );
        }
        return (
          <span key={`d-${idx}-${ch}`} className="roll-dg" data-d={ch} aria-hidden="true">
            <span className="roll-dg__w">{ch}</span>
            <span className="roll-dg__strip">
              {DIGITS_TWICE.map((n, k) => (
                <b key={k}>{n}</b>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
