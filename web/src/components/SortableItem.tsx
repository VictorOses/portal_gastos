import React from 'react';
import { GripVertical } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';

interface SortableItemProps<T> {
  value: T;
  label: string;
  /** Recebe a alça de arrasto para posicionar onde quiser */
  children: (handle: React.ReactNode) => React.ReactNode;
}

/** Item de um Reorder.Group que só é arrastado pela alça (o resto continua clicável) */
export function SortableItem<T>({ value, label, children }: SortableItemProps<T>) {
  const controls = useDragControls();

  const handle = (
    <button
      type="button"
      aria-label={`Arrastar ${label} para reordenar (ou use Personalizar)`}
      title="Arraste para reordenar"
      onPointerDown={e => controls.start(e)}
      style={{ touchAction: 'none' }}
      className="flex items-center justify-center w-11 shrink-0 text-gray-400 hover:text-white cursor-grab active:cursor-grabbing"
    >
      <GripVertical className="w-4 h-4" aria-hidden="true" />
    </button>
  );

  return (
    <Reorder.Item value={value} dragListener={false} dragControls={controls} as="div" className="relative">
      {children(handle)}
    </Reorder.Item>
  );
}
