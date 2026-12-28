import { AnimatePresence, motion } from 'framer-motion'
import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'

export type EntryStepKey = 'mawb' | 'shipment' | 'charges' | 'save'

export interface EntryStep {
  key: EntryStepKey
  label: string
  done: boolean
}

interface Props {
  steps: EntryStep[]
  active: EntryStepKey
  onStepClick: (key: EntryStepKey) => void
  onSave: () => void
  saveDisabled: boolean
}

/** Sticky progress nav for /entry. Purely derived from form/page state — nothing here is
 * stored. Steps before "save" scroll-and-focus their section; "save" saves. */
export function EntryStepper({ steps, active, onStepClick, onSave, saveDisabled }: Props) {
  const doneCount = steps.filter((s) => s.done).length
  // "Save" isn't a state that becomes done, it's an action that's ready once the rest are.
  const readyToSave = steps.filter((s) => s.key !== 'save').every((s) => s.done) && !saveDisabled

  return (
    <nav
      aria-label="Entry progress"
      className="sticky top-0 z-10 -mx-6 mb-4 border-b border-border bg-surface/90 px-6 py-3 backdrop-blur"
    >
      <div className="relative flex items-center">
        <div className="absolute top-1/2 right-0 left-0 h-0.5 -translate-y-1/2 bg-border" />
        <motion.div
          className="absolute top-1/2 left-0 h-0.5 -translate-y-1/2 bg-primary"
          initial={false}
          animate={{ width: `${(doneCount / steps.length) * 100}%` }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        />

        <div className="relative flex w-full justify-between">
          {steps.map((step) => {
            const isActive = step.key === active
            const isSave = step.key === 'save'
            const filled = isSave ? readyToSave : step.done
            const pulsing = isSave ? readyToSave : isActive && !step.done
            return (
              <button
                key={step.key}
                type="button"
                aria-current={isActive ? 'step' : undefined}
                disabled={isSave && saveDisabled}
                onClick={() => (isSave ? onSave() : onStepClick(step.key))}
                className="flex flex-col items-center gap-1.5 bg-surface px-2 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <motion.span
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-semibold',
                    filled
                      ? 'border-primary bg-primary text-primary-foreground'
                      : isActive
                        ? 'border-primary text-text'
                        : 'border-border text-text-muted',
                  )}
                  animate={pulsing ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                  transition={{ duration: 1.4, repeat: pulsing ? Infinity : 0 }}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {filled ? (
                      <motion.span
                        key="check"
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0, opacity: 0 }}
                      >
                        <Check size={14} />
                      </motion.span>
                    ) : (
                      <motion.span key="dot">{steps.indexOf(step) + 1}</motion.span>
                    )}
                  </AnimatePresence>
                </motion.span>
                <span
                  className={cn(
                    'text-xs font-medium',
                    isActive ? 'text-text' : 'text-text-muted',
                  )}
                >
                  {step.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
