/* Shared read-only constants and utilities for extension content scripts. */
(function (root) {
  'use strict';
  const HOSTS = Object.freeze([
    'pokecatch-online.app',
    'pokecatch-online.pages.dev',
    'pokecatch-online.netlify.app',
  ]);
  const ORIGINS = new Set(HOSTS.map((h) => 'https://' + h));
  const REGIONS = Object.freeze({
    kanto: '关都',
    johto: '城都',
    hoenn: '丰缘',
    sinnoh: '神奥',
    unova: '合众',
    kalos: '卡洛斯',
    alola: '阿罗拉',
    galar: '伽勒尔',
    paldea: '帕底亚',
  });
  const ULTRA_RARE_IDS = Object.freeze({
    636: 1, 637: 1,
    610: 1, 611: 1, 612: 1,
    246: 1, 247: 1, 248: 1,
    633: 1, 634: 1, 635: 1,
    443: 1, 444: 1, 445: 1,
    147: 1, 148: 1, 149: 1,
    371: 1, 372: 1, 373: 1,
    442: 1,
    132: 1,
    440: 1, 113: 1, 242: 1,
    115: 1,
    123: 1, 212: 1,
    349: 1, 350: 1,
    479: 1, 47901: 1, 47902: 1, 47903: 1, 47904: 1, 47905: 1,
  });
  function trainerKey(save) {
    const t = save?.trainer;
    return t ? t.since + ':' + t.id : '';
  }
  function clone(value) {
    if (typeof structuredClone === 'function') {
      try { return structuredClone(value); } catch {}
    }
    return JSON.parse(JSON.stringify(value));
  }
  root.PCPCommon = Object.freeze({
    HOSTS,
    ORIGINS,
    REGIONS,
    ULTRA_RARE_IDS,
    trainerKey,
    clone,
  });
})(globalThis);
