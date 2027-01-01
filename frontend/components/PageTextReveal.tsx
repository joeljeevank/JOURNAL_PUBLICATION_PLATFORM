'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const REVEAL_SELECTOR = [
  'main .section-eyebrow',
  'main .section-title',
  'main .section-lead',
  'main .about-copy p',
  'main .about-highlights__title',
  'main .about-list li',
  'main .fact-card',
  'main .cta-panel',
  'main .board-card',
  'main .contact-info-card',
  'main .contact-form-card',
  'main .placeholder-note',
].join(', ');

export function PageTextReveal() {
  const pathname = usePathname();

  useEffect(() => {
    // Keep /console admin and direct CMS edit preview completely instant.
    if (pathname === '/console' || pathname.startsWith('/console/')) return;
    if (document.documentElement.dataset.cmsEditMode === 'true') return;

    const prefersReduced =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const elements = Array.from(
      document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR)
    ).filter((el) => !el.closest('#home')); // Hero already has its own staggered entrance.

    if (elements.length === 0) return;

    if (prefersReduced || !('IntersectionObserver' in window)) {
      elements.forEach((el) => {
        el.classList.add('text-pop', 'is-popped');
      });
      return;
    }

    // Reset and prep pop-up targets for the current route
    elements.forEach((el) => {
      el.classList.remove('is-popped');
      el.classList.add('text-pop');
      el.style.transitionDelay = '';
    });

    const revealBatch = (batch: HTMLElement[]) => {
      batch.forEach((el, idx) => {
        el.style.transitionDelay = `${Math.min(idx * 55, 330)}ms`;
        // Trigger smooth entrance on the next frame
        window.requestAnimationFrame(() => {
          el.classList.add('is-popped');
        });
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const visible: HTMLElement[] = [];
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLElement;
            visible.push(target);
            observer.unobserve(target);
          }
        });
        if (visible.length > 0) {
          revealBatch(visible);
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' }
    );

    const immediate: HTMLElement[] = [];
    elements.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight - 16) {
        immediate.push(el);
      } else {
        observer.observe(el);
      }
    });

    if (immediate.length > 0) {
      window.setTimeout(() => revealBatch(immediate), 30);
    }

    return () => {
      observer.disconnect();
    };
  }, [pathname]);

  return null;
}

