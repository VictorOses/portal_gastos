import { useEffect, useRef } from 'react';
import { useMotionValue, useSpring, useTransform, motion } from 'motion/react';
import { formatCurrency } from '../lib/utils';

interface AnimatedNumberProps {
  value: number;
  mask?: boolean;
}

/** Valor em dinheiro que "conta" suavemente até o número novo, em vez de trocar seco */
export function AnimatedNumber({ value, mask }: AnimatedNumberProps) {
  const motionValue = useMotionValue(value);
  const spring = useSpring(motionValue, { stiffness: 220, damping: 30, restDelta: 0.5 });
  const display = useTransform(spring, v => formatCurrency(v));
  const isFirstRender = useRef(true);

  useEffect(() => {
    // Primeira carga já nasce com o valor certo (useMotionValue(value)); só anima nas trocas seguintes
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    motionValue.set(value);
  }, [value, motionValue]);

  if (mask) return <span>••••••</span>;
  return <motion.span>{display}</motion.span>;
}
