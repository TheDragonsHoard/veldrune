import { useState } from 'react';
import { motion } from 'motion/react';
import { Crest } from './components/brand';
import { Button } from './components/ui';
import { staggerContainer, staggerItem } from './lib/motion';

export default function App() {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function handlePrimary() {
    setWorking(true);
    setMessage(null);
    window.setTimeout(() => {
      setWorking(false);
      setMessage('Primary action complete.');
    }, 2000);
  }

  return (
      <main className="container">
        <motion.div
            className="stack stack--xl"
            variants={staggerContainer}
            initial="initial"
            animate="animate"
        >
          <motion.div variants={staggerItem}>
            <Crest />
          </motion.div>

          <motion.header className="page-heading center" variants={staggerItem}>
            <p className="eyebrow">Intelligent Stewardship</p>
            <h1>Everything in its place</h1>
            <p className="muted">Everything connected.</p>
          </motion.header>

          <motion.div className="divider" variants={staggerItem}>
            <span>✦</span>
          </motion.div>

          <motion.div className="grid-auto" variants={staggerItem}>
            <div className="card card--elevated">
              <h3>Households</h3>
              <p className="muted">Your home, however it's arranged.</p>
            </div>
            <div className="card card--elevated">
              <h3>Stewardship</h3>
              <p className="muted">Calendars, chores, and bills in one place.</p>
            </div>
            <div className="card card--elevated">
              <h3>Connected</h3>
              <p className="muted">Shared lists and projects, always in sync.</p>
            </div>
          </motion.div>

          <motion.div className="stack" variants={staggerItem}>
            <div className="row">
              <Button onClick={handlePrimary} loading={working}>
                Primary action
              </Button>
              <Button variant="secondary" onClick={() => setMessage('Secondary clicked.')}>
                Secondary
              </Button>
              <Button variant="ghost" onClick={() => setMessage('Ghost clicked.')}>
                Ghost
              </Button>
            </div>

            {message && (
                <motion.div
                    className="alert alert--success"
                    role="status"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                >
                  {message}
                </motion.div>
            )}
          </motion.div>
        </motion.div>
      </main>
  );
}
