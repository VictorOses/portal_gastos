import React, { useId, useState } from 'react';
import { Plus, Loader2, Tag as TagIcon } from 'lucide-react';
import { cn } from '../lib/utils';
import { Tag } from '../types';

interface TagPickerProps {
  /** Todas as tags (as excluídas só aparecem se forem a escolhida) */
  tags: Tag[];
  /** '' = sem tag */
  value: string;
  onChange: (tagId: string) => void;
  /** Cria a tag e devolve (null se deu erro, já avisado) */
  onCreate: (name: string) => Promise<Tag | null>;
}

const chipClass = "inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full border text-xs font-medium cursor-pointer transition-colors";

/** Escolha de uma tag (ou nenhuma), com opção de criar uma nova na hora */
export function TagPicker({ tags, value, onChange, onCreate }: TagPickerProps) {
  const groupName = useId();
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const options = tags.filter(t => t.active || t.id === value);

  const create = async () => {
    if (!newName.trim() || isSaving) return;
    setIsSaving(true);
    const created = await onCreate(newName.trim());
    setIsSaving(false);
    if (created) {
      onChange(created.id);
      setNewName('');
      setIsCreating(false);
    }
  };

  const renderOption = (id: string, label: React.ReactNode) => (
    <label
      key={id || 'none'}
      className={cn(
        chipClass,
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-yellow-400/60",
        value === id
          ? "border-white/60 bg-white/10 text-white"
          : "border-[#333] text-gray-400 hover:text-white hover:border-[#4a4a4a]"
      )}
    >
      <input
        type="radio"
        name={groupName}
        value={id}
        checked={value === id}
        onChange={() => onChange(id)}
        className="sr-only"
      />
      {label}
    </label>
  );

  return (
    <fieldset>
      <legend className="block text-[11px] text-gray-400 font-bold uppercase mb-1">Tag</legend>
      <div className="flex flex-wrap gap-1.5">
        {renderOption('', 'Sem tag')}
        {options.map(t => renderOption(t.id, (
          <>
            <TagIcon className="w-3 h-3" aria-hidden="true" />
            {t.name}
            {!t.active && <span className="text-gray-500">(excluída)</span>}
          </>
        )))}

        {isCreating ? (
          <span className="inline-flex items-center gap-1">
            <input
              autoFocus
              aria-label="Nome da nova tag"
              placeholder="Nova tag"
              maxLength={30}
              className="w-32 min-h-[36px] bg-[#0a0a0a] border border-[#262626] rounded-full px-3 text-xs focus:outline-none focus:border-white/30"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => {
                // Enter cria a tag sem enviar o formulário do lançamento; Esc só cancela a criação
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void create();
                }
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setIsCreating(false);
                }
              }}
            />
            <button
              type="button"
              onClick={() => void create()}
              disabled={isSaving || !newName.trim()}
              className="min-h-[36px] px-3 rounded-full bg-white text-black text-xs font-bold disabled:opacity-50 flex items-center gap-1"
            >
              {isSaving && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
              Criar
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className={cn(chipClass, "border-dashed border-[#333] text-gray-400 hover:text-white hover:border-gray-500")}
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            Nova tag
          </button>
        )}
      </div>
    </fieldset>
  );
}
