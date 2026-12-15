import { SHEET_URL } from './woofleData';

export interface FlyOptions {
  sourceEl: HTMLElement;
  basketEl: HTMLElement;
  delay?: number;
  reducedMotion?: boolean;
  onEachLand?: () => void;
  onComplete?: () => void;
}

export function flySpriteToCart({
  sourceEl,
  basketEl,
  delay = 0,
  reducedMotion = false,
  onEachLand,
  onComplete,
}: FlyOptions) {
  if (reducedMotion) {
    onEachLand?.();
    onComplete?.();
    return;
  }

  const srcRect = sourceEl.getBoundingClientRect();
  const bskRect = basketEl.getBoundingClientRect();
  if (srcRect.width === 0 || srcRect.height === 0) {
    onEachLand?.();
    onComplete?.();
    return;
  }

  const cs = window.getComputedStyle(sourceEl);
  const clone = document.createElement('div');
  clone.style.position = 'fixed';
  clone.style.left = `${srcRect.left}px`;
  clone.style.top = `${srcRect.top}px`;
  clone.style.width = `${srcRect.width}px`;
  clone.style.height = `${srcRect.height}px`;
  clone.style.backgroundImage = cs.backgroundImage && cs.backgroundImage !== 'none' ? cs.backgroundImage : `url("${SHEET_URL}")`;
  clone.style.backgroundRepeat = 'no-repeat';
  clone.style.backgroundSize = cs.backgroundSize;
  clone.style.backgroundPosition = cs.backgroundPosition;
  clone.style.zIndex = '70';
  clone.style.pointerEvents = 'none';
  clone.style.visibility = 'visible';
  clone.style.transformOrigin = 'center center';
  clone.style.filter = 'drop-shadow(0 10px 14px rgba(0, 0, 0, 0.25))';
  document.body.appendChild(clone);

  const srcCx = srcRect.left + srcRect.width / 2;
  const srcCy = srcRect.top + srcRect.height / 2;
  const bskCx = bskRect.left + bskRect.width / 2;
  const bskCy = bskRect.top + bskRect.height / 2;

  const dx = bskCx - srcCx;
  const dy = bskCy - srcCy;
  const lift = Math.min(160, 0.35 * Math.abs(dy) + 60);
  const k = Math.min(0.2, 30 / srcRect.height);

  const anim = clone.animate(
    [
      {
        transform: 'translate(0px, 0px) scale(1) rotate(0deg)',
        opacity: 1,
        offset: 0,
      },
      {
        transform: `translate(${0.4 * dx}px, ${0.4 * dy - lift}px) scale(${0.45 + k}) rotate(-10deg)`,
        opacity: 1,
        offset: 0.45,
      },
      {
        transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(-18deg)`,
        opacity: 0.15,
        offset: 1,
      },
    ],
    {
      duration: 900,
      delay,
      easing: 'cubic-bezier(0.5, 0, 0.2, 1)',
      fill: 'both',
    },
  );

  anim.onfinish = () => {
    clone.remove();
    onEachLand?.();
    onComplete?.();
  };
}
