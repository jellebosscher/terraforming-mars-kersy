<template>
  <div>
    <div v-if="queueFeedback" class="queue-feedback" :class="'queue-feedback--' + queueFeedback.kind">
      {{ queueFeedback.message }}
      <span class="queue-feedback__close" @click="queueFeedback = null">✕</span>
    </div>
    <div v-if="accordionActions" class="action-panel__header">
      <div>
        <div class="action-panel__title">
          Not your turn to take any actions
          <template v-if="playersWaitingFor.length > 0">
            &nbsp;(⌛ <span
              v-for="color in playersWaitingFor"
              :class="playerColorClass(color, 'bg')"
              :key="color"
              style="display:inline-block; width:18px; height:12px; border-radius:2px; vertical-align:middle; margin:0 1px;"
            ></span>)
          </template>
        </div>
        <div class="action-panel__subtitle">You can queue your next actions below</div>
      </div>
    </div>
    <player-input-factory
      :key="playerView.game.generation"
      :players="players"
      :playerView="playerView"
      :playerinput="syntheticWaitingFor"
      :onsave="onQueueSave"
      :showsave="true"
      :showtitle="false"
    />
  </div>
</template>

<script lang="ts">
import {defineComponent} from '@/client/vue3-compat';
import PlayerInputFactory from '@/client/components/PlayerInputFactory.vue';
import {ActionQueue} from '@/client/utils/ActionQueue';
import {Color} from '@/common/Color';
import {CardName} from '@/common/cards/CardName';
import {PlayerViewModel, PublicPlayerModel} from '@/common/models/PlayerModel';
import {AndOptionsModel, OrOptionsModel, PlayerInputModel, SelectCardModel, SelectColonyModel, SelectOptionModel, SelectPartyModel} from '@/common/models/PlayerInputModel';
import {AndOptionsResponse, InputResponse, OrOptionsResponse, SelectColonyResponse} from '@/common/inputs/InputResponse';
import {getCard} from '@/client/cards/ClientCardManifest';
import {CardModel} from '@/common/models/CardModel';
import {PartyName} from '@/common/turmoil/PartyName';
import {AwardName} from '@/common/ma/AwardName';
import {ColonyName} from '@/common/colonies/ColonyName';
import {TradePaymentType} from '@/client/utils/ActionQueue';
import {playerColorClass} from '@/common/utils/utils';
import {getPreferences} from '@/client/utils/PreferencesManager';

const ENERGY_TRADE_COST = 3;
const TITANIUM_TRADE_COST = 3;
const MC_TRADE_COST = 9;

const SIMPLE_STANDARD_PROJECTS: ReadonlySet<CardName> = new Set([
  CardName.POWER_PLANT_STANDARD_PROJECT,
  CardName.ASTEROID_STANDARD_PROJECT,
  CardName.AIR_SCRAPPING_STANDARD_PROJECT,
  CardName.AIR_SCRAPPING_STANDARD_PROJECT_VARIANT,
]);

// Cards whose action() returns undefined directly (no follow-up input) but don't pass
// the hasSimpleAction behavior-pattern check. Safe to queue because they have no branches.
const MANUALLY_QUEUEABLE_CARDS: ReadonlySet<CardName> = new Set([
  CardName.MARTIAN_ZOO,
]);

export default defineComponent({
  name: 'ActionQueuePanel',
  components: {PlayerInputFactory},
  props: {
    playerId: {
      type: String,
      required: true,
    },
    playerView: {
      type: Object as () => PlayerViewModel,
      required: true,
    },
    players: {
      type: Array as () => Array<PublicPlayerModel>,
      required: true,
    },
    playersWaitingFor: {
      type: Array as () => Array<Color>,
      default: () => [],
    },
  },
  data() {
    return {
      queueFeedback: null as {kind: 'success' | 'warn'; message: string} | null,
    };
  },
  computed: {
    accordionActions(): boolean {
      return getPreferences().accordion_actions;
    },
    playerColorClass(): typeof playerColorClass {
      return playerColorClass;
    },
    thisPlayer(): PublicPlayerModel {
      return this.playerView.thisPlayer;
    },
    actionCards(): CardModel[] {
      // All unused action cards this generation — shown normally so they don't look spent
      const usedThisGen = new Set(this.thisPlayer.actionsThisGeneration);
      return this.thisPlayer.tableau.filter((card) => {
        if (usedThisGen.has(card.name)) return false;
        return getCard(card.name as CardName)?.hasAction === true;
      });
    },
    syntheticWaitingFor(): OrOptionsModel {
      const player = this.thisPlayer;
      const game = this.playerView.game;
      const opts = game.gameOptions;
      const options: Array<PlayerInputModel> = [];

      // Perform an action from a played card
      if (this.actionCards.length > 0) {
        const cardOption: SelectCardModel = {
          type: 'card',
          title: 'Perform an action from a played card',
          buttonLabel: 'Queue action',
          cards: this.actionCards,
          max: 1,
          min: 1,
          showOnlyInLearnerMode: false,
          selectBlueCardAction: true,
          showOwner: false,
        };
        options.push(cardOption);
      }

      // Play project card
      if (player.cardsInHandNbr > 0) {
        options.push({type: 'option', title: 'Play project card', buttonLabel: 'Queue action'});
      }

      // Trade with colony
      if (opts.expansions.colonies && player.fleetSize > player.tradesThisGeneration) {
        const tradeColonies = game.colonies.filter((c) => c.isActive);
        if (tradeColonies.length > 0) {
          const tradeDiscount = player.tradeDiscount;
          const paymentOptions: SelectOptionModel[] = [];

          // Darkside Smugglers Union — free trade, uses card action
          const darkside = player.tableau.find((c) => c.name === CardName.DARKSIDE_SMUGGLERS_UNION);
          if (darkside !== undefined && !player.actionsThisGeneration.includes(CardName.DARKSIDE_SMUGGLERS_UNION)) {
            paymentOptions.push({type: 'option', title: `Trade for free (use ${CardName.DARKSIDE_SMUGGLERS_UNION} action)`, buttonLabel: 'Pay'});
          }

          // Titan Floating Launch Pad — 1 floater, uses card action
          const tfl = player.tableau.find((c) => c.name === CardName.TITAN_FLOATING_LAUNCHPAD);
          if (tfl !== undefined && (tfl.resources ?? 0) > 0 && !player.actionsThisGeneration.includes(CardName.TITAN_FLOATING_LAUNCHPAD)) {
            paymentOptions.push({type: 'option', title: `Pay 1 floater (use ${CardName.TITAN_FLOATING_LAUNCHPAD} action)`, buttonLabel: 'Pay'});
          }

          // Collegium Copernicus — pay data resources, uses card action
          const collegium = player.tableau.find((c) => c.name === CardName.COLLEGIUM_COPERNICUS);
          if (collegium !== undefined) {
            const dataCost = Math.max(0, TITANIUM_TRADE_COST - tradeDiscount);
            if ((collegium.resources ?? 0) >= dataCost && !player.actionsThisGeneration.includes(CardName.COLLEGIUM_COPERNICUS)) {
              paymentOptions.push({type: 'option', title: `Pay ${dataCost} data (use ${CardName.COLLEGIUM_COPERNICUS} action)`, buttonLabel: 'Pay'});
            }
          }

          // Hecate Speditions — 2 supply chain resources
          const hecate = player.tableau.find((c) => c.name === CardName.HECATE_SPEDITIONS);
          if (hecate !== undefined && (hecate.resources ?? 0) >= 2) {
            paymentOptions.push({type: 'option', title: `Pay 2 supply chain resources (use ${CardName.HECATE_SPEDITIONS} action)`, buttonLabel: 'Pay'});
          }

          // Energy
          const energyCost = Math.max(0, ENERGY_TRADE_COST - tradeDiscount);
          if (player.energy >= energyCost) {
            paymentOptions.push({type: 'option', title: `Pay ${energyCost} energy`, buttonLabel: 'Pay'});
          }

          // Titanium
          const titaniumCost = Math.max(0, TITANIUM_TRADE_COST - tradeDiscount);
          if (player.titanium >= titaniumCost) {
            paymentOptions.push({type: 'option', title: `Pay ${titaniumCost} titanium`, buttonLabel: 'Pay'});
          }

          // Megacredits (also account for Adhai High Orbit Constructions)
          const adhai = player.tableau.find((c) => c.name === CardName.ADHAI_HIGH_ORBIT_CONSTRUCTIONS);
          const adhaiDiscount = adhai !== undefined ? Math.floor((adhai.resources ?? 0) / 2) : 0;
          const mcCost = Math.max(0, MC_TRADE_COST - tradeDiscount - adhaiDiscount);
          if (player.megaCredits >= mcCost) {
            paymentOptions.push({type: 'option', title: `Pay ${mcCost} M€`, buttonLabel: 'Pay'});
          }

          if (paymentOptions.length > 0) {
            const tradeOption: AndOptionsModel = {
              type: 'and',
              title: 'Trade with a colony tile',
              buttonLabel: 'Queue',
              options: [
                {
                  type: 'or',
                  title: 'Pay trade fee',
                  buttonLabel: 'Pay',
                  options: paymentOptions,
                } as OrOptionsModel,
                {
                  type: 'colony',
                  title: 'Select colony tile for trade',
                  buttonLabel: 'Trade',
                  coloniesModel: tradeColonies,
                } as SelectColonyModel,
              ],
            };
            options.push(tradeOption);
          }
        }
      }

      // Send delegate (turmoil)
      if (game.turmoil !== undefined) {
        options.push({
          type: 'party',
          title: 'Send a delegate in an area (from lobby)',
          buttonLabel: 'Queue',
          parties: game.turmoil.parties.map((p) => p.name),
        } as SelectPartyModel);
      }

      // Fund award — nested OrOptions with one SelectOption per unfunded award
      const unfundedAwards = game.awards.filter((a) => a.playerName === undefined);
      const fundedCount = game.awards.filter((a) => a.playerName !== undefined).length;
      const awardCost = 8 + 6 * fundedCount;
      if (unfundedAwards.length > 0 && player.megaCredits >= awardCost) {
        options.push({
          type: 'or',
          title: `Fund an award (${awardCost} M€)`,
          buttonLabel: 'Queue',
          options: unfundedAwards.map((a) => ({
            type: 'option' as const,
            title: a.name,
            buttonLabel: `Queue: ${a.name}`,
          })),
        } as OrOptionsModel);
      }

      // Simple standard projects — no space/colony selection needed
      const simpleStdCards: CardModel[] = [];
      simpleStdCards.push({name: CardName.POWER_PLANT_STANDARD_PROJECT});
      simpleStdCards.push({name: CardName.ASTEROID_STANDARD_PROJECT});
      if (opts.expansions.venus) {
        if (opts.altVenusBoard) {
          simpleStdCards.push({name: CardName.AIR_SCRAPPING_STANDARD_PROJECT_VARIANT});
        } else {
          simpleStdCards.push({name: CardName.AIR_SCRAPPING_STANDARD_PROJECT});
        }
      }
      options.push({
        type: 'card',
        title: 'Standard projects',
        buttonLabel: 'Queue',
        cards: simpleStdCards,
        max: 1,
        min: 1,
        showOnlyInLearnerMode: false,
        selectBlueCardAction: false,
        showOwner: false,
      } as SelectCardModel);

      // Pass for this generation
      options.push({type: 'option', title: 'Pass for this generation', buttonLabel: 'Queue action'});

      // Sell patents — use real SelectCardModel so the user can pick which cards
      if (this.playerView.cardsInHand.length > 0) {
        options.push({
          type: 'card',
          title: 'Sell patents',
          buttonLabel: 'Queue',
          cards: this.playerView.cardsInHand,
          max: this.playerView.cardsInHand.length,
          min: 0,
          showOnlyInLearnerMode: false,
          selectBlueCardAction: false,
          showOwner: false,
        } as SelectCardModel);
      }

      return {
        type: 'or',
        title: 'Take your next action',
        buttonLabel: 'Queue action',
        options,
      };
    },
  },
  methods: {
    onQueueSave(response: InputResponse): void {
      if (response.type !== 'or') return;
      const resp = response as OrOptionsResponse;
      const option = this.syntheticWaitingFor.options[resp.index];
      if (option === undefined) return;

      const title = typeof option.title === 'string' ? option.title : '';

      if (resp.response.type === 'card') {
        const firstCard = resp.response.cards[0] as CardName;
        if (SIMPLE_STANDARD_PROJECTS.has(firstCard)) {
          ActionQueue.add(this.playerId, {type: 'standardProject', cardName: firstCard});
          this.queueFeedback = {kind: 'success', message: `Queued: ${firstCard}`};
          return;
        }
        if (title.toLowerCase().includes('sell')) {
          // Sell patents
          if (resp.response.cards.length === 0) {
            this.queueFeedback = {kind: 'warn', message: 'No cards selected to sell.'};
            return;
          }
          ActionQueue.add(this.playerId, {type: 'sellPatents', cardNames: resp.response.cards as CardName[]});
          this.queueFeedback = {kind: 'success', message: `Queued: sell ${resp.response.cards.length} patent(s)`};
        } else {
          // Card action — verify it's a simple action card (not disabled)
          const cardName = resp.response.cards[0] as CardName;
          const clientCard = getCard(cardName);
          if (!clientCard?.hasSimpleAction && !MANUALLY_QUEUEABLE_CARDS.has(cardName)) {
            this.queueFeedback = {kind: 'warn', message: `"${cardName}" has multiple action choices and cannot be pre-queued. It will be available when it's your turn.`};
            return;
          }
          ActionQueue.add(this.playerId, {type: 'cardAction', cardName});
          this.queueFeedback = {kind: 'success', message: `Queued: action from ${cardName}`};
        }
      } else if (resp.response.type === 'or') {
        // Nested OrOptions — must be "Fund an award"
        const nestedOption = (option as OrOptionsModel).options[resp.response.index];
        const awardName = typeof nestedOption?.title === 'string' ? nestedOption.title : '';
        if (awardName) {
          ActionQueue.add(this.playerId, {type: 'fundAward', awardName: awardName as AwardName});
          this.queueFeedback = {kind: 'success', message: `Queued: fund award "${awardName}"`};
        }
      } else if (resp.response.type === 'and') {
        // Trade with colony
        const andResp = resp.response as AndOptionsResponse;
        const payResp = andResp.responses[0] as OrOptionsResponse;
        const colonyResp = andResp.responses[1] as SelectColonyResponse;
        const tradeAnd = option as AndOptionsModel;
        const payOpts = (tradeAnd.options[0] as OrOptionsModel).options;
        const selectedPayTitle = (typeof payOpts[payResp.index]?.title === 'string'
          ? (payOpts[payResp.index]?.title as string)
          : ''
        ).toLowerCase();

        let payment: TradePaymentType = 'megacredits';
        if (selectedPayTitle.includes('energy')) payment = 'energy';
        else if (selectedPayTitle.includes('titanium')) payment = 'titanium';
        else if (selectedPayTitle.includes('floater')) payment = 'floater';
        else if (selectedPayTitle.includes('free')) payment = 'free';
        else if (selectedPayTitle.includes('data')) payment = 'data';
        else if (selectedPayTitle.includes('supply chain')) payment = 'supplyChain';
        else payment = 'megacredits';

        ActionQueue.add(this.playerId, {type: 'trade', payment, colonyName: colonyResp.colonyName as ColonyName});
        this.queueFeedback = {kind: 'success', message: `Queued: trade with ${colonyResp.colonyName} (${payment})`};
      } else if (resp.response.type === 'party') {
        ActionQueue.add(this.playerId, {type: 'sendDelegate', partyName: resp.response.partyName as PartyName});
        this.queueFeedback = {kind: 'success', message: `Queued: send delegate to ${resp.response.partyName}`};
      } else if (title.toLowerCase().includes('pass')) {
        ActionQueue.add(this.playerId, {type: 'pass'});
        this.queueFeedback = {kind: 'success', message: 'Queued: Pass for this generation'};
      } else {
        this.queueFeedback = {kind: 'warn', message: `"${title}" cannot be queued yet — it will be available on your turn.`};
      }
    },
  },
});
</script>
