/* =========================================================================
 * 前端运行配置
 * 部署后填写后端 API 域名（例如 https://api.your-domain.com）；
 * 留空表示与当前页面同源（推荐：Nginx 反向代理 /api 到 Node 服务）。
 * ========================================================================= */
window.ADC_CONFIG = {
  API_BASE: '',

  // 页面标题与品牌
  SYSTEM_NAME: 'ADC 安德鲁牙科连锁管理系统',

  // 演示账号提示（登录页展示）
  DEMO_ACCOUNTS: [
    { account: 'reception', label: '前台预约员', desc: '预约 · 档案 · 开单' },
    { account: 'dentist', label: '牙医', desc: '接诊 · 治疗录入' },
    { account: 'manager', label: '诊所主管', desc: '运营 · 作废授权' },
    { account: 'admin', label: '总部管理员', desc: '全局 · 主数据' }
  ]
};
