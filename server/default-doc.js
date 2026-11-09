/** 共享站点文档：所有人（含未登录访客）可见，仅管理员可编辑 */
export function starterSharedDoc() {
  return {
    version: 1,
    groups: [
      { id: 'sg_default', name: '共享站点', order: 0, hidden: false, collapsed: false, isPrivate: false },
    ],
    bookmarks: [],
  };
}

/** 新账号的初始数据文档（结构与 docs/需求文档.md 第 5 章一致） */
export function starterDoc() {
  return {
    version: 1,
    settings: {
      theme: 'dark',
      background: { type: 'default', value: '', color: '#2c5364', gradient: 0, maskOpacity: 0.3, blur: 0 },
      viewMode: 'grid',
      listAutoSwitch: { mode: 'auto', viewportRatio: 1.3, fixedCount: 20 },
      openInNewTab: true,
      showRecentGroup: false,
      cardSize: 'medium',
      networkMode: 'public',
      avatar: '',
    },
    groups: [
      { id: 'g_default', name: '默认分组', order: 0, hidden: false, collapsed: false, isPrivate: false },
    ],
    bookmarks: [],
    engines: [
      { id: 'e_bing', name: '必应', urlTemplate: 'https://www.bing.com/search?q=%s', icon: '', isDefault: true, builtin: true, enabled: true, order: 0 },
      { id: 'e_baidu', name: '百度', urlTemplate: 'https://www.baidu.com/s?wd=%s', icon: '', isDefault: false, builtin: true, enabled: true, order: 1 },
      { id: 'e_google', name: 'Google', urlTemplate: 'https://www.google.com/search?q=%s', icon: '', isDefault: false, builtin: true, enabled: true, order: 2 },
    ],
  };
}
