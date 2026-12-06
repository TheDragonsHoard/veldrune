import { AnimatePresence, m } from 'motion/react';
import { CloseIcon } from '../icons';
import { feedbackVariants } from '../../lib/motion';
import type { Notice } from '../../lib/useTimedNotice';
import { Alert } from './Alert';

interface NoticeBarProps {
    notice: Notice | null;
    onDismiss: () => void;
}

export function NoticeBar({ notice, onDismiss }: NoticeBarProps) {
    return (
        <AnimatePresence initial={false}>
            {notice && (
                <m.div
                    key={notice.text}
                    className="notice-bar"
                    /* The Alert already animates in; this only handles leaving */
                    initial={false}
                    variants={feedbackVariants}
                    animate="animate"
                    exit="exit"
                >
                    <Alert tone={notice.tone}>
            <span className="notice-bar__content">
              <span>{notice.text}</span>
              <button
                  type="button"
                  className="notice-bar__dismiss"
                  aria-label="Dismiss message"
                  onClick={onDismiss}
              >
                <CloseIcon />
              </button>
            </span>
                    </Alert>
                </m.div>
            )}
        </AnimatePresence>
    );
}
