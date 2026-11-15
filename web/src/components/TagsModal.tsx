import React, { useState } from 'react';
import { Plus, Pencil, Trash2, X, Loader2, Check, Tag as TagIcon } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { Tag } from '../types';
import { ModalShell } from './ModalShell';

interface TagsModalProps {
  isOpen: boolean;
  onClose: () => void;
  tags: Tag[];
  /** Resolvem true quando salvou */
  onAdd: (name: string) => Promise<boolean>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onRemove: (id: string) => void;
}

const inputClass = "w-full min-h-[44px] bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const iconButtonClass = "w-11 h-11 flex items-center justify-center rounded-xl text-gray-300 hover:text-white hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

export function TagsModal({ isOpen, onClose, tags, onAdd, onRename, onRemove }: TagsModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [newName, setNewName] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);

  const activeTags = tags.filter(t => t.active);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || isAdding) return;
    setIsAdding(true);
    const saved = await onAdd(newName.trim());
    setIsAdding(false);
    if (saved) setNewName('');
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim() || isRenaming) return;
    setIsRenaming(true);
    const saved = await onRename(editing.id, editing.name.trim());
    setIsRenaming(false);
    if (saved) setEditing(null);
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="tags-modal-title"
      title="Tags"
      description="Marque cada compra com uma tag (ex.: Mercado, Transporte). Excluir uma tag não mexe nos lançamentos que já a usam."
      descriptionId="tags-modal-desc"
      icon={TagIcon}
    >
      <div className="p-6 space-y-4">
        <form onSubmit={handleAdd} noValidate className="flex gap-2">
          <label htmlFor="new-tag-name" className="sr-only">Nome da nova tag</label>
          <input
            id="new-tag-name"
            autoFocus
            maxLength={30}
            placeholder="Nova tag (ex.: Viagem)"
            className={inputClass}
            value={newName}
            onChange={e => setNewName(e.target.value)}
          />
          <button
            type="submit"
            disabled={isAdding || !newName.trim()}
            className="shrink-0 min-h-[44px] flex items-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-50 text-white text-sm font-bold px-4 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {isAdding ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
            Criar
          </button>
        </form>

        <ul className="space-y-1" aria-label="Suas tags">
          {activeTags.map(tag => (
            <li key={tag.id} className="flex items-center gap-2 min-h-[52px] pl-3 pr-1 rounded-xl hover:bg-raised">
              {editing?.id === tag.id ? (
                <form onSubmit={handleRename} noValidate className="flex items-center gap-2 flex-1 py-1">
                  <label htmlFor={`rename-${tag.id}`} className="sr-only">Novo nome para {tag.name}</label>
                  <input
                    id={`rename-${tag.id}`}
                    autoFocus
                    maxLength={30}
                    className="flex-1 min-h-[44px] bg-canvas border border-line rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-accent"
                    value={editing.name}
                    onChange={e => setEditing({ id: tag.id, name: e.target.value })}
                    onKeyDown={e => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setEditing(null);
                      }
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isRenaming}
                    aria-label="Salvar nome"
                    className={iconButtonClass}
                  >
                    {isRenaming ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Check className="w-4 h-4" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    aria-label="Cancelar"
                    className={iconButtonClass}
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <>
                  <span className="w-7 h-7 rounded-lg bg-accent/15 text-accent-soft flex items-center justify-center shrink-0" aria-hidden="true">
                    <TagIcon className="w-3.5 h-3.5" />
                  </span>
                  <span className="flex-1 text-sm font-medium truncate">{tag.name}</span>
                  <button
                    type="button"
                    onClick={() => setEditing({ id: tag.id, name: tag.name })}
                    aria-label={`Renomear tag ${tag.name}`}
                    title="Renomear"
                    className={iconButtonClass}
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(tag.id)}
                    aria-label={`Excluir tag ${tag.name}`}
                    title="Excluir"
                    className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-300 hover:text-rose-300 hover:bg-rose-500/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </li>
          ))}
          {activeTags.length === 0 && (
            <li className="text-center text-gray-400 text-sm py-8">Nenhuma tag ainda. Crie a primeira acima.</li>
          )}
        </ul>
      </div>
    </ModalShell>
  );
}
