/**
 * The animation features motion needs: animations, variants, exit animations, and
 * hover and tap. main.tsx loads this file after the first page is up (LazyMotion),
 * so it isn't part of the first download. Add domMax here if drag or layout
 * animations are ever needed.
 */
export { domAnimation as default } from 'motion/react';
