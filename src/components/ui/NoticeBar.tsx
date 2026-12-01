import { AnimatePresence, motion } from 'motion/react';
import { CloseIcon } from '../icons';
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
                <motion.div
                    key={notice.text}
                    className="notice-bar"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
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
                </motion.div>
            )}
        </AnimatePresence>
    );
}
