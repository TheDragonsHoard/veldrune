import { m, type HTMLMotionProps } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { feedbackTransition, hoverLift, press } from '../../lib/motion';
import { Spinner } from './Spinner';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
    children?: ReactNode;
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: 'sm' | 'md' | 'lg';
    loading?: boolean;
    fullWidth?: boolean;
}

export function Button({
                           variant = 'primary',
                           size = 'md',
                           loading = false,
                           fullWidth = false,
                           className,
                           children,
                           disabled,
                           type = 'button',
                           ...props
                       }: ButtonProps) {
    return (
        <m.button
            type={type}
            disabled={disabled || loading}
            className={cn(
                'btn',
                `btn--${variant}`,
                `btn--${size}`,
                fullWidth && 'btn--block',
                className,
            )}
            whileHover={hoverLift}
            whileTap={press}
            transition={feedbackTransition}
            {...props}
        >
            {loading && <Spinner size="sm" />}
            <span>{children}</span>
        </m.button>
    );
}
