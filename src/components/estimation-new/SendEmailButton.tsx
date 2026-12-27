'use client';

import gsap from 'gsap';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const HOLD_SECONDS = 2.0;

interface SendEmailButtonProps {
  label: string;
  doneLabel?: string;
  email: string;
  doneHint?: string;
  ariaLabel?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  tone?: 'emerald' | 'amber';
  /** Delay (ms) before invoking onSend so the peel-and-fold animation completes cleanly. */
  triggerDelayMs?: number;
  onSend: () => void;
  className?: string;
}

type Phase = 'rest' | 'sending' | 'done';

export function SendEmailButton({
  label,
  doneLabel = 'E-mail envoyé !',
  email,
  doneHint = 'Facture et lien transmis',
  ariaLabel,
  disabled = false,
  size = 'md',
  tone = 'emerald',
  triggerDelayMs = 1700,
  onSend,
  className = '',
}: SendEmailButtonProps) {
  const pillRef = useRef<HTMLDivElement | null>(null);
  const lightRef = useRef<HTMLSpanElement | null>(null);
  const sweepRef = useRef<HTMLSpanElement | null>(null);
  const discRef = useRef<HTMLSpanElement | null>(null);
  const envBackRef = useRef<SVGSVGElement | null>(null);
  const envFrontRef = useRef<SVGSVGElement | null>(null);
  const flapUpRef = useRef<SVGPathElement | null>(null);
  const flapDownRef = useRef<SVGPathElement | null>(null);
  const sealRef = useRef<SVGSVGElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);
  const addrRef = useRef<HTMLSpanElement | null>(null);
  const addrWinRef = useRef<HTMLSpanElement | null>(null);
  const selRef = useRef<HTMLSpanElement | null>(null);
  const slipRef = useRef<HTMLSpanElement | null>(null);
  const slipTextRef = useRef<HTMLSpanElement | null>(null);
  const planeRef = useRef<SVGGElement | null>(null);
  const tickRef = useRef<SVGPathElement | null>(null);
  const liveRef = useRef<HTMLSpanElement | null>(null);

  const phaseRef = useRef<Phase>('rest');
  const [isActive, setIsActive] = useState(false);

  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const holdCallRef = useRef<gsap.core.Tween | null>(null);
  const sendCallRef = useRef<gsap.core.Tween | null>(null);
  const tickLenRef = useRef(20);
  const reducedRef = useRef(false);

  const onSendRef = useRef(onSend);
  const labelPropRef = useRef(label);
  const emailPropRef = useRef(email);

  onSendRef.current = onSend;
  labelPropRef.current = label;
  emailPropRef.current = email;

  const displayEmail = email.trim() || 'Destinataire non renseigné';
  const longestPrimary = label.length >= doneLabel.length ? label : doneLabel;
  const longestSecondary = displayEmail.length >= doneHint.length ? displayEmail : doneHint;

  useIsomorphicLayoutEffect(() => {
    reducedRef.current =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const tick = tickRef.current;
    if (tick) {
      let len = 20;
      try {
        len = tick.getTotalLength() || 20;
      } catch {
        len = 20;
      }
      tickLenRef.current = len;
      gsap.set(tick, {strokeDasharray: len, strokeDashoffset: len});
    }

    if (flapUpRef.current) {
      gsap.set(flapUpRef.current, {scaleY: 0, transformOrigin: '50% 100%'});
    }
    if (flapDownRef.current) {
      gsap.set(flapDownRef.current, {scaleY: 1, transformOrigin: '50% 0%'});
    }
    if (sealRef.current) {
      gsap.set(sealRef.current, {autoAlpha: 0, scale: 0.4, transformOrigin: '50% 58%'});
    }
    const envs = [envBackRef.current, envFrontRef.current].filter(Boolean);
    if (envs.length > 0) {
      gsap.set(envs, {transformOrigin: '50% 60%'});
    }
    if (planeRef.current) {
      gsap.set(planeRef.current, {transformOrigin: '50% 50%'});
    }

    const handleResize = () => {
      if (phaseRef.current === 'rest' && slipRef.current) {
        gsap.set(slipRef.current, {autoAlpha: 0});
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      tlRef.current?.kill();
      holdCallRef.current?.kill();
      sendCallRef.current?.kill();
    };
  }, []);

  // Keep visible resting text synchronized when parent props update between runs.
  useEffect(() => {
    if (phaseRef.current === 'rest') {
      if (labelRef.current) labelRef.current.textContent = label;
      if (addrRef.current) addrRef.current.textContent = displayEmail;
      if (slipTextRef.current) slipTextRef.current.textContent = displayEmail;
    }
  }, [label, displayEmail]);

  const rollText = (node: HTMLSpanElement | null, nextText: string) => {
    if (!node || !node.parentNode) return;
    const parent = node.parentNode as HTMLElement;
    parent.querySelectorAll('.em-txt__next').forEach((el) => {
      gsap.killTweensOf(el);
      el.remove();
    });

    const ghost = document.createElement('span');
    ghost.className = 'em-txt__next';
    ghost.textContent = nextText;
    parent.appendChild(ghost);

    const finish = () => {
      node.textContent = ghost.textContent;
      gsap.set(node, {yPercent: 0, autoAlpha: 1});
      ghost.remove();
    };

    if (reducedRef.current) {
      gsap.fromTo(ghost, {autoAlpha: 0}, {autoAlpha: 1, duration: 0.2});
      gsap.to(node, {autoAlpha: 0, duration: 0.16, onComplete: finish});
      return;
    }

    gsap.fromTo(
      ghost,
      {yPercent: 112, autoAlpha: 0},
      {yPercent: 0, autoAlpha: 1, duration: 0.44, delay: 0.1, ease: 'back.out(1.4)', onComplete: finish},
    );
    gsap.to(node, {yPercent: -112, autoAlpha: 0, duration: 0.19, ease: 'power3.in'});
  };

  const setHoverState = (hovered: boolean) => {
    if (disabled) return;
    if (lightRef.current) {
      gsap.to(lightRef.current, {opacity: hovered ? 1 : 0, duration: 0.28, overwrite: 'auto'});
    }
    if (reducedRef.current) return;
    if (pillRef.current) {
      gsap.to(pillRef.current, {
        y: hovered ? -1 : 0,
        duration: 0.32,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    }
    if (phaseRef.current === 'rest') {
      if (flapDownRef.current) {
        gsap.to(flapDownRef.current, {
          scaleY: hovered ? 0.8 : 1,
          duration: 0.34,
          ease: 'back.out(2)',
          overwrite: 'auto',
        });
      }
      if (planeRef.current) {
        gsap.to(planeRef.current, {
          x: hovered ? 1.5 : 0,
          y: hovered ? -1.5 : 0,
          duration: 0.34,
          ease: 'back.out(2.2)',
          overwrite: 'auto',
        });
      }
    }
  };

  const resetToRest = () => {
    if (phaseRef.current !== 'done') return;
    const pill = pillRef.current;
    const strokes = pill
      ? Array.from(pill.querySelectorAll('.em-env__body, .em-env__flap, .em-env__seam'))
      : [];
    const baseStroke = pill
      ? getComputedStyle(pill).getPropertyValue('--em-env').trim() || '#eae6dd'
      : '#eae6dd';
    const reduced = reducedRef.current;
    const restLabel = labelPropRef.current;
    const restEmail = emailPropRef.current.trim() || 'Destinataire non renseigné';

    const tl = gsap.timeline({
      onComplete: () => {
        phaseRef.current = 'rest';
        setIsActive(false);
        if (labelRef.current) labelRef.current.textContent = labelPropRef.current;
        const latestEmail = emailPropRef.current.trim() || 'Destinataire non renseigné';
        if (addrRef.current) addrRef.current.textContent = latestEmail;
        if (slipTextRef.current) slipTextRef.current.textContent = latestEmail;
        if (liveRef.current) liveRef.current.textContent = '';
      },
    });
    tlRef.current = tl;

    tl.add(() => {
      rollText(labelRef.current, restLabel);
      rollText(addrRef.current, restEmail);
    }, 0);

    if (sealRef.current) {
      tl.to(
        sealRef.current,
        {autoAlpha: 0, scale: reduced ? 1 : 0.45, duration: 0.24, ease: 'power2.in'},
        0,
      );
    }
    if (strokes.length > 0) {
      tl.to(
        strokes,
        {
          stroke: baseStroke,
          duration: 0.28,
          onComplete: () => {
            gsap.set(strokes, {clearProps: 'stroke'});
          },
        },
        0,
      );
    }
    if (tickRef.current) {
      tl.to(
        tickRef.current,
        {strokeDashoffset: tickLenRef.current, duration: reduced ? 0.01 : 0.24, ease: 'power2.in'},
        0,
      );
    }
    if (planeRef.current) {
      tl.fromTo(
        planeRef.current,
        reduced
          ? {autoAlpha: 0, x: 0, y: 0, scale: 1}
          : {autoAlpha: 0, x: -6, y: 6, scale: 0.6},
        {
          autoAlpha: 1,
          x: 0,
          y: 0,
          scale: 1,
          duration: reduced ? 0.22 : 0.38,
          ease: reduced ? 'none' : 'back.out(2)',
        },
        0.2,
      );
    }
  };

  const handleClick = () => {
    if (disabled || phaseRef.current !== 'rest') return;
    const pill = pillRef.current;
    const addr = addrRef.current;
    const addrWin = addrWinRef.current;
    const disc = discRef.current;
    const sel = selRef.current;
    const slip = slipRef.current;
    const slipText = slipTextRef.current;
    const flapUp = flapUpRef.current;
    const flapDown = flapDownRef.current;
    const seal = sealRef.current;
    const sweep = sweepRef.current;
    const plane = planeRef.current;
    const tick = tickRef.current;

    if (!pill || !addr || !disc || !sel || !slip || !slipText || !flapUp || !flapDown || !seal) {
      onSendRef.current();
      return;
    }

    phaseRef.current = 'sending';
    setIsActive(true);
    tlRef.current?.kill();
    holdCallRef.current?.kill();
    sendCallRef.current?.kill();

    const reduced = reducedRef.current;
    const pillRect = pill.getBoundingClientRect();
    const rel = (el: Element) => {
      const r = el.getBoundingClientRect();
      return {x: r.left - pillRect.left, y: r.top - pillRect.top, w: r.width, h: r.height};
    };

    const addrRel = rel(addr);
    const addrWinW = addrWin ? addrWin.getBoundingClientRect().width : addrRel.w;
    const discRel = rel(disc);
    const selWidth = Math.min(addrRel.w + 6, addrWinW + 4);
    const envs = [envBackRef.current, envFrontRef.current].filter(Boolean);
    const strokes = Array.from(pill.querySelectorAll('.em-env__body, .em-env__flap, .em-env__seam'));
    const accentSoft =
      getComputedStyle(pill).getPropertyValue('--em-accent-soft').trim() || '#b8f5db';

    let fired = false;
    const delaySec = reduced ? Math.min(0.22, triggerDelayMs / 1000) : Math.max(0.2, triggerDelayMs / 1000);
    sendCallRef.current = gsap.delayedCall(delaySec, () => {
      if (!fired) {
        fired = true;
        onSendRef.current();
      }
    });

    gsap.set(sel, {width: selWidth, scaleX: 0, autoAlpha: 1});

    const tl = gsap.timeline({
      onComplete: () => {
        phaseRef.current = 'done';
        holdCallRef.current = gsap.delayedCall(HOLD_SECONDS, resetToRest);
      },
    });
    tlRef.current = tl;

    if (reduced) {
      tl.to(sel, {scaleX: 1, duration: 0.01})
        .to(sel, {autoAlpha: 0, duration: 0.3}, 0.18)
        .to(flapDown, {scaleY: 1, autoAlpha: 1, duration: 0.01}, 0)
        .to(seal, {autoAlpha: 1, scale: 1, duration: 0.25}, 0.08);
      if (plane) tl.to(plane, {autoAlpha: 0, duration: 0.16}, 0.08);
      if (tick) tl.to(tick, {strokeDashoffset: 0, duration: 0.01}, 0.08);
      tl.add(() => {
        rollText(labelRef.current, doneLabel);
        rollText(addrRef.current, doneHint);
        if (liveRef.current) liveRef.current.textContent = `${doneLabel} (${displayEmail})`;
      }, 0.08);
      return;
    }

    slipText.textContent = displayEmail;
    gsap.set(slip, {x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, clearProps: 'paddingRight'});
    gsap.set(slipText, {clearProps: 'maxWidth,marginLeft,opacity,visibility'});

    const slipBox = slip.getBoundingClientRect();
    const slipRel = rel(slip);
    const slipTextRel = rel(slipText);
    const startX = addrRel.x - (slipTextRel.x - slipRel.x);
    const startY = addrRel.y + addrRel.h / 2 - slipBox.height / 2;

    gsap.set(slip, {
      x: startX,
      y: startY,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      autoAlpha: 0,
      transformOrigin: '50% 50%',
    });

    const liftY = -slipBox.height - 9;
    const collapsedW = Math.max(22, slipBox.width - slipTextRel.w - 9);
    const targetX = discRel.x + discRel.w / 2 - collapsedW / 2;
    const dropY = discRel.y + discRel.h * 0.58 - slipBox.height / 2;

    tl.to(sel, {scaleX: 1, duration: 0.24, ease: 'power2.out'}, 0)
      .to(pill, {scale: 0.975, duration: 0.09, ease: 'power2.out'}, 0)
      .to(pill, {scale: 1, duration: 0.48, ease: 'elastic.out(1, 0.45)'}, 0.09)
      .fromTo(slip, {autoAlpha: 0, scaleX: 0.94, scaleY: 0.94}, {autoAlpha: 1, duration: 0.14}, 0.2)
      .to(slip, {y: liftY, rotation: -3, scaleX: 1.04, scaleY: 1.04, duration: 0.48, ease: 'back.out(1.5)'}, 0.2)
      .to(sel, {autoAlpha: 0, duration: 0.36}, 0.48)
      .to(flapDown, {scaleY: 0, duration: 0.16, ease: 'power2.in'}, 0.42)
      .to(flapUp, {scaleY: 1, duration: 0.28, ease: 'back.out(2.2)'}, 0.58)
      .to(envs, {y: -1, duration: 0.28, ease: 'power2.out'}, 0.5)
      .to(slipText, {maxWidth: 0, marginLeft: 0, autoAlpha: 0, duration: 0.4, ease: 'power3.inOut'}, 0.7)
      .to(slip, {paddingRight: 4, duration: 0.4, ease: 'power3.inOut'}, 0.7)
      .to(slip, {x: targetX, y: discRel.y - slipBox.height * 1.15, rotation: 6, scaleX: 1, scaleY: 1, duration: 0.52, ease: 'power2.inOut'}, 0.78)
      .to(slip, {y: dropY, scaleX: 0.62, scaleY: 0.62, rotation: 0, duration: 0.24, ease: 'power2.in'}, 1.26)
      .set(slip, {autoAlpha: 0}, 1.52)
      .to(envs, {y: 1.5, duration: 0.1, ease: 'power2.out'}, 1.48)
      .to(envs, {y: 0, duration: 0.56, ease: 'elastic.out(1, 0.4)'}, 1.58)
      .to(flapUp, {scaleY: 0, duration: 0.15, ease: 'power2.in'}, 1.48)
      .to(flapDown, {scaleY: 1, duration: 0.28, ease: 'back.out(2.4)'}, 1.62)
      .to(strokes, {stroke: accentSoft, duration: 0.28}, 1.62)
      .fromTo(
        seal,
        {autoAlpha: 0, scale: 1.85, rotation: -20},
        {autoAlpha: 1, scale: 1, rotation: 0, duration: 0.4, ease: 'back.out(2.6)'},
        1.78,
      );

    if (plane) {
      tl.to(
        plane,
        {x: 9, y: -9, scale: 0.5, autoAlpha: 0, duration: 0.26, ease: 'power2.in'},
        1.64,
      );
    }
    if (tick) {
      tl.to(tick, {strokeDashoffset: 0, duration: 0.34, ease: 'power2.out'}, 1.88);
    }

    tl.add(() => {
      rollText(labelRef.current, doneLabel);
      rollText(addrRef.current, doneHint);
      if (liveRef.current) liveRef.current.textContent = `${doneLabel} (${displayEmail})`;
    }, 1.76);

    if (sweep) {
      tl.fromTo(
        sweep,
        {left: '-45%', autoAlpha: 1},
        {left: '112%', duration: 0.76, ease: 'power2.inOut'},
        1.8,
      ).to(sweep, {autoAlpha: 0, duration: 0.18}, 2.42);
    }

    tl.to(pill, {scale: 1.018, duration: 0.13, ease: 'power2.out'}, 1.8).to(
      pill,
      {scale: 1, duration: 0.56, ease: 'elastic.out(1, 0.4)'},
      1.93,
    );
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || !pillRef.current || !lightRef.current) return;
    if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover)').matches) return;
    const r = pillRef.current.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    lightRef.current.style.setProperty('--lx', `${((e.clientX - r.left) / r.width) * 71.4 + 14.3}%`);
    lightRef.current.style.setProperty('--ly', `${((e.clientY - r.top) / r.height) * 71.4 + 14.3}%`);
  };

  return (
    <div
      ref={pillRef}
      onPointerMove={handlePointerMove}
      onPointerEnter={() => setHoverState(true)}
      onPointerLeave={() => setHoverState(false)}
      className={`em-pill ${size === 'sm' ? 'em-pill--sm' : ''} ${
        tone === 'amber' ? 'em-pill--amber' : ''
      } ${isActive ? 'em-pill--active' : ''} ${disabled ? 'em-pill--disabled' : ''} ${className}`}
    >
      <span className="em-skin" aria-hidden="true">
        <span ref={lightRef} className="em-skin__light" />
        <span ref={sweepRef} className="em-skin__sweep" />
      </span>

      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || `${label} à ${displayEmail}`}
        onPointerDown={() => {
          if (!reducedRef.current && phaseRef.current === 'rest' && pillRef.current) {
            gsap.to(pillRef.current, {scale: 0.97, duration: 0.1, overwrite: 'auto'});
          }
        }}
        onPointerCancel={() => {
          if (pillRef.current && phaseRef.current === 'rest') {
            gsap.to(pillRef.current, {scale: 1, duration: 0.25});
          }
        }}
        onClick={handleClick}
        className="em-btn"
      >
        <span className="em-well" aria-hidden="true">
          <span ref={discRef} className="em-well__disc" />
          <svg ref={envBackRef} className="em-env em-env--back" viewBox="0 0 28 28">
            <path
              className="em-env__body"
              d="M5 10.2h18v10.6a1.8 1.8 0 0 1-1.8 1.8H6.8A1.8 1.8 0 0 1 5 20.8Z"
            />
            <path
              ref={flapUpRef}
              className="em-env__flap em-env__flap--up"
              d="M5.4 10.2 14 3.8l8.6 6.4Z"
            />
          </svg>
          <svg ref={envFrontRef} className="em-env em-env--front" viewBox="0 0 28 28">
            <path
              className="em-env__pocket"
              d="M5 13.2 14 19.2l9-6v7.6a1.8 1.8 0 0 1-1.8 1.8H6.8A1.8 1.8 0 0 1 5 20.8Z"
            />
            <path className="em-env__seam" d="M5.7 22 11.8 17.4M22.3 22 16.2 17.4" />
            <path
              ref={flapDownRef}
              className="em-env__flap em-env__flap--down"
              d="M5.4 10.2 14 16.6l8.6-6.4Z"
            />
          </svg>
          <svg ref={sealRef} className="em-seal" viewBox="0 0 28 28">
            <rect x="10.6" y="13" width="6.8" height="6.8" rx="2.2" transform="rotate(45 14 16.4)" />
            <path d="M12.3 16.5 13.5 17.7 15.8 15.2" />
          </svg>
        </span>

        <span className="em-txt">
          <span className="em-txt__win">
            <span className="em-txt__sizer" aria-hidden="true">
              {longestPrimary}
            </span>
            <span ref={labelRef} className="em-txt__now">
              {label}
            </span>
          </span>
          <span ref={addrWinRef} className="em-txt__win em-txt__win--sub">
            <span className="em-txt__sizer" aria-hidden="true">
              {longestSecondary}
            </span>
            <span ref={selRef} className="em-txt__sel" aria-hidden="true" />
            <span ref={addrRef} className="em-txt__now">
              {displayEmail}
            </span>
          </span>
        </span>

        <span className="em-sendicon" aria-hidden="true">
          <svg viewBox="0 0 20 20">
            <g ref={planeRef} className="em-sendicon__plane">
              <path d="M17.2 2.8 8.6 11.4" />
              <path d="M17.2 2.8 11.9 17.2 8.6 11.4 2.8 8.1Z" />
            </g>
            <path ref={tickRef} className="em-sendicon__tick" d="M4.6 10.4 8.2 13.8 15.4 6.6" />
          </svg>
        </span>
      </button>

      <span ref={slipRef} className="em-slip" aria-hidden="true">
        <span className="em-slip__mark">@</span>
        <span ref={slipTextRef} className="em-slip__text">
          {displayEmail}
        </span>
      </span>

      <span ref={liveRef} className="sr-only" aria-live="polite" />
    </div>
  );
}
