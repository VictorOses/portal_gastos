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
  label?: string;
  /** Texto da opção vazia (num item de grupo, vazio = vale a do grupo) */
  emptyLabel?: string;
}

const chipClass = "inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border text-xs font-medium cursor-pointer transition-colors";

/** Escolha de uma tag (ou nenhuma), com opção de criar uma nova na hora */
export function TagPicker({ tags, value, onChange, onCreate, label = 'Tag', emptyLabel = 'Sem tag' }: TagPickerProps) {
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
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/60",
        value === id
          ? "border-accent-solid bg-accent-solid text-on-accent"
          : "border-line text-soft hover:text-ink hover:border-edge"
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
      <legend className="block text-xs font-semibold text-soft mb-1.5">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {renderOption('', emptyLabel)}
        {options.map(t => renderOption(t.id, (
          <>
            <TagIcon className="w-3 h-3" aria-hidden="true" />
            {t.name}
            {!t.active && <span className="text-muted">(excluída)</span>}
          </>
        )))}

        {isCreating ? (
          <span className="inline-flex items-center gap-1">
            <input
              autoFocus
              aria-label="Nome da nova tag"
              placeholder="Nova tag"
              maxLength={30}
              className="w-32 min-h-[44px] bg-canvas border border-edge rounded-full px-3 text-xs focus:outline-none focus:border-accent"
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
              className="min-h-[44px] px-3 rounded-full bg-accent-solid text-on-accent text-xs font-bold disabled:opacity-50 flex items-center gap-1"
            >
              {isSaving && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
              Criar
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className={cn(chipClass, "border-dashed border-edge text-muted hover:text-ink hover:border-accent")}
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            Nova tag
          </button>
        )}
      </div>
    </fieldset>
  );
}
