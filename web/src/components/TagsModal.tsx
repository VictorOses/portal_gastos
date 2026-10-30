import React, { useState } from 'react';
import { Plus, Pencil, Trash2, X, Loader2, Check, Tag as TagIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useModal } from '../hooks/useModal';
import { Tag } from '../types';

interface TagsModalProps {
  isOpen: boolean;
  onClose: () => void;
  tags: Tag[];
  /** Resolvem true quando salvou */
  onAdd: (name: string) => Promise<boolean>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onRemove: (id: string) => void;
}

const inputClass = "w-full bg-[#0a0a0a] border border-[#262626] rounded-xl px-4 py-2.5 text-sm placeholder:text-gray-500 focus:outline-none focus:border-white/30";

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
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/80 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tags-modal-title"
            aria-describedby="tags-modal-desc"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="w-full sm:max-w-md max-h-[92vh] flex flex-col bg-[#141414] border border-[#262626] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3 border-b border-[#262626] shrink-0">
              <div>
                <h2 id="tags-modal-title" className="text-lg font-bold font-display">Tags</h2>
                <p id="tags-modal-desc" className="text-sm text-gray-400 mt-1">
                  Marque cada compra com uma tag (ex.: Mercado, Transporte). Excluir uma tag não mexe nos lançamentos que já a usam.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="p-2.5 -mr-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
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
                  className="shrink-0 flex items-center gap-2 bg-yellow-400 hover:bg-yellow-300 disabled:opacity-50 text-black text-sm font-bold px-4 rounded-xl transition-colors"
                >
                  {isAdding ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
                  Criar
                </button>
              </form>

              <ul className="space-y-1" aria-label="Suas tags">
                {activeTags.map(tag => (
                  <li key={tag.id} className="group flex items-center gap-2 min-h-[48px] px-3 rounded-xl hover:bg-[#1a1a1a]">
                    {editing?.id === tag.id ? (
                      <form onSubmit={handleRename} noValidate className="flex items-center gap-2 flex-1">
                        <label htmlFor={`rename-${tag.id}`} className="sr-only">Novo nome para {tag.name}</label>
                        <input
                          id={`rename-${tag.id}`}
                          autoFocus
                          maxLength={30}
                          className="flex-1 bg-[#0a0a0a] border border-[#262626] rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-white/30"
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
                          className="p-2 rounded-lg text-gray-300 hover:text-white hover:bg-white/10"
                        >
                          {isRenaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          aria-label="Cancelar"
                          className="p-2 rounded-lg text-gray-500 hover:text-white hover:bg-white/10"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <TagIcon className="w-4 h-4 text-gray-400 shrink-0" aria-hidden="true" />
                        <span className="flex-1 text-sm truncate">{tag.name}</span>
                        <button
                          type="button"
                          onClick={() => setEditing({ id: tag.id, name: tag.name })}
                          aria-label={`Renomear tag ${tag.name}`}
                          title="Renomear"
                          className="p-2 rounded-lg text-gray-500 hover:text-white hover:bg-white/10 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(tag.id)}
                          aria-label={`Excluir tag ${tag.name}`}
                          title="Excluir"
                          className="p-2 rounded-lg text-gray-500 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </li>
                ))}
                {activeTags.length === 0 && (
                  <li className="text-center text-gray-400 text-xs py-8">Nenhuma tag ainda. Crie a primeira acima.</li>
                )}
              </ul>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
