import { m, type HTMLMotionProps } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { feedbackTransition, pressIcon, spinTransition } from '../../lib/motion';

export interface IconButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
    /** Required: icon-only buttons need a name for screen readers and tooltips. */
    label: string;
    icon: ReactNode;
    spinning?: boolean;
    size?: 'sm' | 'md';
}

export function IconButton({
                               label,
                               icon,
                               spinning = false,
                               size = 'md',
                               className,
                               disabled,
                               type = 'button',
                               ...props
                           }: IconButtonProps) {
    return (
        <m.button
            type={type}
            aria-label={label}
            title={label}
            disabled={disabled}
            className={cn('icon-btn', `icon-btn--${size}`, className)}
            whileHover={{ scale: 1.05 }}
            whileTap={pressIcon}
            transition={feedbackTransition}
            {...props}
        >
            <m.span
                className="icon-btn__glyph"
                animate={spinning ? { rotate: 360 } : { rotate: 0 }}
                transition={spinning ? spinTransition : feedbackTransition}
            >
                {icon}
            </m.span>
        </m.button>
    );
}
