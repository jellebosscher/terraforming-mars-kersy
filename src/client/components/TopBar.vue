<template>
    <div :class="formatCssClass()" :key="componentKey">
      <PlayerInfo v-show="isExpanded()" :player="playerView.thisPlayer" :playerView="playerView" :actionLabel="''" :playerIndex="0" :hideZeroTags="true" :isTopBar="true"/>
      <action-queue-bar v-show="isExpanded()" :playerView="playerView" />
      <div class="top-bar-collapser" v-on:click="toggleBar()">
        <img src="assets/arrows_left.png">
      </div>
    </div>
</template>

<script lang="ts">

import {defineComponent} from '@/client/vue3-compat';
import {PlayerViewModel} from '@/common/models/PlayerModel';
import PlayerInfo from '@/client/components/overview/PlayerInfo.vue';
import ActionQueueBar from '@/client/components/ActionQueueBar.vue';
import {getPreferences, PreferencesManager} from '@/client/utils/PreferencesManager';

export default defineComponent({
  name: 'top-bar',
  props: {
    playerView: {
      type: Object as () => PlayerViewModel,
      required: true,
    },
  },
  components: {
    PlayerInfo,
    'action-queue-bar': ActionQueueBar,
  },
  data() {
    return {
      componentKey: 0,
    };
  },
  methods: {
    forceRerender() {
      this.componentKey += 1;
    },
    toggleBar() {
      PreferencesManager.INSTANCE.set('hide_top_bar', this.isExpanded());
      this.forceRerender();
    },
    isExpanded(): boolean {
      return !getPreferences().hide_top_bar;
    },
    formatCssClass(): string {
      const cssClasses = ['top-bar'];
      if ( ! this.isExpanded()) {
        cssClasses.push('top-bar-collapsed');
      }
      return cssClasses.join(' ');
    },
  },
});
</script>

