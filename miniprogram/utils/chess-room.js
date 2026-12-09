// 益路小助 - 前端联机象棋房间调用封装

function callChessRoom(action, roomCode = '', payload = {}) {
  const app = getApp();
  const ready = !!(wx.cloud && app && app.globalData && app.globalData.cloudReady);
  if (!ready) {
    return Promise.reject(new Error('请先在云开发开通环境并上传部署 chess-room 云函数后使用好友联机。'));
  }

  return wx.cloud
    .callFunction({
      name: 'chess-room',
      data: { action, roomCode, payload }
    })
    .then((res) => {
      const data = (res && res.result) || {};
      if (!data.ok) {
        throw new Error(data.message || '联机操作失败，请稍后重试');
      }
      return data.room;
    })
    .catch((err) => {
      const msg = (err && (err.errMsg || err.message)) || '';
      if (msg.includes('FUNCTION_NOT_FOUND')) {
        throw new Error('请先右键 cloudfunctions/chess-room 上传并部署云函数。');
      }
      throw new Error(msg || '网络不太稳定，请稍后重试');
    });
}

module.exports = {
  callChessRoom
};
