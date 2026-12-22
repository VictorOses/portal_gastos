import React, { useEffect, useRef, useState } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import { cn } from '../lib/utils';

/** Tempo segurando até os cards começarem a tremer (o mesmo do iPhone) */
const HOLD_MS = 500;
/** Mexeu mais que isto antes do tempo: é rolagem, não é "segurar" */
const MOVE_TOLERANCE = 10;

interface SortableItemProps<T> {
  value: T;
  /** Posição na lista: só desencontra o tremor de um card para o outro */
  index: number;
  /** Modo de organizar ligado: o card treme e pode ser arrastado */
  arranging: boolean;
  /** Segurou o cabeçalho (elemento marcado com data-hold) */
  onHold: () => void;
  /** Se os cards já estão recolhidos, dá para arrastar sem soltar o dedo */
  canDragOnHold: boolean;
  children: React.ReactNode;
}

/** Item de um Reorder.Group que se move como os ícones do iPhone: segurar, tremer, arrastar */
export function SortableItem<T>({ value, index, arranging, onHold, canDragOnHold, children }: SortableItemProps<T>) {
  const controls = useDragControls();
  const ref = useRef<HTMLDivElement>(null);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  // Vale já no instante em que o tempo de segurar termina, antes de a tela redesenhar
  const lockScroll = useRef(arranging);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => { lockScroll.current = arranging; }, [arranging]);

  const cancelHold = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => cancelHold, []);

  // O React registra touchmove como passivo; só um ouvinte direto consegue impedir a rolagem da página
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onTouchMove = (e: TouchEvent) => {
      if (lockScroll.current && e.cancelable) e.preventDefault();
    };
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => element.removeEventListener('touchmove', onTouchMove);
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return;
    if (arranging) {
      controls.start(e);
      return;
    }
    if (!(e.target as Element).closest('[data-hold]')) return;
    const start = e.nativeEvent;
    cancelHold();
    hold.current = {
      x: e.clientX,
      y: e.clientY,
      timer: window.setTimeout(() => {
        lockScroll.current = true;
        onHold();
        if (canDragOnHold) controls.start(start);
      }, HOLD_MS),
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > MOVE_TOLERANCE) cancelHold();
  };

  return (
    <Reorder.Item
      ref={ref}
      value={value}
      as="div"
      dragListener={false}
      dragControls={controls}
      onDragStart={() => setIsDragging(true)}
      onDragEnd={() => setIsDragging(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      // No Android, segurar abriria o menu do navegador
      onContextMenu={(e: React.MouseEvent) => { if (hold.current || arranging) e.preventDefault(); }}
      data-sortable
      style={{ touchAction: arranging ? 'none' : undefined }}
      className={cn("relative rounded-2xl", arranging && "select-none cursor-grab active:cursor-grabbing")}
    >
      <div
        // Durante a organização, os botões do card não respondem
        inert={arranging}
        className={cn("rounded-2xl transition-[transform,box-shadow] duration-150", arranging && "arranging", isDragging && "arranging-held shadow-2xl")}
        style={{ animationDelay: `${(index % 3) * -90}ms` }}
      >
        {children}
      </div>
    </Reorder.Item>
  );
}
