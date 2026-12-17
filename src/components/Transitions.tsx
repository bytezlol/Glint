import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";

export function PageTransition({ page, children, className }: { page: string; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      <motion.div
        key={page}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, pointerEvents: "auto" }}
        exit={{ opacity: 0, y: -3, pointerEvents: "none", transition: { duration: 0.1 } }}
        transition={{ duration: 0.22, ease: [0.2, 0.78, 0.28, 1] }}
        className={`absolute inset-0 ${className ?? ""}`}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function SelectionHighlight({ id }: { id: string }) {
  return (
    <motion.span
      layoutId={id}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-white/[0.1]"
      transition={{ type: "spring", duration: 0.31, bounce: 0.09 }}
    />
  );
}
