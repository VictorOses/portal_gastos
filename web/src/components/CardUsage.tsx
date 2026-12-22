import { cn, formatCurrency } from '../lib/utils';
import { CreditCard } from '../types';

interface CardUsageProps {
  card: CreditCard;
  used: number;
}

/** "Fatura do mês" vs limit, with the percentage in text so meaning never depends on color alone */
export function CardUsage({ card, used }: CardUsageProps) {
  if (card.limit <= 0) {
    return (
      <p className="text-xs text-muted">
        Fatura do mês: <span className="font-bold text-ink">{formatCurrency(used)}</span> • sem limite cadastrado
      </p>
    );
  }

  const percent = (used / card.limit) * 100;
  const level = percent >= 90 ? 'critical' : percent >= 70 ? 'warning' : 'ok';

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted">
          Fatura do mês: <span className="font-bold text-ink">{formatCurrency(used)}</span> de {formatCurrency(card.limit)}
        </span>
        <span className={cn(
          "font-bold tabular-nums shrink-0",
          level === 'ok' && "text-soft",
          level === 'warning' && "text-warn",
          level === 'critical' && "text-bad",
        )}>
          {percent.toFixed(0)}%{level === 'critical' && ' • atenção'}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`Uso do limite do cartão ${card.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(Math.min(percent, 100))}
        className="h-1.5 bg-line rounded-full overflow-hidden"
      >
        <div
          className={cn(
            "h-full rounded-full transition-all",
            level === 'ok' && "bg-cat-credit",
            level === 'warning' && "bg-warn",
            level === 'critical' && "bg-bad",
          )}
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </div>
    </div>
  );
}
