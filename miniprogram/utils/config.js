// 益路小助 - 场景配置与界面文案

const NOTICE_TEMPLATES = [
  {
    id: 'group_notice',
    name: '群通知',
    shortDesc: '会议安排、活动通知、日常提醒',
    placeholder: '例如：通知大家周五上午九点在社区活动室开会，请带好水杯和笔记本。',
    demoInput: '通知各位老师，下周三上午九点半在离退休活动中心三楼开展春季健康讲座，请大家准时参加，带好水杯和老花镜。'
  },
  {
    id: 'science_speech',
    name: '科普讲稿',
    shortDesc: '社区宣讲、主题分享、发言提纲',
    placeholder: '例如：写一段三分钟的防电信诈骗开场白，通俗易懂，带一个常见案例。',
    demoInput: '给社区居民讲一段预防高血压的三分钟开场白，重点说清少吃盐、按时服药、每天测血压这三件事。'
  },
  {
    id: 'event_invite',
    name: '活动邀请',
    shortDesc: '联谊聚会、义诊咨询、志愿活动',
    placeholder: '例如：邀请各位老同事周六上午九点到社区广场参加志愿咨询活动。',
    demoInput: '邀请各位老同事本周六上午九点到社区广场参加便民咨询活动，现场协助大家熟悉手机挂号和公交查询。'
  }
];

const READER_TYPES = [
  { id: 'medicine', name: '药盒 / 说明书', tip: '提取适应症、用法用量与注意事项' },
  { id: 'document', name: '通知 / 文件', tip: '提炼主要内容、截止时间与办理要求' },
  { id: 'general', name: '其他文字', tip: '食品包装、家电说明、单据等均可拍摄' }
];

const POLICY_TOPICS = [
  '城乡居民医保异地就医怎么报销？',
  '80岁以上高龄津贴一般怎么申请？',
  '退休人员养老金领取资格认证怎么做？',
  '遇到自称公检法或医保停用电话怎么防骗？'
];

const AI_DISCLAIMER = '内容由智能服务生成，仅供参考；重要事项及用药请以原文或医嘱为准。';
const PRIVACY_REMINDER = '请勿拍摄或输入身份证、银行卡、密码及个人敏感信息。';

module.exports = {
  NOTICE_TEMPLATES,
  READER_TYPES,
  POLICY_TOPICS,
  AI_DISCLAIMER,
  PRIVACY_REMINDER
};
