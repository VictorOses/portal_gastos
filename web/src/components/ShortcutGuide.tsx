import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import {
  AlarmClock, ArrowRight, Bell, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Copy, Landmark, Link2, List, Mail,
  MapPin, MessageCircle, Smartphone, Wallet, Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { AppIcon, AppScreen, Blue, CardTitle, Cell, Group, IosSwitch, LockScreen, NotificationBanner, Slot } from './IphoneScreen';

interface ShortcutGuideProps {
  /** Endereço que o atalho chama */
  endpoint: string;
  /** Chave recém-gerada: só existe até fechar a janela */
  newKey: string | null;
  /** Começo da chave ativa, para reconhecê-la no desenho */
  keyPrefix?: string;
}

const HEADER_NAME = 'X-Chave-Captura';
const FIELD_NAME = 'texto';
const PLACE_FIELD_NAME = 'local';

const focusClass = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70';
const navClass = cn('min-h-[48px] rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98]', focusClass);

/** Valor para colar no atalho, com o botão de copiar ao lado */
function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  };

  return (
    <div className="flex items-center gap-2 rounded-xl border border-line bg-surface pl-3 pr-1 py-1">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{label}</p>
        <p className="font-mono text-xs text-ink break-all select-all">{value}</p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copiar ${label.toLowerCase()}`}
        className={cn(
          'shrink-0 min-h-[44px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors',
          copied ? 'bg-ok/15 text-ok' : 'bg-accent/15 text-accent hover:bg-accent/25',
          focusClass,
        )}
      >
        {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
        <span aria-live="polite">{copied ? 'Copiado' : 'Copiar'}</span>
      </button>
    </div>
  );
}

interface GuideStep {
  title: string;
  text: ReactNode;
  screen: ReactNode;
  /** O que copiar neste passo */
  fields?: ReactNode;
}

/** Passo a passo do atalho do iPhone: um passo por vez, com o desenho da tela e o que copiar em cada um */
export function ShortcutGuide({ endpoint, newKey, keyPrefix }: ShortcutGuideProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [{ index, direction }, setPosition] = useState({ index: 0, direction: 1 });

  const drawnKey = newKey ? `${newKey.slice(0, 8)}…` : keyPrefix ? `${keyPrefix}…` : 'sua chave';

  const shortcutIcon = <AppIcon small icon={Wallet} className="bg-accent-solid" />;
  const triggerIcon = <AppIcon small icon={Bell} className="bg-ios-red" />;
  const actionIcon = <AppIcon small icon={Link2} className="bg-ios-green" />;

  const steps: GuideStep[] = [
    {
      title: 'Crie a automação',
      text: <>No app <strong>Atalhos</strong>, vá em <strong>Automação → +</strong> e escolha <strong>Quando eu receber uma notificação do app</strong>. Selecione o app do seu banco.</>,
      screen: (
        <AppScreen title="Nova automação">
          <Group>
            <Cell icon={<AppIcon small icon={Clock} className="bg-ios-orange" />}>Hora do dia</Cell>
            <Cell icon={<AppIcon small icon={AlarmClock} className="bg-ios-orange" />}>Alarme</Cell>
            <Cell icon={<AppIcon small icon={Mail} className="bg-ios-blue" />}>E-mail</Cell>
            <Cell icon={<AppIcon small icon={MessageCircle} className="bg-ios-green" />}>Mensagem</Cell>
            <Cell tap icon={<AppIcon small icon={Bell} className="bg-ios-red" />} value={<ChevronRight className="w-4 h-4 text-ios-label2" />}>
              <span className="font-semibold">Notificação</span>
            </Cell>
          </Group>
        </AppScreen>
      ),
    },
    {
      title: 'Filtre só as compras',
      text: <>Toque em <strong>Adicionar Filtro</strong> e use o corpo da notificação contendo <strong>compra</strong> e <strong>aprovada</strong>. Assim, promoções e códigos não viram aviso.</>,
      screen: (
        <AppScreen title="Avisar compras" icon={shortcutIcon}>
          <Group>
            <CardTitle icon={triggerIcon}>Quando eu receber uma notificação de <Slot>Seu banco</Slot></CardTitle>
            <Cell value={<Slot>compra</Slot>}>Corpo <Blue>contém</Blue></Cell>
            <Cell value={<Slot>aprovada</Slot>}>Corpo <Blue>contém</Blue></Cell>
            <Cell tap><Blue>Adicionar Filtro</Blue></Cell>
          </Group>
        </AppScreen>
      ),
    },
    {
      title: 'Diga para onde enviar',
      text: <>Adicione a ação <strong>Obter Conteúdo de URL</strong>, cole o endereço abaixo e troque o método para <strong>POST</strong>.</>,
      fields: <CopyField label="Endereço" value={endpoint} />,
      screen: (
        <AppScreen title="Avisar compras" icon={shortcutIcon}>
          <Group>
            <CardTitle icon={actionIcon}>Obter conteúdo de <Slot breaks>{endpoint.replace(/^https?:\/\//, '')}</Slot></CardTitle>
            <Cell tap value={<Blue>POST</Blue>}>Método</Cell>
            <Cell value={<ChevronRight className="w-4 h-4 text-ios-label2" />}>Cabeçalhos</Cell>
            <Cell value={<Blue>JSON</Blue>}>Corpo da Solicitação</Cell>
          </Group>
        </AppScreen>
      ),
    },
    {
      title: 'Coloque a sua chave',
      text: <>Em <strong>Cabeçalhos</strong>, adicione um item com o nome abaixo e a sua chave como valor.</>,
      fields: (
        <>
          <CopyField label="Nome do cabeçalho" value={HEADER_NAME} />
          {newKey
            ? <CopyField label="Sua chave" value={newKey} />
            : (
              <p className="rounded-xl border border-warn/40 bg-warn/5 px-3 py-2.5 text-xs text-warn">
                {keyPrefix
                  ? 'A chave só aparece quando é gerada. Se você não a guardou, gere uma nova no começo desta janela.'
                  : 'Gere a sua chave no começo desta janela: ela aparece aqui para copiar.'}
              </p>
            )}
        </>
      ),
      screen: (
        <AppScreen title="Avisar compras" icon={shortcutIcon}>
          <Group>
            <CardTitle icon={actionIcon}>Obter conteúdo de <Slot>URL</Slot></CardTitle>
            <Cell value={<Blue>POST</Blue>}>Método</Cell>
            <Cell value={<ChevronDown className="w-4 h-4 text-ios-label2" />}>Cabeçalhos</Cell>
            <Cell tap value={<span className="text-ios-label2 truncate max-w-[88px]">{drawnKey}</span>}>
              <span className="font-semibold whitespace-nowrap">{HEADER_NAME}</span>
            </Cell>
            <Cell><Blue>Adicionar novo cabeçalho</Blue></Cell>
          </Group>
        </AppScreen>
      ),
    },
    {
      title: 'Envie o texto do aviso',
      text: <>Em <strong>Corpo da Solicitação</strong>, escolha <strong>JSON</strong>. Adicione um campo de texto com o nome abaixo e, no valor, a variável <strong>Corpo</strong> da notificação.</>,
      fields: <CopyField label="Nome do campo" value={FIELD_NAME} />,
      screen: (
        <AppScreen title="Avisar compras" icon={shortcutIcon}>
          <Group>
            <CardTitle icon={actionIcon}>Obter conteúdo de <Slot>URL</Slot></CardTitle>
            <Cell value={<Blue>JSON</Blue>}>Corpo da Solicitação</Cell>
            <Cell
              tap
              value={(
                <span className="flex items-center gap-1 rounded-lg bg-ios-blue/15 text-ios-blue px-2 py-1 font-medium">
                  <Bell className="w-3.5 h-3.5" /> Corpo
                </span>
              )}
            >
              <span className="font-semibold">{FIELD_NAME}</span>
            </Cell>
            <Cell><Blue>Adicionar novo campo</Blue></Cell>
          </Group>
        </AppScreen>
      ),
    },
    {
      // O aviso vai antes: se a localização falhar, o atalho para, mas a compra já chegou (a API junta os dois envios)
      title: 'Guarde o local (opcional)',
      text: (
        <>
          No fim do atalho, adicione <strong>Obter Localização Atual</strong> e, depois dela, uma cópia da ação que envia o aviso (toque e segure para
          duplicar, ou crie outra igual). Na cópia, adicione mais um campo de texto, com o nome abaixo e a variável <strong>Localização Atual</strong>.
        </>
      ),
      fields: <CopyField label="Nome do campo" value={PLACE_FIELD_NAME} />,
      screen: (
        <AppScreen title="Avisar compras" icon={shortcutIcon}>
          <Group>
            <CardTitle icon={<AppIcon small icon={MapPin} className="bg-ios-blue" />}>Obter localização atual</CardTitle>
          </Group>
          <Group>
            <CardTitle icon={actionIcon}>Obter conteúdo de <Slot>URL</Slot></CardTitle>
            <Cell
              value={(
                <span className="flex items-center gap-1 rounded-lg bg-ios-blue/15 text-ios-blue px-2 py-1 font-medium">
                  <Bell className="w-3.5 h-3.5" /> Corpo
                </span>
              )}
            >
              <span className="font-semibold">{FIELD_NAME}</span>
            </Cell>
            <Cell
              tap
              value={(
                <span className="flex items-center gap-1 rounded-lg bg-ios-blue/15 text-ios-blue px-2 py-1 font-medium whitespace-nowrap">
                  <MapPin className="w-3.5 h-3.5" /> Localização Atual
                </span>
              )}
            >
              <span className="font-semibold">{PLACE_FIELD_NAME}</span>
            </Cell>
          </Group>
        </AppScreen>
      ),
    },
    {
      title: 'Deixe no automático',
      text: <>Deixe <strong>Automação</strong> ligada, <strong>Notificar</strong> desligado e salve. Se aparecer a opção <strong>Executar imediatamente</strong>, marque também. Se usar o local, toque em <strong>▶</strong> uma vez e escolha <strong>Permitir Sempre</strong> no que o iPhone perguntar.</>,
      screen: (
        <AppScreen title="Avisar compras" icon={shortcutIcon} done>
          <Group>
            <CardTitle icon={triggerIcon}>Quando eu receber uma notificação de <Slot>Seu banco</Slot></CardTitle>
            <Cell value={<Blue>2 filtros</Blue>}>Filtros</Cell>
            <Cell value={<IosSwitch on />}>Automação</Cell>
            <Cell value={<IosSwitch on={false} />}>Notificar</Cell>
          </Group>
        </AppScreen>
      ),
    },
    {
      title: 'Veja como fica',
      text: <>Na próxima compra, o aviso do banco aparece no <strong>sino</strong> do Portal para você revisar. Só depois ela conta no mês. Para receber também a notificação do Portal, ligue os avisos no fim desta janela.</>,
      screen: (
        <LockScreen date="Segunda-feira, 21 de dezembro" time="13:24">
          <NotificationBanner delay={0.3} title="Seu banco" when="agora" icon={<AppIcon icon={Landmark} className="bg-ios-orange" />}>
            Sua compra de R$ 18,50 em CAFÉ foi aprovada.
          </NotificationBanner>
          <NotificationBanner delay={1.2} title="✅ R$ 18,50 em Café" when="agora" icon={<AppIcon icon={Wallet} className="bg-accent-solid" />}>
            21/12 às 13:24 · toque para incluir
          </NotificationBanner>
        </LockScreen>
      ),
    },
  ];

  const last = steps.length - 1;
  const step = steps[index];

  const goTo = (next: number) => {
    if (next < 0 || next > last || next === index) return;
    setPosition({ index: next, direction: next > index ? 1 : -1 });
  };

  return (
    <section aria-labelledby="guide-title" className="rounded-2xl border border-line bg-canvas/60 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen(open => !open)}
        aria-expanded={isOpen}
        aria-controls="guide-body"
        className={cn('w-full p-4 text-left hover:bg-ink/5 transition-colors rounded-2xl', focusClass, 'focus-visible:ring-inset')}
      >
        <span className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span id="guide-title" className="block font-bold font-display">Como montar o atalho no iPhone</span>
            <span className="block text-xs text-muted mt-0.5">7 passos · iPhone com iOS 27 ou mais novo</span>
          </span>
          <ChevronDown className={cn('w-5 h-5 text-muted shrink-0 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
        </span>

        {/* O caminho do aviso, em uma linha */}
        <span aria-hidden="true" className="mt-3 flex items-center justify-between gap-1.5 text-xs text-soft">
          {[
            { icon: Landmark, label: 'Banco avisa' },
            { icon: Zap, label: 'Atalho envia' },
            { icon: Wallet, label: 'Você revisa' },
          ].map(({ icon: Icon, label }, i) => (
            <span key={label} className="contents">
              {i > 0 && <ArrowRight className="w-4 h-4 text-muted shrink-0" />}
              <span className="flex-1 flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface px-1 py-2.5 text-center">
                <Icon className="w-5 h-5 text-accent" />
                {label}
              </span>
            </span>
          ))}
        </span>
      </button>

      {isOpen && (
        <div id="guide-body" className="border-t border-line p-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold text-muted">
              {showAll ? 'Todos os passos' : index === last ? 'Resultado' : `Passo ${index + 1} de ${last}`}
            </p>
            <button
              type="button"
              onClick={() => setShowAll(all => !all)}
              className={cn('min-h-[44px] -my-3 px-2 -mr-2 rounded-lg text-xs font-bold text-accent flex items-center gap-1.5', focusClass)}
            >
              {showAll ? <Smartphone className="w-4 h-4" aria-hidden="true" /> : <List className="w-4 h-4" aria-hidden="true" />}
              {showAll ? 'Ver um por vez' : 'Ver em lista'}
            </button>
          </div>

          {showAll ? (
            <ol className="space-y-4">
              {steps.slice(0, last).map((item, i) => (
                <li key={item.title} className="flex gap-3">
                  <span aria-hidden="true" className="w-7 h-7 rounded-full bg-accent/15 text-accent text-xs font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                  <div className="min-w-0 flex-1 space-y-2">
                    <h5 className="font-bold">{item.title}</h5>
                    <p className="text-soft leading-relaxed">{item.text}</p>
                    {item.fields}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <>
              <div role="group" aria-label="Ir para um passo" className="flex gap-1.5 !-my-1">
                {steps.map((item, i) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => goTo(i)}
                    aria-label={i === last ? `Resultado: ${item.title}` : `Passo ${i + 1}: ${item.title}`}
                    aria-current={i === index ? 'step' : undefined}
                    className={cn('flex-1 h-11 flex items-center rounded-lg', focusClass)}
                  >
                    <span className="block w-full h-1.5 rounded-full bg-line overflow-hidden">
                      <span className={cn('block h-full rounded-full bg-accent transition-all duration-300', i <= index ? 'w-full' : 'w-0')} />
                    </span>
                  </button>
                ))}
              </div>

              <div className="overflow-hidden -mx-4 px-4">
                {/* Sem esperar o passo anterior sair: o conteúdo novo já aparece deslizando */}
                <motion.div
                  key={index}
                  initial={{ opacity: 0.25, x: direction * 32 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="space-y-4"
                >
                  {step.screen}
                  <div className="space-y-2 min-h-[128px]">
                    <h5 className="text-base font-bold font-display">{step.title}</h5>
                    <p className="text-soft leading-relaxed">{step.text}</p>
                    {step.fields}
                  </div>
                </motion.div>
              </div>

              <div className="flex gap-2">
                {index > 0 && (
                  <button type="button" onClick={() => goTo(index - 1)} className={cn(navClass, 'px-4 border border-line bg-raised hover:border-edge')}>
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Voltar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => (index === last ? setIsOpen(false) : goTo(index + 1))}
                  className={cn(navClass, 'flex-1 bg-accent-solid hover:bg-accent-solid-hover text-on-accent')}
                >
                  {index === last ? <>Concluir <Check className="w-4 h-4" aria-hidden="true" /></>
                    : <>{index === last - 1 ? 'Ver o resultado' : 'Próximo'} <ChevronRight className="w-4 h-4" aria-hidden="true" /></>}
                </button>
              </div>
              <p className="sr-only" aria-live="polite">{index === last ? 'Resultado' : `Passo ${index + 1} de ${last}`}: {step.title}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
