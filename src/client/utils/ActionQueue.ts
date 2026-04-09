import {reactive} from 'vue';
import type {PlayerInputModel, OrOptionsModel, SelectCardModel, AndOptionsModel} from '@/common/models/PlayerInputModel';
import type {InputResponse} from '@/common/inputs/InputResponse';
import type {CardName} from '@/common/cards/CardName';
import type {PartyName} from '@/common/turmoil/PartyName';
import type {AwardName} from '@/common/ma/AwardName';
import type {ColonyName} from '@/common/colonies/ColonyName';
import type {Message} from '@/common/logs/Message';

export type TradePaymentType = 'energy' | 'titanium' | 'megacredits' | 'floater' | 'free' | 'data' | 'supplyChain';

export type QueuedAction =
  | {type: 'pass'}
  | {type: 'cardAction'; cardName: CardName}
  | {type: 'sellPatents'; cardNames: CardName[]}
  | {type: 'sendDelegate'; partyName: PartyName}
  | {type: 'fundAward'; awardName: AwardName}
  | {type: 'standardProject'; cardName: CardName}
  | {type: 'trade'; payment: TradePaymentType; colonyName: ColonyName};

function titleText(title: string | Message | undefined): string {
  if (typeof title === 'string') return title.toLowerCase();
  if (title != null && typeof (title as Message).message === 'string') return (title as Message).message.toLowerCase();
  return '';
}

// Shared reactive state — both ActionQueueBar and ActionQueuePanel read from this.
// Stays in sync with localStorage via the static methods below.
export const queueState = reactive<{items: QueuedAction[]}>({items: []});

export class ActionQueue {
  private static key(playerId: string) {
    return `tm_action_queue_${playerId}`;
  }

  static load(playerId: string): void {
    try {
      const raw = localStorage.getItem(this.key(playerId));
      queueState.items = raw ? JSON.parse(raw) : [];
    } catch {
      queueState.items = [];
    }
  }

  static save(playerId: string, queue: QueuedAction[]): void {
    queueState.items = [...queue];
    localStorage.setItem(this.key(playerId), JSON.stringify(queue));
  }

  static add(playerId: string, action: QueuedAction): void {
    this.save(playerId, [...queueState.items, action]);
  }

  static removeAt(playerId: string, idx: number): void {
    this.save(playerId, queueState.items.filter((_, i) => i !== idx));
  }

  // Try to build an InputResponse for the given action against the current waitingFor.
  // Returns null if the action cannot be matched (invalid or not applicable).
  static buildResponse(action: QueuedAction, waitingFor: PlayerInputModel): InputResponse | null {
    if (waitingFor.type !== 'or') return null;
    const or = waitingFor as OrOptionsModel;

    if (action.type === 'pass') {
      const passIdx = or.options.findIndex((opt) => titleText(opt.title).includes('pass'));
      if (passIdx >= 0) {
        return {type: 'or', index: passIdx, response: {type: 'option'}};
      }
    }

    if (action.type === 'cardAction') {
      const cardActionIdx = or.options.findIndex(
        (opt) => opt.type === 'card' && (opt as SelectCardModel).selectBlueCardAction === true,
      );
      if (cardActionIdx >= 0) {
        const selectCard = or.options[cardActionIdx] as SelectCardModel;
        const cardAvailable = selectCard.cards.some((c) => c.name === action.cardName);
        if (cardAvailable) {
          return {type: 'or', index: cardActionIdx, response: {type: 'card', cards: [action.cardName]}};
        }
      }
    }

    if (action.type === 'sellPatents') {
      const sellIdx = or.options.findIndex((opt) => {
        return opt.type === 'card' && titleText(opt.title).includes('sell');
      });
      if (sellIdx >= 0) {
        const selectCard = or.options[sellIdx] as SelectCardModel;
        const available = new Set(selectCard.cards.map((c) => c.name));
        if (action.cardNames.every((n) => available.has(n))) {
          return {type: 'or', index: sellIdx, response: {type: 'card', cards: action.cardNames}};
        }
      }
    }

    if (action.type === 'sendDelegate') {
      const delegateIdx = or.options.findIndex((opt) => opt.type === 'party');
      if (delegateIdx >= 0) {
        return {type: 'or', index: delegateIdx, response: {type: 'party', partyName: action.partyName}};
      }
    }

    if (action.type === 'standardProject') {
      const stdIdx = or.options.findIndex((opt) => {
        return opt.type === 'card' && titleText(opt.title).includes('standard');
      });
      if (stdIdx >= 0) {
        const selectCard = or.options[stdIdx] as SelectCardModel;
        const available = selectCard.cards.some((c) => c.name === action.cardName && c.isDisabled !== true);
        if (available) {
          return {type: 'or', index: stdIdx, response: {type: 'card', cards: [action.cardName]}};
        }
      }
    }

    if (action.type === 'trade') {
      const andIdx = or.options.findIndex((opt) => opt.type === 'and' && titleText(opt.title).includes('trade'));
      if (andIdx >= 0) {
        const andOpts = or.options[andIdx] as AndOptionsModel;
        const payOr = andOpts.options[0] as OrOptionsModel;
        const payIdx = payOr.options.findIndex((opt) => {
          const t = titleText(opt.title);
          switch (action.payment) {
            case 'energy': return t.includes('energy');
            case 'titanium': return t.includes('titanium');
            case 'megacredits': return t.includes('m€') || (t.includes('pay') && t.includes('${0}') && !t.includes('floater') && !t.includes('data') && !t.includes('supply') && !t.includes('energy') && !t.includes('titanium'));
            case 'floater': return t.includes('floater');
            case 'free': return t.includes('free');
            case 'data': return t.includes('data');
            case 'supplyChain': return t.includes('supply chain') || t.includes('hecate');
            default: return false;
          }
        });
        if (payIdx >= 0) {
          return {
            type: 'or',
            index: andIdx,
            response: {
              type: 'and',
              responses: [
                {type: 'or', index: payIdx, response: {type: 'option'}},
                {type: 'colony', colonyName: action.colonyName},
              ],
            },
          };
        }
      }
    }

    if (action.type === 'fundAward') {
      const outerIdx = or.options.findIndex((opt) => {
        return opt.type === 'or' && titleText(opt.title).includes('award');
      });
      if (outerIdx >= 0) {
        const nested = or.options[outerIdx] as OrOptionsModel;
        const innerIdx = nested.options.findIndex((opt) => {
          const t = typeof opt.title === 'string' ? opt.title : (opt.title as Message | undefined)?.message ?? '';
          return t === action.awardName;
        });
        if (innerIdx >= 0) {
          return {type: 'or', index: outerIdx, response: {type: 'or', index: innerIdx, response: {type: 'option'}}};
        }
      }
    }

    return null;
  }

  static label(action: QueuedAction): string {
    if (action.type === 'pass') return 'Pass for this generation';
    if (action.type === 'cardAction') return `${action.cardName} action`;
    if (action.type === 'sellPatents') {
      const n = action.cardNames.length;
      return `Sell ${n} patent${n !== 1 ? 's' : ''}`;
    }
    if (action.type === 'sendDelegate') return `Send delegate → ${action.partyName}`;
    if (action.type === 'fundAward') return `Fund award: ${action.awardName}`;
    if (action.type === 'standardProject') return `Standard project: ${action.cardName}`;
    if (action.type === 'trade') return `Trade with ${action.colonyName} (${action.payment})`;
    return '';
  }
}
