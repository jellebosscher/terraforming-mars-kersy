<template>
  <!-- Classic mode -->
  <div v-if="!accordionActions" class='wf-options'>
    <label v-if="showtitle"><div>{{ $t(playerinput.title) }}</div></label>
    <label v-if="playerinput.warning !== undefined" class="card-warning"><div>({{ $t(playerinput.warning) }})</div></label>
    <div v-for="(option, idx) in displayedOptions" :key="idx">
      <label class="form-radio" ref="optionLabels">
        <input v-model="selectedOption" type="radio" :name="radioElementName" :value="option" />
        <i class="form-icon" />
        <span>{{ $t(option.title) }}</span>
      </label>
      <div v-if="selectedIdx === idx" style="margin-left: 30px">
        <player-input-factory ref="inputfactory"
                              :players="players"
                              :playerView="playerView"
                              :playerinput="option"
                              :onsave="playerFactorySaved(idx)"
                              :showsave="false"
                              :showtitle="false" />
      </div>
    </div>
    <div v-if="showsave && selectedOption">
      <div style="margin: 5px 30px 10px" class="wf-action">
        <AppButton :title="$t(selectedOption.buttonLabel)" type="submit" size="normal" @click="saveData" />
      </div>
    </div>
  </div>

  <!-- Accordion mode -->
  <div v-else class="action-panel">
    <div class="action-panel__header">
      <div>
        <div class="action-panel__title" v-if="showtitle">{{ $t(playerinput.title) }}</div>
        <div class="action-panel__subtitle" v-if="playerinput.warning !== undefined">
          ({{ $t(playerinput.warning) }})
        </div>
        <div class="action-panel__subtitle" v-else>{{ $t('Take your action') }}</div>
      </div>
    </div>

    <div class="action-panel__body">
      <!-- Left column: action rows -->
      <div class="action-panel__rows">
        <div
          v-for="(option, idx) in displayedOptions"
          :key="idx"
          class="action-row"
          :class="{
            'action-row--active': selectedIdx === idx,
            'action-row--dragging': draggingIdx === idx,
            'action-row--drag-over': dragOverIdx === idx && draggingIdx !== idx,
          }"
          ref="optionLabels"
          draggable="true"
          @click="selectOption(option)"
          @dragstart="onDragStart(idx, $event)"
          @dragover.prevent="onDragOver(idx)"
          @drop.prevent="onDrop(idx)"
          @dragend="onDragEnd"
        >
          <span class="action-row__dots">⠿</span>
          <span class="action-row__icon">{{ getIcon(option) }}</span>
          <span class="action-row__label">{{ $t(option.title) }}</span>
          <span class="action-row__chevron" :class="{'action-row__chevron--open': selectedIdx === idx}">›</span>
        </div>
      </div>

      <!-- Right panel: content for the selected option -->
      <div v-if="selectedIdx !== -1" class="action-panel__content">
        <player-input-factory ref="inputfactory"
          :players="players"
          :playerView="playerView"
          :playerinput="displayedOptions[selectedIdx]"
          :onsave="playerFactorySaved(selectedIdx)"
          :showsave="false"
          :showtitle="false" />
        <div v-if="showsave && selectedOption" class="action-row__save">
          <AppButton :title="$t(selectedOption.buttonLabel)" type="submit" size="normal" @click="saveData" />
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">

import {defineComponent} from '@/client/vue3-compat';
import AppButton from '@/client/components/common/AppButton.vue';
import {isHTMLElement} from '@/client/utils/vueUtils';
import {PlayerViewModel, PublicPlayerModel} from '@/common/models/PlayerModel';
import {OrOptionsModel, PlayerInputModel} from '@/common/models/PlayerInputModel';
import {getPreferences} from '@/client/utils/PreferencesManager';
import {InputResponse, OrOptionsResponse} from '@/common/inputs/InputResponse';

let unique = 0;

export default defineComponent({
  name: 'or-options',
  props: {
    playerView: {
      type: Object as () => PlayerViewModel,
      required: true,
    },
    players: {
      type: Array as () => Array<PublicPlayerModel>,
      required: true,
    },
    playerinput: {
      type: Object as () => OrOptionsModel,
      required: true,
    },
    onsave: {
      type: Function as unknown as () => (out: OrOptionsResponse) => void,
      required: true,
    },
    showsave: {
      type: Boolean,
    },
    showtitle: {
      type: Boolean,
    },
  },
  components: {
    AppButton,
  },
  data() {
    const displayedOptions: Array<PlayerInputModel> = [];
    const originalIndices: Array<number> = [];
    this.playerinput.options.forEach((option, i) => {
      if (option.type === 'card' && option.showOnlyInLearnerMode !== false && !getPreferences().learner_mode) {
        return;
      }
      displayedOptions.push(option);
      originalIndices.push(i);
    });
    const initialIdx = this.playerinput.initialIdx ?? 0;
    // Special case: If the first recommended displayed option is SelectCard, and none of them are enabled, skip it.
    let selectedIdx = initialIdx;
    if (displayedOptions.length > 1 &&
      displayedOptions[initialIdx].type === 'card' &&
      !displayedOptions[initialIdx].cards.some((card) => card.isDisabled !== true)) {
      selectedIdx = initialIdx + 1;
    }
    return {
      displayedOptions,
      originalIndices,
      radioElementName: 'selectOption' + unique++,
      selectedOption: displayedOptions[selectedIdx],
      selectedIdx,
      draggingIdx: null as number | null,
      dragOverIdx: null as number | null,
    };
  },
  watch: {
    selectedOption(newOption: PlayerInputModel) {
      this.selectedIdx = this.displayedOptions.indexOf(newOption);
      // Clicking the option can shift elements on the page.
      // This preserves the location of the option button the user just clicked by
      // tracking where it was on the screen, where it moved, and then repositioning it.
      const anchorTop = this.getSelectedOptionTop();
      this.$nextTick(() => {
        const newTop = this.getSelectedOptionTop();
        if (anchorTop !== undefined && newTop !== undefined) {
          const delta = newTop - anchorTop;
          if (Math.abs(delta) > 0.5) {
            window.scrollBy(0, delta);
          }
        }
      });
    },
  },
  computed: {
    accordionActions(): boolean {
      return getPreferences().accordion_actions;
    },
  },
  methods: {
    selectOption(option: PlayerInputModel) {
      this.selectedOption = option;
    },
    onDragStart(idx: number, event: DragEvent) {
      this.draggingIdx = idx;
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
      }
    },
    onDragOver(idx: number) {
      this.dragOverIdx = idx;
    },
    onDrop(targetIdx: number) {
      const from = this.draggingIdx;
      if (from === null || from === targetIdx) return;

      const options = [...this.displayedOptions];
      const indices = [...this.originalIndices];

      const [movedOption] = options.splice(from, 1);
      const [movedIndex] = indices.splice(from, 1);

      // After removing the dragged item, insert before the target
      const insertAt = targetIdx > from ? targetIdx - 1 : targetIdx;
      options.splice(insertAt, 0, movedOption);
      indices.splice(insertAt, 0, movedIndex);

      this.displayedOptions = options;
      this.originalIndices = indices;

      // Keep selected item tracked correctly by object reference
      this.selectedIdx = this.displayedOptions.indexOf(this.selectedOption);
    },
    onDragEnd() {
      this.draggingIdx = null;
      this.dragOverIdx = null;
    },
    getIcon(option: PlayerInputModel): string {
      const title = typeof option.title === 'string' ? option.title.toLowerCase() : '';
      if (title.includes('pass')) return '⎋';
      if (title.includes('award')) return '⊕';
      if (title.includes('standard')) return '⚙';
      if (title.includes('trade')) return '⊙';
      if (title.includes('play project') || title.includes('play a project')) return '⤴';
      if (title.includes('delegate')) return '◎';
      if (title.includes('action from')) return '≡';
      if (title.includes('sell')) return '≡';
      if (title.includes('energy') || title.includes('heat')) return '⚡';
      return '·';
    },
    getSelectedOptionTop(): number | undefined {
      const element = this.getSelectedOptionLabelElement();
      return element?.getBoundingClientRect().top;
    },
    getSelectedOptionLabelElement(): HTMLElement | undefined {
      const idx = this.selectedIdx;
      const optionLabels = this.$refs.optionLabels as HTMLElement | HTMLElement[] | undefined;
      if (idx === -1 || !optionLabels) {
        return undefined;
      }

      const val = Array.isArray(optionLabels) ? optionLabels[idx] : optionLabels;
      return isHTMLElement(val) ? val : undefined;
    },
    playerFactorySaved(displayedIdx: number) {
      const idx = this.originalIndices[displayedIdx];
      return (out: InputResponse) => {
        this.onsave({
          type: 'or',
          index: idx,
          response: out,
        });
      };
    },
    saveData() {
      let ref = this.$refs['inputfactory'] as {saveData: () => void} | Array<{saveData: () => void}>;
      if (Array.isArray(ref)) {
        ref = ref[0];
      }
      ref.saveData();
    },
  },
});

</script>
