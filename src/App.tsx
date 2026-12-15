import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flySpriteToCart } from './flyToCart';
import { PackStage, PackState } from './packScene';
import {
  BIT_BOXES,
  ENTRANCE_EASE,
  GLIDE_EASE,
  HERO_BITS,
  HS,
  INTRO_VIDEO_URL,
  PAW_PATH,
  RECIPES,
  clamp,
  easeInOutSine,
  hexWithAlpha,
  lerp,
  modRecipe,
  spriteStyle,
} from './woofleData';

const ARC_SLOTS = [
  { dx: 0, dy: 0, h: 430, rz: 0, ry: 0 },
  { dx: 245, dy: 24, h: 330, rz: 4, ry: 16 },
  { dx: 452, dy: 44, h: 312, rz: 8, ry: 26 },
  { dx: 660, dy: 80, h: 296, rz: 12, ry: 34 },
  { dx: 860, dy: 118, h: 280, rz: 15, ry: 40 },
];

const INSIDE_STEPS = [
  {
    num: '01',
    head: 'REAL FOOD,\nFIRST',
    cap: "Fish, fruit, veg.\nNothing you can't say.",
    angle: 0,
  },
  {
    num: '02',
    head: 'BAKED SLOW,\nWAGGED FAST',
    cap: 'Real food.\nNo fillers.',
    angle: 180,
  },
  {
    num: '03',
    head: 'PACKED\nSAME DAY',
    cap: 'Baked at dawn.\nSealed by noon.',
    angle: 360,
  },
  {
    num: '04',
    head: '',
    cap: 'Grain free.\nVet approved recipes.',
    angle: 720,
  },
];

function lerpState(a: PackState, b: PackState, t: number): PackState {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    h: lerp(a.h, b.h, t),
    rz: lerp(a.rz, b.rz, t),
    ry: lerp(a.ry, b.ry, t),
    rx: lerp(a.rx, b.rx, t),
    z: lerp(a.z, b.z, t),
    op: lerp(a.op, b.op, t),
    sx: lerp(a.sx, b.sx, t),
    sy: lerp(a.sy, b.sy, t),
    shadow: lerp(a.shadow, b.shadow, t),
  };
}

function evalArcSlot(
  k: number,
  cx: number,
  cy: number,
  u: number,
  xSpread: number,
  now: number,
  j: number,
  reducedMotion: boolean,
): PackState {
  const ak = Math.min(4, Math.abs(k));
  const i0 = Math.floor(ak);
  const i1 = Math.min(4, i0 + 1);
  const f = ak - i0;
  const s0 = ARC_SLOTS[i0];
  const s1 = ARC_SLOTS[i1];
  const sign = k === 0 ? 0 : k > 0 ? 1 : -1;

  const dx = lerp(s0.dx, s1.dx, f) * sign * u * xSpread;
  const dy = lerp(s0.dy, s1.dy, f) * u;
  const slotH = lerp(s0.h, s1.h, f);
  let rz = lerp(s0.rz, s1.rz, f) * sign;
  const ry = lerp(s0.ry, s1.ry, f) * sign;

  let y = cy + dy;
  if (!reducedMotion) {
    const b = Math.sin((now / 4600) * Math.PI * 2 + 1.37 * j);
    y -= (0.5 * b + 0.5) * 9 * u;
    rz += 0.4 * b;
  }

  const absK = Math.abs(k);
  const op = absK <= 3.3 ? 1 : clamp(1 - (absK - 3.3) / 0.6, 0, 1);

  return {
    x: cx + dx,
    y,
    h: slotH * u * HS,
    rz,
    ry,
    rx: 0,
    z: -absK * 34 * u,
    op,
    sx: 1,
    sy: 1,
    shadow: 1,
  };
}

function buildSeededStormPieces() {
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  return Array.from({ length: 20 }, (_, i) => ({
    i,
    angle: rand() * Math.PI * 2,
    phase: i / 20 + rand() * 0.03,
    spin: (rand() > 0.5 ? 1 : -1) * (240 + rand() * 120),
    sizeFactor: 0.7 + rand() * 0.7,
    useActiveBit: rand() < 0.7,
    fallbackOffset: 1 + Math.floor(rand() * 4),
  }));
}

let measureCtx: CanvasRenderingContext2D | null = null;
function measureArchivoWidth(text: string): number {
  if (!measureCtx) {
    const c = document.createElement('canvas');
    measureCtx = c.getContext('2d');
  }
  if (!measureCtx) return text.length * 60;
  measureCtx.font = '400 100px "Archivo Black", sans-serif';
  return measureCtx.measureText(text).width;
}

export default function App() {
  const [activeRecipe, setActiveRecipe] = useState(1);
  const [autoplay, setAutoplay] = useState(() =>
    typeof window !== 'undefined'
      ? !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : true,
  );
  const [activeNav, setActiveNav] = useState<'flavors' | 'inside' | 'shop' | 'range'>('flavors');
  const [navTheme, setNavTheme] = useState<'default' | 'light' | 'dark'>('default');
  const [activeStep, setActiveStep] = useState(0);
  const [cartCount, setCartCount] = useState(0);
  const [slots, setSlots] = useState<Array<number | null>>([null, null, null]);
  const [buyFeedback, setBuyFeedback] = useState(false);
  const [glowColor, setGlowColor] = useState(RECIPES[3].color);
  const [glowPulseKey, setGlowPulseKey] = useState(0);
  const [shopRevealed, setShopRevealed] = useState(false);
  const [rangeRevealed, setRangeRevealed] = useState(false);
  const [introMode, setIntroMode] = useState<'video' | 'logo' | 'fading' | 'hidden'>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'hidden'
      : 'video',
  );
  const [heroEntered, setHeroEntered] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  // DOM refs
  const introRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const navPillRef = useRef<HTMLDivElement>(null);
  const navHlRef = useRef<HTMLDivElement>(null);
  const navLinkRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const basketRef = useRef<HTMLButtonElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);

  const flavorsRef = useRef<HTMLElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);
  const ringsRef = useRef<HTMLDivElement>(null);
  const arcRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const countRef = useRef<HTMLDivElement>(null);
  const bitRefs = useRef<Array<HTMLDivElement | null>>([]);

  const insideRef = useRef<HTMLElement>(null);
  const inDarkRef = useRef<HTMLDivElement>(null);
  const inBackFrameRef = useRef<HTMLDivElement>(null);
  const inNumRef = useRef<HTMLDivElement>(null);
  const inBarRef = useRef<HTMLDivElement>(null);
  const inFrontRef = useRef<HTMLDivElement>(null);
  const inFrontFrameRef = useRef<HTMLDivElement>(null);
  const inHeadRef = useRef<HTMLHeadingElement>(null);
  const inCapRef = useRef<HTMLParagraphElement>(null);
  const stormPieceRefs = useRef<Array<HTMLDivElement | null>>([]);

  const shopRef = useRef<HTMLElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const cardPkRefs = useRef<Array<HTMLDivElement | null>>([]);
  const rangeRef = useRef<HTMLElement>(null);
  const slotSprRefs = useRef<Array<HTMLDivElement | null>>([]);

  const stormSeeds = useMemo(() => buildSeededStormPieces(), []);

  // Mutable animation state
  const stateRef = useRef({
    reducedMotion:
      typeof window !== 'undefined'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false,
    pos: -2.6,
    target: 1,
    activeRecipe: 1,
    autoplay:
      typeof window !== 'undefined'
        ? !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : true,
    heroEntered: false,
    introDone: false,
    logoShown: false,
    lastInteraction: performance.now(),
    heroVisibleRatio: 1,

    // Slide tween
    sliding: false,
    slideStartPos: 1,
    slideTargetPos: 1,
    slideStartTime: 0,
    slideDuration: 650,
    slideDir: 1,
    twelveTriggered: true,
    pendingRecipe: 1,
    slideEasing: GLIDE_EASE,

    // Color reveal
    revealing: false,
    revealStartTime: 0,
    revealColor: RECIPES[1].color,

    // Drag
    pointerDown: false,
    dragging: false,
    pointerId: -1,
    startX: 0,
    pos0: 1,
    prevPos: 1,
    lastMoveTime: 0,
    vel: 0,

    // Section 2 flip & step
    step: 0,
    flipAngle: 0,
    flipStartAngle: 0,
    flipTargetAngle: 0,
    flipStartTime: 0,
    flipDuration: 0,
    flipping: false,
    stepTextSwapped: true,

    // Card tilt & live poke squash
    tiltX: 0,
    tiltY: 0,
    pokeSx: 1,
    pokeSy: 1,
    pokeStartTime: -1,
    phoneStripCentered: false,

    // Smooth wheel scroll
    smoothActive: false,
    scrollTarget: 0,
    scrollCur: 0,

    // Builder auto-fill
    builderTouched: false,
    builderAutoTriggered: false,
  });

  const stageRef = useRef<PackStage | null>(null);
  const revealTimersRef = useRef<number[]>([]);

  // Update title font size to fit viewport/frame cleanly
  const updateTitleSize = useCallback((recipeIdx: number) => {
    const el = titleRef.current;
    const flav = flavorsRef.current;
    if (!el || !flav) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const name = RECIPES[recipeIdx].name.toUpperCase();

    if (vw < 820) {
      const words = name.split(' ');
      let maxW = 1;
      for (const w of words) {
        maxW = Math.max(maxW, measureArchivoWidth(w));
      }
      const isLandscape = vh < vw;
      const baseClamp = isLandscape ? 36 : clamp(vw * 0.125, 40, 64);
      const size = Math.min(baseClamp, ((vw - 36) * 100) / maxW);
      el.style.fontSize = `${size.toFixed(2)}px`;
      const h = el.getBoundingClientRect().height;
      if (h > 0) flav.style.setProperty('--title-h', `${h}px`);
    } else {
      const u = Math.min(vw / 1440, vh / 900);
      const w = Math.max(1, measureArchivoWidth(name));
      const size = Math.min(96 * u, (760 * u * 100) / w);
      el.style.fontSize = `${size.toFixed(2)}px`;
    }
  }, []);

  // Build title HTML structure with optional letter-rise animation
  const setHeroTitle = useCallback(
    (recipeIdx: number, dir: number, instant: boolean) => {
      const container = titleRef.current;
      if (!container) return;
      updateTitleSize(recipeIdx);
      const name = RECIPES[recipeIdx].name.toUpperCase();

      const buildLayer = (isOutgoing = false) => {
        const layer = document.createElement('span');
        layer.className = `title-layer${isOutgoing ? ' outgoing' : ''}`;
        let charIdx = 0;
        const words = name.split(' ');
        words.forEach((word, wIdx) => {
          const wordSpan = document.createElement('span');
          wordSpan.className = 'title-word';
          for (const ch of word) {
            const clip = document.createElement('span');
            clip.className = 'title-char-clip';
            const chSpan = document.createElement('span');
            chSpan.className = 'title-char';
            chSpan.textContent = ch;
            chSpan.dataset.idx = String(charIdx++);
            clip.appendChild(chSpan);
            wordSpan.appendChild(clip);
          }
          layer.appendChild(wordSpan);
          if (wIdx < words.length - 1) {
            layer.appendChild(document.createTextNode(' '));
          }
        });
        return layer;
      };

      if (instant) {
        container.innerHTML = '';
        container.appendChild(buildLayer(false));
        updateTitleSize(recipeIdx);
        return;
      }

      // Mark current active layer outgoing
      const prevLayers = Array.from(container.querySelectorAll('.title-layer'));
      prevLayers.forEach((prev) => {
        if (prev.classList.contains('outgoing')) {
          prev.remove();
          return;
        }
        prev.classList.add('outgoing');
        const chars = Array.from(prev.querySelectorAll<HTMLElement>('.title-char'));
        chars.forEach((ch, idx) => {
          ch.getAnimations().forEach((a) => a.cancel());
          const anim = ch.animate(
            [
              { transform: 'translateY(0%)', opacity: 1 },
              { transform: `translateY(${dir * -110}%)`, opacity: 0 },
            ],
            {
              duration: 300,
              delay: idx * 11,
              easing: 'cubic-bezier(0.45, 0, 0.75, 0.3)',
              fill: 'both',
            },
          );
          if (idx === chars.length - 1) {
            anim.onfinish = () => prev.remove();
          }
        });
        if (chars.length === 0) prev.remove();
      });

      const nextLayer = buildLayer(false);
      container.appendChild(nextLayer);
      updateTitleSize(recipeIdx);

      const newChars = Array.from(nextLayer.querySelectorAll<HTMLElement>('.title-char'));
      newChars.forEach((ch, idx) => {
        ch.animate(
          [
            { transform: `translateY(${dir * 110}%)`, opacity: 0 },
            { transform: 'translateY(0%)', opacity: 1 },
          ],
          {
            duration: 620,
            delay: 120 + idx * 22,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'both',
          },
        );
      });
    },
    [updateTitleSize],
  );

  // Soft crossfade helper (counter & section 2 text)
  const softCrossfade = useCallback(
    (
      el: HTMLElement | null,
      renderContent: (target: HTMLElement) => void,
      outDur: number,
      swapDelay: number,
      inDur: number,
    ) => {
      if (!el) return;
      if (stateRef.current.reducedMotion) {
        renderContent(el);
        return;
      }
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(
        [
          { translate: '0 0px', opacity: 1 },
          { translate: '0 -10px', opacity: 0 },
        ],
        {
          duration: outDur,
          easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
          fill: 'forwards',
        },
      );
      window.setTimeout(() => {
        renderContent(el);
        el.animate(
          [
            { translate: '0 14px', opacity: 0 },
            { translate: '0 0px', opacity: 1 },
          ],
          {
            duration: inDur,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          },
        );
      }, swapDelay);
    },
    [],
  );

  const renderStepHead = useCallback((el: HTMLElement, stepIdx: number, recipeIdx: number) => {
    if (stepIdx < 3) {
      const lines = INSIDE_STEPS[stepIdx].head.split('\n');
      el.innerHTML = lines.map((l) => `<span>${l}</span>`).join('<br />');
    } else {
      const words = RECIPES[recipeIdx].name.toUpperCase().split(' ');
      el.innerHTML = words
        .map((w) => (w.length > 9 ? `<span class="long-word">${w}</span>` : `<span>${w}</span>`))
        .join('<br />');
    }
  }, []);

  const finishColorReveal = useCallback(() => {
    const st = stateRef.current;
    if (!st.revealing) return;
    st.revealing = false;
    document.documentElement.style.setProperty('--flav', st.revealColor);
    document.documentElement.style.setProperty('--rv', 'transparent');
    const rev = revealRef.current;
    if (rev) {
      rev.classList.remove('active');
      rev.style.maskImage = '';
      rev.style.webkitMaskImage = '';
    }
  }, []);

  const triggerRecipeSwap = useCallback(
    (newRecipe: number, dir: number, instant = false) => {
      const st = stateRef.current;
      const color = RECIPES[newRecipe].color;
      const changed = st.activeRecipe !== newRecipe;
      st.activeRecipe = newRecipe;
      setActiveRecipe(newRecipe);

      if (instant || st.reducedMotion) {
        finishColorReveal();
        document.documentElement.style.setProperty('--flav', color);
        setHeroTitle(newRecipe, dir, true);
        if (countRef.current) countRef.current.textContent = `0${newRecipe + 1}`;
      } else {
        finishColorReveal();
        st.revealing = true;
        st.revealStartTime = performance.now();
        st.revealColor = color;
        document.documentElement.style.setProperty('--rv', color);
        if (revealRef.current) revealRef.current.classList.add('active');

        if (changed) {
          setHeroTitle(newRecipe, dir, false);
          softCrossfade(
            countRef.current,
            (el) => {
              el.textContent = `0${newRecipe + 1}`;
            },
            220,
            60,
            380,
          );
        }
      }

      if (changed && st.step === 3) {
        softCrossfade(
          inHeadRef.current,
          (el) => renderStepHead(el, 3, newRecipe),
          240,
          40,
          460,
        );
      }
    },
    [finishColorReveal, renderStepHead, setHeroTitle, softCrossfade],
  );

  const goTo = useCallback(
    (newTarget: number, customDuration?: number) => {
      const st = stateRef.current;
      st.lastInteraction = performance.now();
      finishColorReveal();

      const oldTarget = st.target;
      const dir = newTarget >= oldTarget ? 1 : -1;
      const newRecipe = modRecipe(newTarget);
      st.target = newTarget;
      st.pendingRecipe = newRecipe;
      st.slideDir = dir;

      if (st.reducedMotion) {
        st.sliding = false;
        st.pos = newTarget;
        st.twelveTriggered = true;
        triggerRecipeSwap(newRecipe, dir, true);
        return;
      }

      const slotsDist = Math.abs(newTarget - st.pos);
      const dur = customDuration ?? 650 + Math.max(0, slotsDist - 1) * 160;
      st.sliding = true;
      st.slideStartPos = st.pos;
      st.slideTargetPos = newTarget;
      st.slideStartTime = performance.now();
      st.slideDuration = dur;
      st.slideEasing = GLIDE_EASE;
      st.twelveTriggered = false;
    },
    [finishColorReveal, triggerRecipeSwap],
  );

  const enterHero = useCallback(
    (instant = false) => {
      const st = stateRef.current;
      if (st.introDone) return;
      st.introDone = true;
      st.heroEntered = true;
      st.lastInteraction = performance.now();

      document.body.classList.remove('locked');
      setHeroEntered(true);

      if (instant || st.reducedMotion) {
        setIntroMode('hidden');
        st.pos = 1;
        st.target = 1;
        st.sliding = false;
        setHeroTitle(1, 1, true);
        if (countRef.current) countRef.current.textContent = '02';
        return;
      }

      setIntroMode('fading');
      window.setTimeout(() => setIntroMode('hidden'), 460);

      // Entrance pack sweep from -2.6 to 1 over 1700ms
      st.pos = -2.6;
      st.target = 1;
      st.sliding = true;
      st.slideStartPos = -2.6;
      st.slideTargetPos = 1;
      st.slideStartTime = performance.now();
      st.slideDuration = 1700;
      st.slideEasing = ENTRANCE_EASE;
      st.twelveTriggered = true;
      st.pendingRecipe = 1;

      setHeroTitle(1, 1, true);
      if (countRef.current) countRef.current.textContent = '02';

      // Fade and float the 5 hero bits
      bitRefs.current.forEach((bitEl, i) => {
        if (!bitEl) return;
        bitEl.animate([{ opacity: 0 }, { opacity: 0.6 }], {
          duration: 900,
          delay: 300 + 90 * i,
          easing: 'ease-out',
          fill: 'forwards',
        });
        const dx = (i % 2 === 0 ? 1 : -1) * (12 + (i % 3));
        const dy = -(22 + 3 * i);
        const rot = (i % 2 === 0 ? 1 : -1) * (10 + (i % 3));
        bitEl.animate(
          [
            { transform: 'translate(0px, 0px) rotate(0deg)' },
            { transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg)` },
          ],
          {
            duration: 7000 + 900 * i,
            easing: 'ease-in-out',
            iterations: Infinity,
            direction: 'alternate',
            composite: 'add',
          },
        );
      });
    },
    [setHeroTitle],
  );

  // Intro orchestration (§7)
  useEffect(() => {
    const st = stateRef.current;
    if (st.reducedMotion) {
      document.body.classList.remove('locked');
      enterHero(true);
      return;
    }

    let videoStarted = false;
    let stampTimer = 0;
    let enterTimer = 0;

    const triggerLogoStamp = () => {
      if (st.logoShown || st.introDone) return;
      st.logoShown = true;
      const vid = videoRef.current;
      if (vid) {
        try {
          vid.pause();
        } catch {
          // ignore
        }
      }
      setIntroMode('logo');
      enterTimer = window.setTimeout(() => enterHero(false), 1030);
    };

    const failsafeTimer = window.setTimeout(() => {
      if (!st.introDone) enterHero(false);
    }, 9000);

    const noStartTimer = window.setTimeout(() => {
      if (!videoStarted && !st.logoShown && !st.introDone) {
        triggerLogoStamp();
      }
    }, 3500);

    const vid = videoRef.current;
    const startPlayback = () => {
      if (!vid || videoStarted || st.logoShown || st.introDone) return;
      videoStarted = true;
      try {
        vid.currentTime = 0.55;
      } catch {
        // ignore seek error if metadata restricted
      }
      const p = vid.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => triggerLogoStamp());
      }
    };

    const onTimeUpdate = () => {
      if (vid && vid.currentTime >= 4.6) {
        triggerLogoStamp();
      }
    };

    if (vid) {
      vid.addEventListener('timeupdate', onTimeUpdate);
      vid.addEventListener('ended', triggerLogoStamp);
      vid.addEventListener('error', triggerLogoStamp);
      if (vid.readyState >= 3) {
        startPlayback();
      } else {
        vid.addEventListener('canplay', startPlayback, { once: true });
      }
    }

    return () => {
      window.clearTimeout(failsafeTimer);
      window.clearTimeout(noStartTimer);
      window.clearTimeout(stampTimer);
      window.clearTimeout(enterTimer);
      if (vid) {
        vid.removeEventListener('timeupdate', onTimeUpdate);
        vid.removeEventListener('ended', triggerLogoStamp);
        vid.removeEventListener('error', triggerLogoStamp);
        vid.removeEventListener('canplay', startPlayback);
      }
    };
  }, [enterHero]);

  // Nav pill highlight sync
  const updateNavHighlight = useCallback(() => {
    const hl = navHlRef.current;
    const pill = navPillRef.current;
    const activeBtn = navLinkRefs.current[activeNav];
    if (!hl || !pill || !activeBtn) return;
    hl.style.left = `${activeBtn.offsetLeft}px`;
    hl.style.width = `${activeBtn.offsetWidth}px`;
  }, [activeNav]);

  useEffect(() => {
    updateNavHighlight();
  }, [updateNavHighlight]);

  // Cart badge pop & basket bump helpers
  const bumpBasket = useCallback(() => {
    const el = basketRef.current;
    if (!el || stateRef.current.reducedMotion) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }, []);

  const incrementCart = useCallback((amount = 1) => {
    setCartCount((c) => c + amount);
    const badge = badgeRef.current;
    if (badge && !stateRef.current.reducedMotion) {
      badge.classList.remove('pop');
      void badge.offsetWidth;
      badge.classList.add('pop');
    }
  }, []);

  // Main WebGL stage, rAF loop, scroll, resize, keyboard
  useEffect(() => {
    const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
    if (!canvas) return;

    const stage = new PackStage();
    stageRef.current = stage;
    stage.init(canvas).then(() => {
      updateTitleSize(stateRef.current.activeRecipe);
      updateNavHighlight();
    });

    document.fonts.ready.then(() => {
      updateTitleSize(stateRef.current.activeRecipe);
      updateNavHighlight();
    });

    // Ensure initial step 01 content is populated cleanly
    if (inNumRef.current) inNumRef.current.textContent = '01';
    if (inHeadRef.current) renderStepHead(inHeadRef.current, 0, stateRef.current.activeRecipe);
    if (inCapRef.current) inCapRef.current.textContent = INSIDE_STEPS[0].cap;

    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      stage.resize(vw, vh);
      updateTitleSize(stateRef.current.activeRecipe);
      updateNavHighlight();
    };
    window.addEventListener('resize', onResize);

    // Intersection observers for Hero visibility, Shop reveal, Builder auto-fill
    const heroIo = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          stateRef.current.heroVisibleRatio = e.intersectionRatio;
        }
      },
      { threshold: [0, 0.25, 0.5, 0.6, 0.8, 1] },
    );
    if (flavorsRef.current) heroIo.observe(flavorsRef.current);

    const shopIo = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShopRevealed(true);
          shopIo.disconnect();
        }
      },
      { threshold: 0.18 },
    );
    if (shopRef.current) shopIo.observe(shopRef.current);

    const rangeIo = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRangeRevealed(true);
          const st = stateRef.current;
          if (!st.builderTouched && !st.builderAutoTriggered) {
            st.builderAutoTriggered = true;
            const base = st.activeRecipe;
            const t1 = window.setTimeout(() => {
              if (!stateRef.current.builderTouched) {
                setSlots([base, null, null]);
                setGlowColor(RECIPES[base].color);
                setGlowPulseKey((k) => k + 1);
              }
            }, 250);
            const t2 = window.setTimeout(() => {
              if (!stateRef.current.builderTouched) {
                const r2 = (base + 1) % 5;
                setSlots([base, r2, null]);
                setGlowColor(RECIPES[r2].color);
                setGlowPulseKey((k) => k + 1);
              }
            }, 410);
            const t3 = window.setTimeout(() => {
              if (!stateRef.current.builderTouched) {
                const r2 = (base + 1) % 5;
                const r3 = (base + 2) % 5;
                setSlots([base, r2, r3]);
                setGlowColor(RECIPES[r3].color);
                setGlowPulseKey((k) => k + 1);
              }
            }, 570);
            revealTimersRef.current.push(t1, t2, t3);
          }
          rangeIo.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    if (rangeRef.current) rangeIo.observe(rangeRef.current);

    // Smooth wheel scrolling (desktop fine pointer only)
    const isTouchDevice = () =>
      window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches;

    const onWheel = (e: WheelEvent) => {
      const st = stateRef.current;
      if (
        st.reducedMotion ||
        document.body.classList.contains('locked') ||
        e.ctrlKey ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ||
        isTouchDevice()
      ) {
        return;
      }
      e.preventDefault();
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 32;
      else if (e.deltaMode === 2) dy *= window.innerHeight;

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (!st.smoothActive) {
        st.scrollCur = window.scrollY;
        st.scrollTarget = window.scrollY;
      }
      st.scrollTarget = clamp(st.scrollTarget + dy, 0, maxScroll);
      st.smoothActive = true;
    };

    const stopSmooth = () => {
      stateRef.current.smoothActive = false;
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointerdown', stopSmooth, { passive: true });

    const onKeyDown = (e: KeyboardEvent) => {
      stopSmooth();
      const st = stateRef.current;
      if (document.body.classList.contains('locked')) return;
      if (st.heroVisibleRatio >= 0.5) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          goTo(st.target + 1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goTo(st.target - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // Main animation loop
    let rafId = 0;
    let lastNow = performance.now();
    let lastNavSection: 'flavors' | 'inside' | 'shop' | 'range' = 'flavors';
    let lastNavTheme: 'default' | 'light' | 'dark' = 'default';

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(64, Math.max(1, now - lastNow));
      lastNow = now;
      const st = stateRef.current;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // 1. Smooth scroll
      if (st.smoothActive) {
        st.scrollCur += (st.scrollTarget - st.scrollCur) * (1 - Math.exp(-dt / 120));
        if (Math.abs(st.scrollTarget - st.scrollCur) < 0.5) {
          window.scrollTo(0, st.scrollTarget);
          st.smoothActive = false;
        } else {
          window.scrollTo(0, st.scrollCur);
        }
      }

      // 2. Autoplay
      if (
        st.autoplay &&
        st.heroEntered &&
        !st.dragging &&
        !st.sliding &&
        !document.hidden &&
        st.heroVisibleRatio >= 0.6 &&
        now - st.lastInteraction >= 3200
      ) {
        st.lastInteraction = now;
        goTo(st.target + 1);
      }

      // 3. Slide tween
      if (st.sliding) {
        const rawT = clamp((now - st.slideStartTime) / st.slideDuration, 0, 1);
        const eased = st.slideEasing(rawT);
        st.pos = lerp(st.slideStartPos, st.slideTargetPos, eased);

        if (!st.twelveTriggered && rawT >= 0.12) {
          st.twelveTriggered = true;
          triggerRecipeSwap(st.pendingRecipe, st.slideDir, false);
        }

        if (rawT >= 1) {
          st.pos = st.slideTargetPos;
          st.sliding = false;
        }
      }

      // 4. Feathered circle colour reveal
      const heroRect = flavorsRef.current?.getBoundingClientRect();
      const heroH = heroRect ? heroRect.height : vh;
      const isPhone = vw < 820;
      const u = isPhone ? Math.min(vw / 560, heroH / 980) : Math.min(vw / 1440, vh / 900);
      const cx = vw / 2;
      const cy = isPhone ? heroH * 0.4 : heroH / 2 - 78 * u;
      const xSpread = isPhone ? 1.02 : 1;

      if (st.revealing && revealRef.current) {
        const t = clamp((now - st.revealStartTime) / 420, 0, 1);
        const R =
          1.45 *
          Math.max(
            Math.hypot(cx, cy),
            Math.hypot(vw - cx, cy),
            Math.hypot(cx, heroH - cy),
            Math.hypot(vw - cx, heroH - cy),
          );
        const r = R * GLIDE_EASE(t);
        const f = Math.max(60, 0.35 * r);
        const inner = Math.max(0, r - f);
        const mask = `radial-gradient(circle at ${cx.toFixed(1)}px ${cy.toFixed(1)}px, #000 ${inner.toFixed(1)}px, transparent ${r.toFixed(1)}px)`;
        revealRef.current.style.maskImage = mask;
        revealRef.current.style.webkitMaskImage = mask;
        if (t >= 1) {
          finishColorReveal();
        }
      }

      // 5. Nav active section & theme
      const shopRect = shopRef.current?.getBoundingClientRect();
      const rangeRect = rangeRef.current?.getBoundingClientRect();
      const insideRect = insideRef.current?.getBoundingClientRect();
      const thresh = vh * 0.35;

      let nextSec: 'flavors' | 'inside' | 'shop' | 'range' = 'flavors';
      if (insideRect && insideRect.top <= thresh) nextSec = 'inside';
      if (shopRect && shopRect.top <= thresh) nextSec = 'shop';
      if (rangeRect && rangeRect.top <= thresh) nextSec = 'range';
      if (nextSec !== lastNavSection) {
        lastNavSection = nextSec;
        setActiveNav(nextSec);
      }

      let nextTheme: 'default' | 'light' | 'dark' = 'default';
      if (rangeRect && rangeRect.top <= 48) nextTheme = 'dark';
      else if (shopRect && shopRect.top <= 48) nextTheme = 'light';
      if (nextTheme !== lastNavTheme) {
        lastNavTheme = nextTheme;
        setNavTheme(nextTheme);
      }

      // 6. Section 2 pinned front layer, frame scaling, steps, flip & storm
      let q = 0;
      let p1 = 0;
      let p3 = 0;

      if (insideRect) {
        p1 = clamp(1 - insideRect.top / vh, 0, 1);

        const inFront = inFrontRef.current;
        const inVisible = insideRect.bottom > 0 && insideRect.top < vh;
        if (inFront) {
          if (inVisible) {
            const pinY =
              insideRect.top > 0
                ? insideRect.top
                : insideRect.bottom < vh
                  ? insideRect.bottom - vh
                  : 0;
            inFront.style.visibility = 'visible';
            inFront.style.transform = `translateY(${pinY}px)`;
          } else {
            inFront.style.visibility = 'hidden';
          }
        }

        const frameScale = isPhone
          ? Math.min(vw / 390, vh / 780)
          : Math.min(vw / 1440, vh / 900);
        const frameTf = `translate(-50%, -50%) scale(${frameScale})`;
        if (inBackFrameRef.current) inBackFrameRef.current.style.transform = frameTf;
        if (inFrontFrameRef.current) inFrontFrameRef.current.style.transform = frameTf;

        const p = clamp(-insideRect.top / Math.max(1, insideRect.height - vh), 0, 1);
        const step = Math.floor(Math.min(p, 0.759) / 0.19);
        q = clamp((p - 0.76) / 0.24, 0, 1);

        if (step !== st.step) {
          st.step = step;
          setActiveStep(step);
          const targetAngle = INSIDE_STEPS[step].angle;
          if (st.reducedMotion) {
            st.flipping = false;
            st.flipAngle = targetAngle;
            st.stepTextSwapped = true;
            if (inNumRef.current) inNumRef.current.textContent = INSIDE_STEPS[step].num;
            if (inHeadRef.current) renderStepHead(inHeadRef.current, step, st.activeRecipe);
            if (inCapRef.current) inCapRef.current.textContent = INSIDE_STEPS[step].cap;
          } else {
            st.flipStartAngle = st.flipAngle;
            st.flipTargetAngle = targetAngle;
            const halfTurns = clamp(Math.abs(targetAngle - st.flipStartAngle) / 180, 0.4, 2);
            st.flipDuration = halfTurns * 720;
            st.flipStartTime = now;
            st.flipping = true;
            st.stepTextSwapped = false;
          }
        }

        if (st.flipping) {
          const ft = clamp((now - st.flipStartTime) / Math.max(1, st.flipDuration), 0, 1);
          st.flipAngle = lerp(st.flipStartAngle, st.flipTargetAngle, easeInOutSine(ft));

          const swapAt = 0.38 * Math.min(st.flipDuration, 720);
          if (!st.stepTextSwapped && now - st.flipStartTime >= swapAt) {
            st.stepTextSwapped = true;
            const curStep = st.step;
            const curRec = st.activeRecipe;
            softCrossfade(
              inNumRef.current,
              (el) => {
                el.textContent = INSIDE_STEPS[curStep].num;
              },
              240,
              40,
              460,
            );
            softCrossfade(
              inHeadRef.current,
              (el) => renderStepHead(el, curStep, curRec),
              240,
              40,
              460,
            );
            softCrossfade(
              inCapRef.current,
              (el) => {
                el.textContent = INSIDE_STEPS[curStep].cap;
              },
              240,
              40,
              460,
            );
          }

          if (ft >= 1) {
            st.flipAngle = st.flipTargetAngle;
            st.flipping = false;
          }
        }

        // Storm fade & pieces
        const frontAlpha = 1 - clamp(4 * q, 0, 1);
        if (inFrontFrameRef.current) inFrontFrameRef.current.style.opacity = String(frontAlpha);
        if (inNumRef.current) inNumRef.current.style.opacity = String(frontAlpha);
        if (inDarkRef.current) inDarkRef.current.style.opacity = String(clamp(3.5 * q, 0, 1) * 0.42);

        const activeBit = RECIPES[st.activeRecipe].bit;
        const stormHidden = q <= 0 || q >= 1 || st.reducedMotion;
        const R = 0.55 * Math.hypot(vw, vh);
        const baseSize = 0.085 * Math.min(vw, vh);

        stormPieceRefs.current.forEach((el, idx) => {
          if (!el) return;
          if (stormHidden) {
            el.style.opacity = '0';
            return;
          }
          const seed = stormSeeds[idx];
          const s = clamp((q - 0.45 * seed.phase) / 0.55, 0, 1);
          if (s <= 0 || s >= 1) {
            el.style.opacity = '0';
            return;
          }
          const bitIdx = seed.useActiveBit ? activeBit : (activeBit + seed.fallbackOffset) % 5;
          const box = BIT_BOXES[bitIdx];
          const crop = spriteStyle(box, 0);
          el.style.backgroundSize = crop.backgroundSize;
          el.style.backgroundPosition = crop.backgroundPosition;

          const aspect = box[2] / box[3];
          const w = baseSize * Math.sqrt(aspect);
          const h = baseSize / Math.sqrt(aspect);
          el.style.width = `${w}px`;
          el.style.height = `${h}px`;

          const rad = (0.06 + Math.pow(s, 1.5) * 0.95) * R;
          const px = vw / 2 + Math.cos(seed.angle) * rad;
          const py = vh / 2 + Math.sin(seed.angle) * rad * 0.8;
          const sc = (0.2 + 1.7 * s) * seed.sizeFactor;
          const rot = seed.spin * s;
          const op = Math.sin(Math.PI * s) * clamp(5 * q, 0, 1) * clamp(6 * (1 - q), 0, 1);

          el.style.opacity = op.toFixed(3);
          el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%) rotate(${rot}deg) scale(${sc})`;
        });
      }

      // 7. Shop p3 & phone strip auto-center
      if (shopRect) {
        p3 = clamp((vh - shopRect.top) / (0.7 * vh), 0, 1);
        if (isPhone && p3 > 0 && !st.phoneStripCentered && cardsRef.current) {
          st.phoneStripCentered = true;
          const cardPk = cardPkRefs.current[st.activeRecipe];
          const cardWrap = cardPk?.closest('.card-wrap') as HTMLElement | null;
          if (cardWrap) {
            const strip = cardsRef.current;
            const targetScroll =
              cardWrap.offsetLeft - (strip.clientWidth - cardWrap.offsetWidth) / 2;
            strip.scrollTo({ left: Math.max(0, targetScroll), behavior: 'smooth' });
          }
        } else if (p3 === 0) {
          st.phoneStripCentered = false;
        }
      }

      // 8. Poke squash on live card
      if (st.pokeStartTime >= 0) {
        const pt = (now - st.pokeStartTime) / 500;
        if (pt >= 1 || st.reducedMotion) {
          st.pokeSx = 1;
          st.pokeSy = 1;
          st.pokeStartTime = -1;
        } else if (pt < 0.3) {
          const f = easeInOutSine(pt / 0.3);
          st.pokeSx = lerp(1, 1.06, f);
          st.pokeSy = lerp(1, 0.93, f);
        } else if (pt < 0.6) {
          const f = easeInOutSine((pt - 0.3) / 0.3);
          st.pokeSx = lerp(1.06, 0.97, f);
          st.pokeSy = lerp(0.93, 1.04, f);
        } else {
          const f = easeInOutSine((pt - 0.6) / 0.4);
          st.pokeSx = lerp(0.97, 1, f);
          st.pokeSy = lerp(1.04, 1, f);
        }
      }

      // 9. Update 3D Packs & Traveller
      if (stage.isReady()) {
        const jT = Math.round(st.target);
        const centerJ = Math.floor(st.pos);
        const heroFade = 1 - clamp(1.6 * p1, 0, 1);

        const poolStates: Array<{
          poolIdx: number;
          recipeIdx: number;
          slotOffset: number;
          state: PackState;
        }> = [];

        let poolIdx = 0;
        for (let j = centerJ - 5; j <= centerJ + 5; j++) {
          if (j === jT) continue;
          const k = j - st.pos;
          const arcState = evalArcSlot(k, cx, cy, u, xSpread, now, j, st.reducedMotion);
          arcState.op *= heroFade;
          poolStates.push({
            poolIdx: poolIdx++,
            recipeIdx: modRecipe(j),
            slotOffset: j - st.target,
            state: arcState,
          });
        }

        // Traveller Anchor A (hero)
        const stateA = evalArcSlot(jT - st.pos, cx, cy, u, xSpread, now, jT, st.reducedMotion);

        // Traveller Anchor B (section 2)
        const stormSpin = st.reducedMotion ? 0 : 720 * q;
        const bobY = st.reducedMotion ? 0 : Math.sin((now / 2600) * Math.PI * 2) * 6;
        const barRect = inBarRef.current?.getBoundingClientRect();
        const angleB = st.flipAngle + stormSpin;
        const stateB: PackState = barRect
          ? {
              x: barRect.left + barRect.width / 2,
              y: barRect.top + barRect.height / 2 + bobY,
              h: barRect.height,
              rz: 14,
              ry: angleB,
              rx: 0,
              z: 0,
              op: 1,
              sx: 1,
              sy: 1,
              shadow: 1,
            }
          : stateA;

        // Traveller Anchor C (live shop card)
        const pkRect = cardPkRefs.current[modRecipe(jT)]?.getBoundingClientRect();
        const wholeTurns = Math.round(angleB / 360) * 360;
        const stateC: PackState = pkRect
          ? {
              x: pkRect.left + pkRect.width / 2,
              y: pkRect.top + pkRect.height / 2,
              h: pkRect.height,
              rz: 0,
              ry: wholeTurns + st.tiltX * 14,
              rx: -st.tiltY * 14,
              z: 30,
              op: 1,
              sx: st.pokeSx,
              sy: st.pokeSy,
              shadow: 0.7,
            }
          : stateB;

        let travellerState = stateA;
        if (p1 > 0) {
          travellerState = lerpState(travellerState, stateB, easeInOutSine(p1));
        }
        if (p3 > 0) {
          travellerState = lerpState(travellerState, stateC, easeInOutSine(p3));
        }

        stage.updateAndRender(poolStates, modRecipe(jT), 0, travellerState);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      revealTimersRef.current.forEach((id) => window.clearTimeout(id));
      window.removeEventListener('resize', onResize);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointerdown', stopSmooth);
      window.removeEventListener('keydown', onKeyDown);
      heroIo.disconnect();
      shopIo.disconnect();
      rangeIo.disconnect();
      stage.dispose();
    };
  }, [
    finishColorReveal,
    goTo,
    renderStepHead,
    softCrossfade,
    stormSeeds,
    triggerRecipeSwap,
    updateNavHighlight,
    updateTitleSize,
  ]);

  // Hero arc pointer drag & raycast click handlers
  const handleArcPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const st = stateRef.current;
    st.pointerDown = true;
    st.dragging = false;
    st.pointerId = e.pointerId;
    st.startX = e.clientX;
    st.pos0 = st.pos;
    st.prevPos = st.pos;
    st.lastMoveTime = performance.now();
    st.vel = 0;
    st.lastInteraction = performance.now();
  };

  const handleArcPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = stateRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const heroRect = flavorsRef.current?.getBoundingClientRect();
    const heroH = heroRect ? heroRect.height : vh;
    const isPhone = vw < 820;
    const u = isPhone ? Math.min(vw / 560, heroH / 980) : Math.min(vw / 1440, vh / 900);
    const xSpread = isPhone ? 1.02 : 1;

    if (!st.pointerDown) {
      if (e.pointerType === 'mouse' && arcRef.current && stageRef.current) {
        const hit = stageRef.current.hitTestArc(e.clientX, e.clientY);
        arcRef.current.style.cursor = hit !== null ? 'pointer' : 'grab';
      }
      return;
    }

    if (e.pointerId !== st.pointerId) return;

    const dx = e.clientX - st.startX;
    if (!st.dragging && Math.abs(dx) > 6) {
      st.dragging = true;
      st.sliding = false;
      arcRef.current?.setPointerCapture(e.pointerId);
      document.body.classList.add('dragging');
    }

    if (st.dragging) {
      const slotPx = 245 * u * xSpread;
      const newPos = st.pos0 - dx / Math.max(1, slotPx);
      const now = performance.now();
      const dt = Math.max(1, now - st.lastMoveTime);
      const instVel = (newPos - st.prevPos) / dt;
      st.vel = lerp(st.vel, instVel, 0.4);
      st.prevPos = newPos;
      st.lastMoveTime = now;
      st.pos = newPos;
      st.lastInteraction = now;
    }
  };

  const handleArcPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = stateRef.current;
    if (!st.pointerDown || e.pointerId !== st.pointerId) return;
    st.pointerDown = false;
    st.lastInteraction = performance.now();

    if (st.dragging) {
      st.dragging = false;
      document.body.classList.remove('dragging');
      if (arcRef.current?.hasPointerCapture(e.pointerId)) {
        arcRef.current.releasePointerCapture(e.pointerId);
      }
      const to = Math.round(st.pos + clamp(st.vel * 220, -2, 2));
      const dur = Math.max(380, 650 * Math.min(1, Math.abs(to - st.pos) + 0.35));
      goTo(to, dur);
    } else {
      const hitK = stageRef.current?.hitTestArc(e.clientX, e.clientY);
      if (hitK !== null && hitK !== undefined && hitK !== 0) {
        goTo(st.target + hitK);
      }
    }
  };

  const handleArcPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = stateRef.current;
    if (!st.pointerDown || e.pointerId !== st.pointerId) return;
    st.pointerDown = false;
    if (st.dragging) {
      st.dragging = false;
      document.body.classList.remove('dragging');
      if (Math.abs(st.pos - Math.round(st.pos)) > 0.02) {
        const to = Math.round(st.pos + clamp(st.vel * 220, -2, 2));
        const dur = Math.max(380, 650 * Math.min(1, Math.abs(to - st.pos) + 0.35));
        goTo(to, dur);
      } else {
        st.pos = Math.round(st.pos);
      }
    }
  };

  // Smooth scroll to section or step
  const scrollToY = useCallback((targetY: number) => {
    const st = stateRef.current;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const clamped = clamp(targetY, 0, maxScroll);
    if (st.reducedMotion) {
      window.scrollTo(0, clamped);
      return;
    }
    st.smoothActive = false;
    window.scrollTo({ top: clamped, behavior: 'smooth' });
  }, []);

  const scrollToSection = useCallback(
    (id: 'flavors' | 'inside' | 'shop' | 'range') => {
      const map = {
        flavors: flavorsRef.current,
        inside: insideRef.current,
        shop: shopRef.current,
        range: rangeRef.current,
      };
      const el = map[id];
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      scrollToY(top);
    },
    [scrollToY],
  );

  const scrollToInsideStep = useCallback(
    (stepIdx: number) => {
      const el = insideRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const elTop = rect.top + window.scrollY;
      const travel = Math.max(1, el.offsetHeight - window.innerHeight);
      const pTarget = (stepIdx + 0.5) * 0.19;
      scrollToY(elTop + pTarget * travel);
    },
    [scrollToY],
  );

  // Shop card interactions
  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>, idx: number) => {
    if (e.pointerType !== 'mouse') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = clamp((e.clientX - rect.left) / rect.width - 0.5, -0.5, 0.5);
    const y = clamp((e.clientY - rect.top) / rect.height - 0.5, -0.5, 0.5);
    card.classList.add('tilting');
    card.style.transform = `translateY(-8px) rotateX(${(-y * 12).toFixed(2)}deg) rotateY(${(x * 12).toFixed(2)}deg)`;
    if (idx === activeRecipe) {
      stateRef.current.tiltX = x;
      stateRef.current.tiltY = y;
    }
  };

  const handleCardPointerLeave = (e: React.PointerEvent<HTMLDivElement>, idx: number) => {
    const card = e.currentTarget;
    card.classList.remove('tilting');
    card.style.transform = '';
    if (idx === activeRecipe) {
      stateRef.current.tiltX = 0;
      stateRef.current.tiltY = 0;
    }
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.card-add')) return;
    const base = e.currentTarget.style.transform.replace(/\s*scale\([^)]*\)/g, '');
    e.currentTarget.style.transform = `${base} scale(0.97)`.trim();
  };

  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.transform = e.currentTarget.style.transform
      .replace(/\s*scale\([^)]*\)/g, '')
      .trim();
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>, idx: number) => {
    if ((e.target as HTMLElement).closest('.card-add')) return;
    const pkEl = cardPkRefs.current[idx];
    if (!pkEl) return;

    if (idx === activeRecipe) {
      stateRef.current.pokeStartTime = performance.now();
    } else if (!stateRef.current.reducedMotion) {
      pkEl.getAnimations().forEach((a) => a.cancel());
      pkEl.animate(
        [
          { transform: 'translateX(-50%) translateZ(30px) scale(1, 1)', offset: 0 },
          { transform: 'translateX(-50%) translateZ(30px) scale(1.06, 0.93)', offset: 0.3 },
          { transform: 'translateX(-50%) translateZ(30px) scale(0.97, 1.04)', offset: 0.6 },
          { transform: 'translateX(-50%) translateZ(30px) scale(1, 1)', offset: 1 },
        ],
        { duration: 500, easing: 'ease-in-out' },
      );
    }
  };

  const handleCardAdd = (e: React.MouseEvent<HTMLButtonElement>, idx: number) => {
    e.stopPropagation();
    const pkEl = cardPkRefs.current[idx];
    const bskEl = basketRef.current;
    if (pkEl && bskEl) {
      flySpriteToCart({
        sourceEl: pkEl,
        basketEl: bskEl,
        reducedMotion: stateRef.current.reducedMotion,
        onEachLand: bumpBasket,
        onComplete: () => incrementCart(1),
      });
    } else {
      incrementCart(1);
    }
  };

  // Builder interactions
  const handleAddThumb = (recipeIdx: number) => {
    stateRef.current.builderTouched = true;
    setSlots((prev) => {
      const emptyIdx = prev.indexOf(null);
      if (emptyIdx === -1) return prev;
      const next = [...prev];
      next[emptyIdx] = recipeIdx;
      return next;
    });
    setGlowColor(RECIPES[recipeIdx].color);
    setGlowPulseKey((k) => k + 1);
  };

  const handleRemoveSlot = (slotIdx: number) => {
    stateRef.current.builderTouched = true;
    setSlots((prev) => {
      const next = [...prev];
      next[slotIdx] = null;
      return next;
    });
  };

  const filledCount = slots.filter((s) => s !== null).length;
  const remaining = 3 - filledCount;

  const handleBuy3Pack = () => {
    if (remaining > 0 || buyFeedback) return;
    stateRef.current.builderTouched = true;
    const bskEl = basketRef.current;
    const sprEls = slotSprRefs.current.filter((el): el is HTMLDivElement => el !== null);

    if (bskEl && sprEls.length > 0) {
      let finished = 0;
      sprEls.forEach((el, idx) => {
        flySpriteToCart({
          sourceEl: el,
          basketEl: bskEl,
          delay: idx * 120,
          reducedMotion: stateRef.current.reducedMotion,
          onEachLand: bumpBasket,
          onComplete: () => {
            finished++;
            if (finished === sprEls.length) {
              incrementCart(1);
            }
          },
        });
      });
    } else {
      incrementCart(1);
    }

    window.setTimeout(() => {
      setSlots([null, null, null]);
      setBuyFeedback(true);
      window.setTimeout(() => {
        setBuyFeedback(false);
      }, 1600);
    }, 60);
  };

  const toggleAutoplay = () => {
    const next = !autoplay;
    setAutoplay(next);
    stateRef.current.autoplay = next;
    stateRef.current.lastInteraction = performance.now();
  };

  const navClass = [
    heroEntered ? (stateRef.current.reducedMotion ? 'no-anim' : 'entered') : '',
    navTheme === 'light' ? 'light' : navTheme === 'dark' ? 'dark' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const animClass = heroEntered
    ? stateRef.current.reducedMotion
      ? 'no-anim'
      : 'entered'
    : '';

  return (
    <>
      {/* INTRO OVERLAY */}
      {introMode !== 'hidden' && (
        <div
          id="intro"
          ref={introRef}
          className={[
            introMode === 'logo' || introMode === 'fading' ? 'logo-mode' : '',
            introMode === 'fading' ? 'fading' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <video
            ref={videoRef}
            src={INTRO_VIDEO_URL}
            muted
            playsInline
            preload="auto"
          />
          <button
            id="skip"
            type="button"
            onClick={() => enterHero(false)}
          >
            Skip intro
          </button>
          <div className="intro-stamp" aria-hidden="true">
            <div className="intro-stamp-mark">
              <svg viewBox="0 0 36 36" fill="currentColor">
                <path d={PAW_PATH} />
              </svg>
            </div>
            <span className="intro-stamp-word">WOOFLE</span>
          </div>
        </div>
      )}

      {/* FIXED NAVIGATION */}
      <nav id="nav" ref={navRef} className={navClass} aria-label="Primary">
        <button
          type="button"
          className="nav-brand"
          onClick={() => scrollToSection('flavors')}
        >
          <span className="nav-mark" aria-hidden="true">
            <svg viewBox="0 0 36 36" fill="currentColor">
              <path d={PAW_PATH} />
            </svg>
          </span>
          <span className="nav-word">WOOFLE</span>
        </button>

        <div className="nav-pill" ref={navPillRef}>
          <div className="nav-hl" ref={navHlRef} aria-hidden="true" />
          {(
            [
              ['flavors', 'Recipes'],
              ['inside', 'Inside'],
              ['shop', 'Shop'],
              ['range', 'Range'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              ref={(el) => {
                navLinkRefs.current[id] = el;
              }}
              className={`nav-link${activeNav === id ? ' active' : ''}`}
              onClick={() => scrollToSection(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="nav-right">
          <button
            type="button"
            className="nav-chip"
            onClick={() => scrollToSection('range')}
          >
            % OFF
          </button>
          <button
            type="button"
            ref={basketRef}
            className="nav-basket"
            aria-label={`Cart, ${cartCount} items`}
            onClick={() => scrollToSection('shop')}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 8h12l-1.2 11H7.2L6 8z" />
              <path d="M9 8V6a3 3 0 0 1 6 0v2" />
            </svg>
            {cartCount > 0 && (
              <span ref={badgeRef} className="nav-badge pop">
                {cartCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className="nav-dibs"
            onClick={() => scrollToSection('range')}
          >
            First dibs
          </button>
        </div>
      </nav>

      {/* SECTION 1: HERO CAROUSEL */}
      <section id="flavors" ref={flavorsRef}>
        <div className="reveal" ref={revealRef} aria-hidden="true" />
        <div className={`rings ${animClass}`} ref={ringsRef} aria-hidden="true" />

        <div className="bits" aria-hidden="true">
          {HERO_BITS.map((b, i) => {
            const box = BIT_BOXES[b.bit];
            const crop = spriteStyle(box, 0);
            const aspect = box[2] / box[3];
            const isPhoneHidden = b.bit === 1 || b.bit === 3 || b.bit === 4;
            return (
              <div
                key={i}
                ref={(el) => {
                  bitRefs.current[i] = el;
                }}
                className={`spr hero-bit${isPhoneHidden ? ' bit-hide-phone' : ''}`}
                style={{
                  left: `${b.x * 100}%`,
                  top: `${b.y * 100}%`,
                  width: `calc(${(b.size * Math.sqrt(aspect)).toFixed(2)} * var(--u))`,
                  height: `calc(${(b.size / Math.sqrt(aspect)).toFixed(2)} * var(--u))`,
                  transform: `translate(-50%, -50%) rotate(${b.rot}deg)`,
                  backgroundSize: crop.backgroundSize,
                  backgroundPosition: crop.backgroundPosition,
                }}
              />
            );
          })}
        </div>

        <div
          className="arc"
          ref={arcRef}
          onPointerDown={handleArcPointerDown}
          onPointerMove={handleArcPointerMove}
          onPointerUp={handleArcPointerUp}
          onPointerCancel={handleArcPointerCancel}
        />

        <button
          id="play"
          type="button"
          className={animClass}
          aria-label="Next recipe"
          onClick={() => goTo(stateRef.current.target + 1)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14" />
            <path d="M13 6l6 6-6 6" />
          </svg>
        </button>

        <h1 id="title" ref={titleRef} className="disp" aria-live="polite" />

        <div id="count" ref={countRef} className={`disp ${animClass}`} aria-hidden="true">
          02
        </div>

        <button
          id="auto"
          type="button"
          className={animClass}
          aria-pressed={autoplay}
          onClick={toggleAutoplay}
        >
          <span className="auto-ring" aria-hidden="true">
            {autoplay ? (
              <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor">
                <rect x="2.2" y="2" width="2.5" height="8" rx="1.2" />
                <rect x="7.3" y="2" width="2.5" height="8" rx="1.2" />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor">
                <path d="M3.2 2.2l6.8 3.8-6.8 3.8V2.2z" />
              </svg>
            )}
          </span>
          <span className="auto-label">AUTOPLAY</span>
        </button>
      </section>

      {/* SECTION 2: PINNED INSIDE + STORM */}
      <section id="inside" ref={insideRef}>
        <div className="pin">
          <div className="in-dark" ref={inDarkRef} />
          <div className="in-frame" ref={inBackFrameRef}>
            <div className="in-num disp" ref={inNumRef} aria-hidden="true">
              01
            </div>
            <div id="inBar" ref={inBarRef} aria-hidden="true" />
          </div>
        </div>
      </section>

      <div id="inFront" ref={inFrontRef}>
        <div className="in-frame" ref={inFrontFrameRef}>
          <h2 className="in-head disp" ref={inHeadRef} />
          <div className="in-icons">
            {(
              [
                'Step 1: real food',
                'Step 2: baked slow',
                'Step 3: packed same day',
                'Step 4: your recipe',
              ] as const
            ).map((label, idx) => (
              <button
                key={idx}
                type="button"
                className={`in-icon-btn${activeStep === idx ? ' active' : ''}`}
                aria-label={label}
                onClick={() => scrollToInsideStep(idx)}
              >
                {idx === 0 && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z" />
                    <path d="M2 21c0-3 1.9-5.5 5.1-6.5" />
                  </svg>
                )}
                {idx === 1 && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <ellipse cx="7.5" cy="7.5" rx="3" ry="4" transform="rotate(-35 7.5 7.5)" />
                    <ellipse cx="16.5" cy="7.5" rx="3" ry="4" transform="rotate(35 16.5 7.5)" />
                    <ellipse cx="7.5" cy="16.5" rx="3" ry="4" transform="rotate(35 7.5 16.5)" />
                    <ellipse cx="16.5" cy="16.5" rx="3" ry="4" transform="rotate(-35 16.5 16.5)" />
                  </svg>
                )}
                {idx === 2 && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" />
                  </svg>
                )}
                {idx === 3 && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                )}
              </button>
            ))}
          </div>
          <p className="in-cap" ref={inCapRef} />
        </div>

        <div className="storm" aria-hidden="true">
          {stormSeeds.map((s) => (
            <div
              key={s.i}
              ref={(el) => {
                stormPieceRefs.current[s.i] = el;
              }}
              className="spr storm-piece"
            />
          ))}
        </div>
      </div>

      {/* SECTION 3: GRAB A POUCH (#shop) */}
      <section id="shop" ref={shopRef}>
        <div className="shop-head-wrap">
          <h2 className={`shop-head disp${shopRevealed ? ' reveal-ready' : ''}`}>
            <span className="reveal-line-mask">
              <span className="reveal-line">GRAB</span>
            </span>
            <span className="reveal-line-mask">
              <span className="reveal-line">A POUCH</span>
            </span>
          </h2>
          <p className={`shop-cap${shopRevealed ? ' reveal-ready' : ''}`}>
            {'Five recipes. Baked in\nsmall batches. Pick their\nfavourite (or try them all).'}
          </p>
        </div>

        <div className={`cards${shopRevealed ? ' reveal-ready' : ''}`} ref={cardsRef}>
          {RECIPES.map((r, idx) => {
            const crop = spriteStyle(r.box, 4);
            return (
              <div
                key={r.index}
                className="card-wrap"
                style={{ transitionDelay: `${idx * 80}ms` }}
              >
                <div
                  className={`card${activeRecipe === r.index ? ' live' : ''}`}
                  style={{ backgroundColor: r.color }}
                  onPointerMove={(e) => handleCardPointerMove(e, r.index)}
                  onPointerLeave={(e) => handleCardPointerLeave(e, r.index)}
                  onPointerDown={handleCardPointerDown}
                  onPointerUp={handleCardPointerUp}
                  onPointerCancel={handleCardPointerUp}
                  onClick={(e) => handleCardClick(e, r.index)}
                >
                  <div className="card-name disp">
                    {r.cardLines[0]}
                    <br />
                    {r.cardLines[1]}
                  </div>
                  <div
                    ref={(el) => {
                      cardPkRefs.current[r.index] = el;
                    }}
                    className="spr pk"
                    style={{
                      backgroundSize: crop.backgroundSize,
                      backgroundPosition: crop.backgroundPosition,
                    }}
                  />
                  <button
                    type="button"
                    className="card-add"
                    aria-label={`Add a pouch of ${r.name} to the cart`}
                    onClick={(e) => handleCardAdd(e, r.index)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: BUILD YOUR 3 PACK (#range) */}
      <section id="range" ref={rangeRef}>
        <div className="range-left">
          <h2 className={`range-head disp${rangeRevealed ? ' reveal-ready' : ''}`}>
            <span className="reveal-line-mask">
              <span className="reveal-line">BUILD YOUR</span>
            </span>
            <span className="reveal-line-mask">
              <span className="reveal-line">
                <span className="range-three">3</span> PACK &amp;
              </span>
            </span>
            <span className="reveal-line-mask">
              <span className="reveal-line">SAVE $1.49</span>
            </span>
          </h2>

          <div className="range-thumbs">
            {RECIPES.map((r) => {
              const crop = spriteStyle(r.box, 4);
              const countInPack = slots.filter((s) => s === r.index).length;
              return (
                <button
                  key={r.index}
                  type="button"
                  className="thumb-btn"
                  aria-label={`Add ${r.name} to 3 pack`}
                  onClick={() => handleAddThumb(r.index)}
                >
                  <span className="thumb-sq" style={{ backgroundColor: r.color }}>
                    <span
                      className="spr thumb-spr"
                      style={{
                        backgroundSize: crop.backgroundSize,
                        backgroundPosition: crop.backgroundPosition,
                      }}
                    />
                  </span>
                  <span className="thumb-name">{r.name}</span>
                  <span className={`thumb-ring${countInPack > 0 ? ' has' : ''}`}>
                    {countInPack === 1 ? '✓' : countInPack > 1 ? countInPack : ''}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            id="buy"
            type="button"
            className={buyFeedback ? 'added' : ''}
            disabled={remaining > 0 && !buyFeedback}
            onClick={handleBuy3Pack}
          >
            {buyFeedback ? (
              <span>Added to cart</span>
            ) : remaining > 0 ? (
              <span>
                Pick {remaining} more <span className="buy-price">$7.48</span>
              </span>
            ) : (
              <span>
                Add to cart <span className="buy-price">$7.48</span>
              </span>
            )}
          </button>
        </div>

        <div
          key={glowPulseKey}
          className={`range-glow${glowPulseKey > 0 ? ' pulsing' : ''}`}
          style={{ '--g': hexWithAlpha(glowColor, 0.72) } as React.CSSProperties}
        >
          {slots.map((recIdx, slotIdx) => {
            const filled = recIdx !== null;
            const crop = filled ? spriteStyle(RECIPES[recIdx].box, 4) : null;
            return (
              <div
                key={slotIdx}
                className={`pack-slot pack-slot-${slotIdx}${filled ? ' filled' : ''}`}
              >
                {filled && crop && (
                  <div
                    ref={(el) => {
                      slotSprRefs.current[slotIdx] = el;
                    }}
                    className="spr slot-spr"
                    style={{
                      backgroundSize: crop.backgroundSize,
                      backgroundPosition: crop.backgroundPosition,
                    }}
                  />
                )}
                <button
                  type="button"
                  className="slot-x"
                  aria-label={filled ? `Remove ${RECIPES[recIdx!].name}` : `Empty slot ${slotIdx + 1}`}
                  onClick={() => {
                    if (filled) handleRemoveSlot(slotIdx);
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
