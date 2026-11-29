/**
 * bar-list 横向占比条
 * items: [{ name, amountText, percent, ratio, sub }]
 * rank: 是否显示序号（排行场景）
 */
Component({
  properties: {
    items: { type: Array, value: [] },
    rank: { type: Boolean, value: false }
  }
});
