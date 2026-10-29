/**
 * The three entrance wrappers the ported prediction components import from
 * `@/components/goaledge/animations`.
 *
 * That module was never uploaded, so the components could not compile. This is
 * a thin adapter over `motion/react`, which this app already depends on — the
 * components only ever use these as pass-through wrappers around children, so
 * nothing about their layout depends on the implementation.
 *
 * `StaggerContainer` / `StaggerItem` are the pair that matter: the container
 * publishes a stagger, and each item reads it. They must therefore stay in the
 * same tree, which they do everywhere they are used.
 */
import type { ReactNode } from 'react';
import { motion, useReducedMotion, type Variants } from 'motion/react';

interface FadeInProps {
  children: ReactNode;
  className?: string;
  /** Seconds; matches the `delay` prop the components pass. */
  delay?: number;
  /** Pixels of travel before settling. */
  y?: number;
}

/**
 * Fade and rise into place on mount.
 *
 * Animates on mount rather than on scroll: `whileInView` needs an
 * IntersectionObserver, which jsdom does not implement, so every test that
 * rendered this surface threw before asserting anything. Entrance is a nicety —
 * it must never be a prerequisite for the content existing.
 *
 * Respects `prefers-reduced-motion`: the wrapper still renders, it just arrives
 * without travel, so nothing is hidden from users who opt out of animation.
 */
export function FadeIn({ children, className, delay = 0, y = 16 }: FadeInProps) {
  const reduce = useReducedMotion();

  if (reduce) return <div className={className}>{children}</div>;

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

const containerVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
};

interface StaggerContainerProps {
  children: ReactNode;
  className?: string;
  /** Seconds between children; the listing passes 0.08. */
  staggerDelay?: number;
}

/** Publishes a stagger to the `StaggerItem`s inside it. */
export function StaggerContainer({ children, className, staggerDelay }: StaggerContainerProps) {
  const reduce = useReducedMotion();
  const variants: Variants = staggerDelay
    ? { hidden: {}, show: { transition: { staggerChildren: staggerDelay } } }
    : containerVariants;

  if (reduce) return <div className={className}>{children}</div>;

  return (
    <motion.div
      className={className}
      variants={variants}
      initial="hidden"
      animate="show"
    >
      {children}
    </motion.div>
  );
}

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' } },
};

interface StaggerItemProps {
  children: ReactNode;
  className?: string;
}

/** One child of a `StaggerContainer`. */
export function StaggerItem({ children, className }: StaggerItemProps) {
  const reduce = useReducedMotion();

  if (reduce) return <div className={className}>{children}</div>;

  return (
    <motion.div className={className} variants={itemVariants}>
      {children}
    </motion.div>
  );
}
