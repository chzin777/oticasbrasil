import { useRef } from 'react';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './ChristmasTheme.css';

gsap.registerPlugin(ScrollTrigger);

/* Neve do banner principal (separada do ChristmasTheme para a loja não carregar o gsap em todas as páginas) */
export function ChristmasHeroDecorations({ enabled }: { enabled: boolean }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const scene = root.current;
    if (!enabled || !scene || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const section = scene.parentElement;
    if (!section) return;

    scene.querySelectorAll<HTMLElement>('[data-christmas-parallax]').forEach((element) => {
      gsap.to(element, {
        yPercent: Number(element.dataset.christmasParallax),
        ease: 'none',
        scrollTrigger: {
          trigger: section,
          start: 'top top',
          end: 'bottom top',
          scrub: true,
        },
      });
    });
  }, { dependencies: [enabled], revertOnUpdate: true });

  if (!enabled) return null;

  return (
    <div ref={root} className="christmas-hero-effects" aria-hidden="true">
      <div className="christmas-snow-layer christmas-snow-layer-back" data-christmas-parallax="18" />
      <div className="christmas-snow-layer christmas-snow-layer-front" data-christmas-parallax="42" />
    </div>
  );
}
