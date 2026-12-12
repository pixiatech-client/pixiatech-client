export type HeroSlideVariant = 'split-card' | 'editorial';
export type HeroTransitionType = 'slide' | 'fade' | 'zoom';

export interface HeroSlideButton {
  id: string;
  label: string;
  label_en?: string;
  href: string;
  target?: '_self' | '_blank';
  hidden?: boolean;
}

export interface HeroFramerSlide {
  id: string;
  variant?: HeroSlideVariant;
  eyebrow?: string;
  eyebrow_en?: string;
  title: string;
  title_en?: string;
  subtitle?: string;
  subtitle_en?: string;
  description?: string;
  description_en?: string;
  largeTitle?: boolean;
  bgImage: string;
  bgImageMobile?: string;
  bgPosition?: string;
  bgFit?: 'cover' | 'contain';
  overlayOpacity?: number;
  cardImage?: string;
  cardImageMobile?: string;
  cardImagePosition?: string;
  cardImageFit?: 'cover' | 'contain';
  cardBg?: string;
  cardTextColor?: string;
  cardRadius?: number;
  hidden?: boolean;
  buttons?: HeroSlideButton[];
}

export interface HeroFramerConfig {
  slides: HeroFramerSlide[];
  autoplay: boolean;
  autoplayDelay: number;
  transitionType: HeroTransitionType;
  transitionDuration: number;
}

export const FRAMER_DEFAULT_SLIDES: HeroFramerSlide[] = [
  {
    id: 'framer-1',
    variant: 'split-card',
    title: 'Built to move.',
    subtitle: 'Precision meets possibility.',
    bgImage: 'https://framerusercontent.com/images/vTsmG9PcMDUatoIsbOOirEJXQ.png?width=1672&height=941',
    cardImage: 'https://framerusercontent.com/images/GTtkrIxrX5CIu0hZRSTUFvnzYEQ.png?width=1122&height=1402',
    bgPosition: '50% 50%',
    bgFit: 'cover',
    cardImagePosition: '50% 50%',
    cardImageFit: 'cover',
    overlayOpacity: 0,
    cardBg: '#ffffff',
    cardTextColor: '#111111',
    cardRadius: 28,
    buttons: [{ id: 'btn-1', label: 'View project', href: '#products', target: '_self' }],
  },
  {
    id: 'framer-2',
    variant: 'editorial',
    title: 'A different\nperspective.',
    subtitle: 'Raw material. Unexpected balance.',
    bgImage: 'https://framerusercontent.com/images/DT9UAm9oPLXAUtTgtWEZE6RQ2Ys.png?width=1672&height=941',
    bgPosition: '50% 50%',
    bgFit: 'cover',
    overlayOpacity: 0,
    cardBg: '#ffffff',
    cardTextColor: '#111111',
    cardRadius: 28,
    buttons: [{ id: 'btn-1', label: 'Explore project', href: '#markets', target: '_self' }],
  },
  {
    id: 'framer-3',
    variant: 'editorial',
    largeTitle: true,
    title: 'Beyond the\nvisible.',
    subtitle: 'An exploration of transparency, precision, and the beauty hidden inside everyday objects.',
    bgImage: 'https://framerusercontent.com/images/Kfd4fwpDTNRvSnxijotSqD5nVc.png?width=1672&height=941',
    bgPosition: '50% 50%',
    bgFit: 'cover',
    overlayOpacity: 0,
    cardBg: '#ffffff',
    cardTextColor: '#111111',
    cardRadius: 28,
    buttons: [{ id: 'btn-1', label: 'Explore project', href: '#technology', target: '_self' }],
  },
  {
    id: 'framer-4',
    variant: 'split-card',
    title: 'Nothing to hide.',
    subtitle: 'Designed from the inside out.',
    bgImage: 'https://framerusercontent.com/images/RvieDnBIyMMUh5LgNDqA8tHrtUc.png?width=1672&height=941',
    cardImage: 'https://framerusercontent.com/images/WYeQrSQbc3I9a9LtWOkS6TbG9nY.png?width=1122&height=1402',
    bgPosition: '50% 50%',
    bgFit: 'cover',
    cardImagePosition: '50% 50%',
    cardImageFit: 'cover',
    overlayOpacity: 0,
    cardBg: '#ffffff',
    cardTextColor: '#111111',
    cardRadius: 28,
    buttons: [{ id: 'btn-1', label: 'View project', href: '#projects', target: '_self' }],
  },
  {
    id: 'framer-5',
    variant: 'editorial',
    title: 'Held in\nbalance.',
    subtitle: 'Finding stillness in the unexpected.',
    bgImage: 'https://framerusercontent.com/images/oLyh2vwmpcjIYutgISIyhBiPV8.png?width=1672&height=941',
    bgPosition: '50% 50%',
    bgFit: 'cover',
    overlayOpacity: 0,
    cardBg: '#ffffff',
    cardTextColor: '#111111',
    cardRadius: 28,
    buttons: [{ id: 'btn-1', label: 'Explore project', href: '#experience', target: '_self' }],
  },
  {
    id: 'framer-6',
    variant: 'editorial',
    largeTitle: true,
    title: 'Less surface.\nMore depth.',
    subtitle: 'A study in reflection and restraint. Familiar materials, seen in an entirely new light.',
    bgImage: 'https://framerusercontent.com/images/08tldL7Ysb2EWcX6redAwPlws.png?width=1672&height=941',
    bgPosition: '50% 50%',
    bgFit: 'cover',
    overlayOpacity: 0,
    cardBg: '#ffffff',
    cardTextColor: '#111111',
    cardRadius: 28,
    buttons: [{ id: 'btn-1', label: 'Discover more', href: '/web/products', target: '_self' }],
  },
];

export function buildDefaultFramerSlides(): HeroFramerSlide[] {
  return FRAMER_DEFAULT_SLIDES.map((s) => ({
    ...s,
    buttons: s.buttons ? s.buttons.map((b) => ({ ...b })) : [],
  }));
}

export function resolveFramerHeroConfig(cmsHero: Record<string, unknown> | undefined): HeroFramerConfig {
  const h = cmsHero || {};
  const rawSlides = Array.isArray(h.slides) ? (h.slides as HeroFramerSlide[]) : null;
  const slides = rawSlides && rawSlides.length > 0 ? rawSlides : buildDefaultFramerSlides();

  const transitionType: HeroTransitionType =
    h.transitionType === 'fade' || h.transitionType === 'zoom' ? h.transitionType : 'slide';

  return {
    slides,
    autoplay: typeof h.autoplay === 'boolean' ? h.autoplay : true,
    autoplayDelay: typeof h.autoplayDelay === 'number' && h.autoplayDelay >= 1500 ? h.autoplayDelay : 3000,
    transitionType,
    transitionDuration:
      typeof h.transitionDuration === 'number' && h.transitionDuration >= 150 ? h.transitionDuration : 600,
  };
}
